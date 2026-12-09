package com.syht.vaultapp.config;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

class SecurityJwtConfigurationTest {

    @Test
    void acceptsOnlyCanonicalPrivateSecretAcrossProfiles() {
        String fixture = Base64.getEncoder().encodeToString("test-fixture-key".repeat(4).getBytes(StandardCharsets.US_ASCII));
        String oldDefault =
            "ODJlMThkNWMwMjNmMjVmNDNlNjNhZWQ0Y2E5ODU4NjJkNWNlMzYwMWI1NjIyZWY3YjA3MGU5ZjNlOGE0ODY0N2JiNzk4ZDk3YWYzM2U0ZWFkZjlmNmNiMDU0MzRkOTI2MDliYTNlNmVjNDgwOTgzNjFjYzU5ZTZiMjc2M2JmY2I=";
        for (String profile : new String[] { "local", "dev", "prod" }) {
            var environment = new MockEnvironment();
            environment.setActiveProfiles(profile);
            assertDoesNotThrow(() -> new SecurityJwtConfiguration(fixture, environment));
            assertThrows(IllegalArgumentException.class, () -> new SecurityJwtConfiguration("", environment));
            assertThrows(IllegalArgumentException.class, () -> new SecurityJwtConfiguration("invalid", environment));
            assertThrows(IllegalArgumentException.class, () -> new SecurityJwtConfiguration(oldDefault, environment));
        }
    }

    @Test
    void developmentDefaultIsValidAndRejectedOutsideDevelopment() throws Exception {
        var source = new YamlPropertySourceLoader().load("development", new ClassPathResource("config/application-dev.yml")).getFirst();
        var environment = new MockEnvironment();
        environment.getPropertySources().addLast(source);
        environment.setActiveProfiles("dev");
        String key = environment.getRequiredProperty("jhipster.security.authentication.jwt.base64-secret");
        assertDoesNotThrow(() -> new SecurityJwtConfiguration(key, environment));
        environment.setActiveProfiles("dev", "api-docs");
        assertDoesNotThrow(() -> new SecurityJwtConfiguration(key, environment));
        for (String profile : new String[] { "local", "prod", "test" }) {
            environment.setActiveProfiles(profile);
            assertThrows(IllegalArgumentException.class, () -> new SecurityJwtConfiguration(key, environment));
            environment.setActiveProfiles("dev", profile);
            assertThrows(IllegalArgumentException.class, () -> new SecurityJwtConfiguration(key, environment));
        }
        String override = Base64.getEncoder().encodeToString("test-fixture-key".repeat(4).getBytes(StandardCharsets.US_ASCII));
        environment.setProperty("VAULT_JWT_SECRET", override);
        environment.setActiveProfiles("dev");
        assertDoesNotThrow(() ->
            new SecurityJwtConfiguration(environment.getRequiredProperty("jhipster.security.authentication.jwt.base64-secret"), environment)
        );
        org.junit.jupiter.api.Assertions.assertEquals(
            override,
            environment.getRequiredProperty("jhipster.security.authentication.jwt.base64-secret")
        );
    }
}
