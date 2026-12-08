package com.syht.vaultapp.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.Random;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class CoverImageProcessorTest {

    private final CoverImageProcessor processor = new CoverImageProcessor();

    @ParameterizedTest
    @CsvSource({ "png,1600,2400,800,1200", "jpeg,1400,700,800,400", "png,700,1400,600,1200", "jpeg,250,375,250,375" })
    void reencodesWithoutEnlargingAndPreservesAspectRatio(String format, int width, int height, int targetWidth, int targetHeight)
        throws IOException {
        byte[] optimized = processor.optimize(image(format, width, height));
        assertThat(optimized).startsWith((byte) 0xff, (byte) 0xd8);
        assertThat(optimized.length).isLessThanOrEqualTo(250 * 1024);
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(optimized));
        assertThat(decoded.getWidth()).isEqualTo(targetWidth);
        assertThat(decoded.getHeight()).isEqualTo(targetHeight);
    }

    @Test
    void compositesTransparentPngOverWhite() throws IOException {
        byte[] optimized = processor.optimize(image("png", 16, 16));
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(optimized));
        assertThat(decoded.getRGB(8, 8)).isEqualTo(Color.WHITE.getRGB());
    }

    @Test
    void lowersQualityWhenTheInitialJpegExceedsTheTarget() throws IOException {
        var image = new BufferedImage(800, 1_200, BufferedImage.TYPE_INT_RGB);
        Random random = new Random(17);
        for (int y = 0; y < image.getHeight(); y++) {
            for (int x = 0; x < image.getWidth(); x++) {
                image.setRGB(x, y, random.nextInt());
            }
        }
        byte[] original = encode(image, "png");
        byte[] optimized = processor.optimize(original);
        assertThat(optimized.length).isLessThanOrEqualTo(500 * 1024);
        assertThat(ImageIO.read(new ByteArrayInputStream(optimized)).getWidth()).isEqualTo(800);
    }

    @Test
    void rejectsInputLargerThanTenMebibytesBeforeReadingIt() {
        assertThatThrownBy(() -> processor.optimize(new byte[10 * 1024 * 1024 + 1]))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("10 MiB");
    }

    @Test
    void rejectsExcessiveDimensionsFromTheHeaderBeforeDecodingPixels() throws IOException {
        byte[] png = image("png", 1, 1);
        var header = ByteBuffer.wrap(png);
        header.putInt(16, 10_000);
        header.putInt(20, 2_001);
        CRC32 crc = new CRC32();
        crc.update(png, 12, 17);
        header.putInt(29, (int) crc.getValue());
        assertThatThrownBy(() -> processor.optimize(png))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("20 megapixels");
    }

    @Test
    void rejectsUnsupportedAndDamagedImages() throws IOException {
        assertThatThrownBy(() -> processor.optimize(new byte[] { 1, 2, 3 })).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> processor.optimize(image("gif", 16, 16))).isInstanceOf(IllegalArgumentException.class);
        byte[] jpeg = image("jpeg", 32, 32);
        assertThatThrownBy(() -> processor.optimize(Arrays.copyOf(jpeg, jpeg.length - 2))).isInstanceOf(IllegalArgumentException.class);
    }

    private static byte[] image(String format, int width, int height) throws IOException {
        return encode(
            new BufferedImage(width, height, "png".equals(format) ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB),
            format
        );
    }

    private static byte[] encode(BufferedImage image, String format) throws IOException {
        var output = new ByteArrayOutputStream();
        assertThat(ImageIO.write(image, format, output)).isTrue();
        return output.toByteArray();
    }
}
