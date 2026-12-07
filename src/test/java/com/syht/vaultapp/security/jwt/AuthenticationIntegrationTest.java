package com.syht.vaultapp.security.jwt;

import com.syht.vaultapp.config.SecurityConfiguration;
import com.syht.vaultapp.config.SecurityJwtConfiguration;
import com.syht.vaultapp.config.WebConfigurer;
import com.syht.vaultapp.management.SecurityMetersService;
import com.syht.vaultapp.web.rest.AuthenticateController;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.boot.test.context.SpringBootTest;
import tech.jhipster.config.JHipsterProperties;

@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@SpringBootTest(
    properties = {
        "jhipster.security.authentication.jwt.base64-secret=dGVzdC1maXh0dXJlLWtleXRlc3QtZml4dHVyZS1rZXl0ZXN0LWZpeHR1cmUta2V5dGVzdC1maXh0dXJlLWtleQ==",
        "jhipster.security.authentication.jwt.token-validity-in-seconds=60000",
    },
    classes = {
        JHipsterProperties.class,
        WebConfigurer.class,
        SecurityConfiguration.class,
        SecurityJwtConfiguration.class,
        SecurityMetersService.class,
        AuthenticateController.class,
        JwtAuthenticationTestUtils.class,
    }
)
public @interface AuthenticationIntegrationTest {
}
