package com.syht.vaultapp.config;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.Test;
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
}
