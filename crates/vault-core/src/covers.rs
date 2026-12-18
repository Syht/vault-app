//! Validates and normalizes cover images outside the database worker.

use std::{io::Cursor, sync::Arc};

use image::{
    DynamicImage, ExtendedColorType, GenericImageView, ImageDecoder, ImageFormat, ImageReader,
    Limits, codecs::jpeg::JpegEncoder, metadata::Orientation,
};
use serde::{Deserialize, Serialize};
use zune_jpeg::{
    JpegDecoder, SampleRatios,
    errors::DecodeErrors,
    zune_core::{bytestream::ZCursor, colorspace::ColorSpace, options::DecoderOptions},
};

use crate::discovery::ExternalReference;

pub const MAX_INPUT_BYTES: usize = 10 * 1024 * 1024;
const MAX_SOURCE_PIXELS: u64 = 20_000_000;
const MAX_OUTPUT_WIDTH: u32 = 800;
const MAX_OUTPUT_HEIGHT: u32 = 1200;
const MAX_OUTPUT_BYTES: usize = 500 * 1024;
const TARGET_OUTPUT_BYTES: usize = 250 * 1024;
const JPEG_QUALITIES: [u8; 5] = [85, 78, 70, 62, 55];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CoverScope {
    Shared,
    Personal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CoverProvenance {
    pub reference: ExternalReference,
    pub source_url: String,
    pub credit: String,
    pub rights_policy: String,
    pub verified_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CoverRef {
    pub revision: String,
    pub width: u32,
    pub height: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provenance: Option<CoverProvenance>,
}

pub enum CoverChange {
    Keep,
    Replace(PreparedCover),
    Remove,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoverError {
    InputTooLarge,
    UnsupportedFormat,
    InvalidImage,
    InvalidDimensions,
    OutputTooLarge,
}

#[derive(Clone)]
#[cfg_attr(test, derive(Debug))]
pub struct PreparedCover {
    bytes: Arc<[u8]>,
    width: u32,
    height: u32,
    provenance: Option<CoverProvenance>,
}

impl PreparedCover {
    pub fn from_provider(mut self, provenance: CoverProvenance) -> Self {
        self.provenance = Some(provenance);
        self
    }

    pub fn provenance(&self) -> Option<&CoverProvenance> {
        self.provenance.as_ref()
    }

    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }
}

pub(crate) fn validate_stored_jpeg(
    bytes: &[u8],
    width: u32,
    height: u32,
) -> Result<(), CoverError> {
    if bytes.len() > MAX_OUTPUT_BYTES
        || !(1..=MAX_OUTPUT_WIDTH).contains(&width)
        || !(1..=MAX_OUTPUT_HEIGHT).contains(&height)
    {
        return Err(CoverError::InvalidDimensions);
    }
    if jpeg_end(bytes).map(|(end, _)| end + 2) != Some(bytes.len()) {
        return Err(CoverError::InvalidImage);
    }
    let (decoded, orientation) =
        decode_jpeg_with_limits(bytes, MAX_OUTPUT_WIDTH as usize, MAX_OUTPUT_HEIGHT as usize)?;
    if decoded.dimensions() != (width, height) || orientation != Orientation::NoTransforms {
        return Err(CoverError::InvalidDimensions);
    }
    Ok(())
}

pub fn prepare_cover(bytes: &[u8]) -> Result<PreparedCover, CoverError> {
    if bytes.len() > MAX_INPUT_BYTES {
        return Err(CoverError::InputTooLarge);
    }
    let (decoded, orientation) = match image::guess_format(bytes) {
        Ok(ImageFormat::Jpeg) => decode_jpeg(bytes)?,
        Ok(ImageFormat::Png) => decode_with_limits(bytes, ImageFormat::Png)?,
        Ok(ImageFormat::WebP) => decode_with_limits(bytes, ImageFormat::WebP)?,
        _ => return Err(CoverError::UnsupportedFormat),
    };
    let (width, height) = (decoded.width(), decoded.height());
    let rgb = match decoded {
        image if image.color().has_alpha() => {
            let rgba = image.into_rgba8();
            image::RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
                let [red, green, blue, alpha] = rgba.get_pixel(x, y).0;
                let alpha = u16::from(alpha);
                image::Rgb([red, green, blue].map(|channel| {
                    ((u16::from(channel) * alpha + 255 * (255 - alpha) + 127) / 255) as u8
                }))
            })
        }
        image => image.into_rgb8(),
    };
    let (width_limit, height_limit) = match orientation {
        Orientation::Rotate90
        | Orientation::Rotate270
        | Orientation::Rotate90FlipH
        | Orientation::Rotate270FlipH => (MAX_OUTPUT_HEIGHT, MAX_OUTPUT_WIDTH),
        _ => (MAX_OUTPUT_WIDTH, MAX_OUTPUT_HEIGHT),
    };
    let mut image = DynamicImage::ImageRgb8(rgb);
    if width > width_limit || height > height_limit {
        // Area resampling avoids an intermediate allocation proportional to the source area.
        image = image.thumbnail(width_limit, height_limit);
    }
    image.apply_orientation(orientation);
    let rgb = image.into_rgb8();
    let (width, height) = rgb.dimensions();
    let mut jpeg = Vec::new();
    for quality in JPEG_QUALITIES {
        jpeg.clear();
        JpegEncoder::new_with_quality(&mut jpeg, quality)
            .encode(rgb.as_raw(), width, height, ExtendedColorType::Rgb8)
            .map_err(|_| CoverError::InvalidImage)?;
        if jpeg.len() <= TARGET_OUTPUT_BYTES {
            break;
        }
    }
    if jpeg.len() > MAX_OUTPUT_BYTES {
        return Err(CoverError::OutputTooLarge);
    }
    Ok(PreparedCover {
        bytes: jpeg.into(),
        width,
        height,
        provenance: None,
    })
}

fn validate_source_dimensions(width: u32, height: u32) -> Result<(), CoverError> {
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > MAX_SOURCE_PIXELS {
        return Err(CoverError::InvalidDimensions);
    }
    Ok(())
}

// Follow segment lengths so an embedded thumbnail cannot stand in for the main EOI.
fn jpeg_end(bytes: &[u8]) -> Option<(usize, bool)> {
    let mut offset = 2;
    let mut in_scan = false;
    let mut baseline = false;
    let mut scans = 0;
    while offset < bytes.len() {
        if in_scan {
            offset += bytes[offset..].iter().position(|&byte| byte == 0xff)?;
        }
        if *bytes.get(offset)? != 0xff {
            return None;
        }
        while *bytes.get(offset + 1)? == 0xff {
            offset += 1;
        }
        let marker = bytes[offset + 1];
        match marker {
            0x00 | 0xd0..=0xd7 if in_scan => offset += 2,
            0xd9 if scans > 0 => return Some((offset, baseline && scans == 1)),
            0x00 | 0xd0..=0xd9 | 0x01 => return None,
            _ => {
                let length = usize::from(u16::from_be_bytes([
                    *bytes.get(offset + 2)?,
                    *bytes.get(offset + 3)?,
                ]));
                if length < 2 {
                    return None;
                }
                baseline |= marker == 0xc0;
                in_scan = marker == 0xda;
                scans += usize::from(in_scan);
                offset += 2 + length;
            }
        }
    }
    None
}

fn decode_jpeg(bytes: &[u8]) -> Result<(DynamicImage, Orientation), CoverError> {
    let maximum_dimension = usize::from(u16::MAX);
    decode_jpeg_with_limits(bytes, maximum_dimension, maximum_dimension)
}

fn decode_jpeg_with_limits(
    bytes: &[u8],
    maximum_width: usize,
    maximum_height: usize,
) -> Result<(DynamicImage, Orientation), CoverError> {
    let (end, single_scan_baseline) = jpeg_end(bytes).ok_or(CoverError::InvalidImage)?;
    // The baseline decoder accepts a premature EOI and fills missing pixels.
    // Present EOF instead so the strict decoder checks for premature entropy exhaustion.
    let bytes = if single_scan_baseline {
        &bytes[..end]
    } else {
        &bytes[..end + 2]
    };
    let options = DecoderOptions::default()
        .set_strict_mode(true)
        .set_max_width(maximum_width)
        .set_max_height(maximum_height);
    let mut decoder = JpegDecoder::new_with_options(
        ZCursor::new(bytes.strip_suffix(&[0xff, 0xd9]).unwrap_or(bytes)),
        options,
    );
    decoder.decode_headers().map_err(|error| match error {
        DecodeErrors::ZeroError => CoverError::InvalidDimensions,
        _ => CoverError::InvalidImage,
    })?;
    let info = decoder.info().ok_or(CoverError::InvalidImage)?;
    let (width, height) = (u32::from(info.width), u32::from(info.height));
    validate_source_dimensions(width, height)?;
    let color_space = match decoder.input_colorspace() {
        Some(ColorSpace::Luma) => {
            // The decoder rounds up a subsampled grayscale dimension using u16 arithmetic.
            if !matches!(info.sample_ratio, SampleRatios::None)
                && (info.width > u16::MAX - 7 || info.height > u16::MAX - 7)
            {
                return Err(CoverError::InvalidDimensions);
            }
            ColorSpace::Luma
        }
        Some(ColorSpace::RGBA) => ColorSpace::RGBA,
        Some(ColorSpace::RGB | ColorSpace::YCbCr | ColorSpace::CMYK | ColorSpace::YCCK) => {
            ColorSpace::RGB
        }
        _ => return Err(CoverError::InvalidImage),
    };
    decoder.set_options(options.jpeg_set_out_colorspace(color_space));
    let orientation = info
        .exif_data
        .as_deref()
        .and_then(Orientation::from_exif_chunk)
        .unwrap_or(Orientation::NoTransforms);
    let pixels = decoder.decode().map_err(|_| CoverError::InvalidImage)?;
    let image = match color_space {
        ColorSpace::Luma => {
            image::GrayImage::from_raw(width, height, pixels).map(DynamicImage::ImageLuma8)
        }
        ColorSpace::RGBA => {
            image::RgbaImage::from_raw(width, height, pixels).map(DynamicImage::ImageRgba8)
        }
        _ => image::RgbImage::from_raw(width, height, pixels).map(DynamicImage::ImageRgb8),
    }
    .ok_or(CoverError::InvalidImage)?;
    Ok((image, orientation))
}

fn decode_with_limits(
    bytes: &[u8],
    format: ImageFormat,
) -> Result<(DynamicImage, Orientation), CoverError> {
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    let mut limits = Limits::default();
    // At most eight decoded bytes per pixel, with headroom for decoder-owned buffers.
    limits.max_alloc = Some(MAX_SOURCE_PIXELS * 12);
    reader.limits(limits);
    let mut decoder = reader
        .into_decoder()
        .map_err(|_| CoverError::InvalidImage)?;
    let (width, height) = decoder.dimensions();
    validate_source_dimensions(width, height)?;
    let orientation = decoder
        .orientation()
        .map_err(|_| CoverError::InvalidImage)?;
    let decoded = DynamicImage::from_decoder(decoder).map_err(|_| CoverError::InvalidImage)?;
    Ok((decoded, orientation))
}

#[cfg(test)]
mod tests {
    use image::{GenericImageView, ImageEncoder};

    use super::*;

    fn png(width: u32, height: u32, rgba: &[u8]) -> Vec<u8> {
        let mut bytes = Vec::new();
        image::codecs::png::PngEncoder::new(&mut bytes)
            .write_image(rgba, width, height, ExtendedColorType::Rgba8)
            .unwrap();
        bytes
    }

    #[test]
    fn accepts_png_and_preserves_proportions_without_upscaling() {
        let width = 1600;
        let height = 900;
        let pixels = [0, 0, 0, 0].repeat((width * height) as usize);
        let cover = prepare_cover(&png(width, height, &pixels)).unwrap();
        assert_eq!((cover.width(), cover.height()), (800, 450));
        assert!(cover.bytes().len() <= MAX_OUTPUT_BYTES);
        let decoded =
            image::load_from_memory_with_format(cover.bytes(), ImageFormat::Jpeg).unwrap();
        assert_eq!(decoded.get_pixel(0, 0).0, [255, 255, 255, 255]);

        let cover = prepare_cover(&png(1, 1, &[124, 54, 45, 255])).unwrap();
        assert_eq!((cover.width(), cover.height()), (1, 1));
    }

    #[test]
    fn normalizes_webp_to_jpeg_and_rejects_truncation() {
        let mut bytes = Vec::new();
        image::codecs::webp::WebPEncoder::new_lossless(&mut bytes)
            .write_image(
                &[124, 54, 45, 255].repeat(4),
                2,
                2,
                ExtendedColorType::Rgba8,
            )
            .unwrap();
        let cover = prepare_cover(&bytes).unwrap();
        assert_eq!((cover.width(), cover.height()), (2, 2));
        assert_eq!(
            image::guess_format(cover.bytes()).unwrap(),
            ImageFormat::Jpeg
        );
        assert!(cover.provenance().is_none());
        bytes.truncate(bytes.len() / 2);
        assert!(prepare_cover(&bytes).is_err());
    }

    #[test]
    fn rotates_jpeg_to_visual_orientation_and_discards_exif() {
        let mut bytes = Vec::new();
        JpegEncoder::new(&mut bytes)
            .encode(&[10, 20, 200].repeat(12), 4, 3, ExtendedColorType::Rgb8)
            .unwrap();
        // JPEG APP1 EXIF, little-endian TIFF, IFD0 Orientation = clockwise 90°.
        let app1 = [
            0xff, 0xe1, 0, 34, b'E', b'x', b'i', b'f', 0, 0, b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0,
            0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
        ];
        bytes.splice(2..2, app1);
        let cover = prepare_cover(&bytes).unwrap();
        assert_eq!((cover.width(), cover.height()), (3, 4));
        let mut decoder =
            image::codecs::jpeg::JpegDecoder::new(Cursor::new(cover.bytes())).unwrap();
        assert!(decoder.exif_metadata().unwrap().is_none());
    }

    #[test]
    fn rejects_unsupported_oversize_or_incomplete_images() {
        assert_eq!(
            prepare_cover(b"GIF89a").unwrap_err(),
            CoverError::UnsupportedFormat
        );
        assert_eq!(
            prepare_cover(&vec![0; MAX_INPUT_BYTES + 1]).unwrap_err(),
            CoverError::InputTooLarge
        );
        assert_eq!(
            prepare_cover(b"\x89PNG\r\n\x1a\n").unwrap_err(),
            CoverError::InvalidImage
        );
        let mut jpeg = Vec::new();
        JpegEncoder::new(&mut jpeg)
            .encode(&[10, 20, 200], 1, 1, ExtendedColorType::Rgb8)
            .unwrap();
        jpeg.truncate(jpeg.len() - 2);
        assert_eq!(prepare_cover(&jpeg).unwrap_err(), CoverError::InvalidImage);
    }

    #[test]
    fn rejects_truncated_entropy_even_with_a_jpeg_end_marker() {
        let mut jpeg = Vec::new();
        JpegEncoder::new(&mut jpeg)
            .encode(
                &[10, 20, 200].repeat(64 * 64),
                64,
                64,
                ExtendedColorType::Rgb8,
            )
            .unwrap();
        let scan = jpeg
            .windows(2)
            .position(|bytes| bytes == [0xff, 0xda])
            .unwrap();
        let scan_header_size = usize::from(u16::from_be_bytes([jpeg[scan + 2], jpeg[scan + 3]]));
        jpeg.truncate(scan + 2 + scan_header_size + 8);
        jpeg.extend_from_slice(&[0xff, 0xd9]);
        assert!(image::load_from_memory_with_format(&jpeg, ImageFormat::Jpeg).is_ok());
        assert_eq!(prepare_cover(&jpeg).unwrap_err(), CoverError::InvalidImage);
    }

    #[test]
    fn embedded_thumbnail_end_marker_does_not_replace_primary_end_marker() {
        let mut jpeg = Vec::new();
        JpegEncoder::new(&mut jpeg)
            .encode(&[10, 20, 200], 1, 1, ExtendedColorType::Rgb8)
            .unwrap();
        jpeg.truncate(jpeg.len() - 2);
        jpeg.splice(2..2, [0xff, 0xe2, 0, 4, 0xff, 0xd9]);
        assert_eq!(prepare_cover(&jpeg).unwrap_err(), CoverError::InvalidImage);
    }

    #[test]
    fn accepts_grayscale_jpeg() {
        let mut bytes = Vec::new();
        JpegEncoder::new(&mut bytes)
            .encode(&[120; 4 * 3], 4, 3, ExtendedColorType::L8)
            .unwrap();
        let cover = prepare_cover(&bytes).unwrap();
        assert_eq!((cover.width(), cover.height()), (4, 3));
        let normalized =
            image::load_from_memory_with_format(cover.bytes(), ImageFormat::Jpeg).unwrap();
        assert_eq!(normalized.get_pixel(0, 0).0, [120, 120, 120, 255]);
    }

    #[test]
    fn rejects_a_jpeg_over_the_pixel_limit_before_decoding() {
        let mut jpeg = Vec::new();
        JpegEncoder::new(&mut jpeg)
            .encode(&[10, 20, 200], 1, 1, ExtendedColorType::Rgb8)
            .unwrap();
        let frame = jpeg
            .windows(2)
            .position(|bytes| bytes == [0xff, 0xc0])
            .unwrap();
        jpeg[frame + 5..frame + 7].copy_from_slice(&5000_u16.to_be_bytes());
        jpeg[frame + 7..frame + 9].copy_from_slice(&5000_u16.to_be_bytes());
        assert_eq!(
            prepare_cover(&jpeg).unwrap_err(),
            CoverError::InvalidDimensions
        );
    }
}
