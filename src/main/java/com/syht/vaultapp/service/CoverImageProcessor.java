package com.syht.vaultapp.service;

import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.springframework.stereotype.Component;

@Component
public class CoverImageProcessor {

    private static final int MAX_INPUT_BYTES = 10 * 1024 * 1024;
    private static final int MAX_PIXELS = 20_000_000;
    private static final int MAX_WIDTH = 800;
    private static final int MAX_HEIGHT = 1_200;
    private static final int TARGET_BYTES = 250 * 1024;
    private static final int MAX_OUTPUT_BYTES = 500 * 1024;
    private static final float[] JPEG_QUALITIES = { 0.85f, 0.78f, 0.70f, 0.62f, 0.55f };
    private static final Set<String> FORMATS = Set.of("jpeg", "png");

    public byte[] optimize(byte[] input) {
        if (input.length > MAX_INPUT_BYTES) {
            throw new IllegalArgumentException("A cover must be at most 10 MiB");
        }

        BufferedImage image;
        try {
            image = decode(input);
        } catch (IOException exception) {
            throw new IllegalArgumentException("The cover is not a readable JPEG or PNG image");
        }
        try {
            byte[] result = null;
            for (float quality : JPEG_QUALITIES) {
                result = encodeJpeg(image, quality);
                if (result.length <= TARGET_BYTES) {
                    return result;
                }
            }
            if (result != null && result.length <= MAX_OUTPUT_BYTES) {
                return result;
            }
        } catch (IOException exception) {
            throw new IllegalArgumentException("The cover could not be encoded as JPEG");
        } finally {
            image.flush();
        }
        throw new IllegalArgumentException("The optimized cover exceeds 500 KiB");
    }

    private static BufferedImage decode(byte[] input) throws IOException {
        try (var source = new MemoryCacheImageInputStream(new ByteArrayInputStream(input))) {
            var readers = ImageIO.getImageReaders(source);
            if (!readers.hasNext()) {
                throw new IllegalArgumentException("A JPEG or PNG cover is required");
            }
            var reader = readers.next();
            try {
                if (!FORMATS.contains(reader.getFormatName().toLowerCase(Locale.ROOT))) {
                    throw new IllegalArgumentException("A JPEG or PNG cover is required");
                }
                reader.setInput(source, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > MAX_PIXELS) {
                    throw new IllegalArgumentException("A cover must be at most 20 megapixels");
                }
                double scale = Math.min(1, Math.min((double) MAX_WIDTH / width, (double) MAX_HEIGHT / height));
                int targetWidth = Math.max(1, (int) Math.round(width * scale));
                int targetHeight = Math.max(1, (int) Math.round(height * scale));
                var parameters = reader.getDefaultReadParam();
                // Decode at reduced resolution when both dimensions allow it.
                int subsampling = Math.max(1, Math.min(width / targetWidth, height / targetHeight));
                parameters.setSourceSubsampling(subsampling, subsampling, 0, 0);
                boolean[] decodeWarning = { false };
                reader.addIIOReadWarningListener((ignored, warning) -> decodeWarning[0] = true);
                BufferedImage decoded = reader.read(0, parameters);
                try {
                    if (decodeWarning[0]) {
                        throw new IllegalArgumentException("The cover is not a readable JPEG or PNG image");
                    }
                    return resize(decoded, targetWidth, targetHeight);
                } finally {
                    decoded.flush();
                }
            } finally {
                reader.dispose();
            }
        }
    }

    private static BufferedImage resize(BufferedImage source, int width, int height) {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, width, height);
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.drawImage(source, 0, 0, width, height, null);
            return image;
        } finally {
            graphics.dispose();
        }
    }

    private static byte[] encodeJpeg(BufferedImage image, float quality) throws IOException {
        var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        var bytes = new ByteArrayOutputStream();
        try (var output = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            var parameters = writer.getDefaultWriteParam();
            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parameters.setCompressionQuality(quality);
            writer.write(null, new IIOImage(image, null, null), parameters);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }
}
