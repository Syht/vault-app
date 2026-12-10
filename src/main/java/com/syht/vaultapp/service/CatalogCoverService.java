package com.syht.vaultapp.service;

import com.syht.vaultapp.repository.MediaRepository;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class CatalogCoverService {

    private final MediaRepository mediaRepository;

    public Optional<Cover> findCover(Long mediaId) {
        return mediaRepository
            .findCoverImage(mediaId)
            .flatMap(bytes -> contentType(bytes).map(type -> new Cover(bytes, type, entityTag(bytes))));
    }

    private static Optional<String> contentType(byte[] bytes) {
        // Match the same historical raster formats that the catalog previously rendered inline.
        if (matches(bytes, 0, 0xff, 0xd8, 0xff)) {
            return Optional.of("image/jpeg");
        }
        if (matches(bytes, 0, 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a)) {
            return Optional.of("image/png");
        }
        if (matches(bytes, 0, 'G', 'I', 'F', '8', '7', 'a') || matches(bytes, 0, 'G', 'I', 'F', '8', '9', 'a')) {
            return Optional.of("image/gif");
        }
        if (matches(bytes, 0, 'R', 'I', 'F', 'F') && matches(bytes, 8, 'W', 'E', 'B', 'P')) {
            return Optional.of("image/webp");
        }
        if (matches(bytes, 4, 'f', 't', 'y', 'p', 'a', 'v', 'i', 'f')) {
            return Optional.of("image/avif");
        }
        if (matches(bytes, 0, 'B', 'M')) {
            return Optional.of("image/bmp");
        }
        return Optional.empty();
    }

    private static boolean matches(byte[] bytes, int offset, int... signature) {
        if (bytes.length < offset + signature.length) {
            return false;
        }
        for (int i = 0; i < signature.length; i++) {
            if (Byte.toUnsignedInt(bytes[offset + i]) != signature[i]) {
                return false;
            }
        }
        return true;
    }

    static String entityTag(byte[] bytes, String scope) {
        try {
            var hash = MessageDigest.getInstance("SHA-256");
            hash.update(scope.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash.digest(bytes));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is required to identify covers", exception);
        }
    }

    private static String entityTag(byte[] bytes) {
        return entityTag(bytes, "");
    }

    public record Cover(byte[] bytes, String contentType, String entityTag) {}
}
