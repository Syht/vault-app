package com.syht.vaultapp.config;

import static com.syht.vaultapp.security.SecurityUtils.JWT_ALGORITHM;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.syht.vaultapp.management.SecurityMetersService;
import java.util.Base64;
import java.util.Objects;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

@Configuration
@Slf4j
public class SecurityJwtConfiguration {

    private static final String INVALID_LOCAL_SECRET = "VAULT_JWT_SECRET must be standard Base64 encoding of exactly 64 bytes";

    private final SecretKey secretKey;

    public SecurityJwtConfiguration(
        @Value("${jhipster.security.authentication.jwt.base64-secret}") String jwtKey,
        Environment environment
    ) {
        byte[] keyBytes = environment.matchesProfiles("local")
            ? decodeLocalSecret(jwtKey)
            : com.nimbusds.jose.util.Base64.from(jwtKey).decode();
        this.secretKey = new SecretKeySpec(keyBytes, JWT_ALGORITHM.getName());
    }

    @Bean
    public JwtDecoder jwtDecoder(SecurityMetersService metersService) {
        NimbusJwtDecoder jwtDecoder = NimbusJwtDecoder.withSecretKey(secretKey).macAlgorithm(JWT_ALGORITHM).build();
        return token -> {
            try {
                return jwtDecoder.decode(token);
            } catch (Exception e) {
                String message = Objects.toString(e.getMessage(), "");
                if (message.contains("Invalid signature")) {
                    metersService.trackTokenInvalidSignature();
                } else if (message.contains("Jwt expired at")) {
                    metersService.trackTokenExpired();
                } else if (
                    message.contains("Invalid JWT serialization") ||
                    message.contains("Malformed token") ||
                    message.contains("Invalid unsecured/JWS/JWE")
                ) {
                    metersService.trackTokenMalformed();
                } else {
                    log.error("Unknown JWT error of type {}", e.getClass().getName());
                }
                throw e;
            }
        };
    }

    @Bean
    public JwtEncoder jwtEncoder() {
        return new NimbusJwtEncoder(new ImmutableSecret<>(secretKey));
    }

    private static byte[] decodeLocalSecret(String jwtKey) {
        byte[] keyBytes;
        try {
            keyBytes = Base64.getDecoder().decode(jwtKey);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException(INVALID_LOCAL_SECRET);
        }
        if (keyBytes.length != 64 || !Base64.getEncoder().encodeToString(keyBytes).equals(jwtKey)) {
            throw new IllegalArgumentException(INVALID_LOCAL_SECRET);
        }
        return keyBytes;
    }
}
