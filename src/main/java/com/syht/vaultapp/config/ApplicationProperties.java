package com.syht.vaultapp.config;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Properties specific to Vault App.
 * <p>
 * Properties are configured in the {@code application.yml} file.
 * See {@link tech.jhipster.config.JHipsterProperties} for a good example.
 */
@ConfigurationProperties(prefix = "application", ignoreUnknownFields = false)
public class ApplicationProperties {

    @Getter
    private final Liquibase liquibase = new Liquibase();

    @Getter
    private final ExternalMedia externalMedia = new ExternalMedia();

    @Getter
    @Setter
    public static class ExternalMedia {

        private Map<String, Boolean> providers = new LinkedHashMap<>();
        private Duration connectTimeout = Duration.ofSeconds(2);
        private Duration responseTimeout = Duration.ofSeconds(5);
        private String openLibraryContactEmail;
    }

    // jhipster-needle-application-properties-property

    // jhipster-needle-application-properties-property-getter

    @Getter
    @Setter
    public static class Liquibase {

        private Boolean asyncStart;
    }
    // jhipster-needle-application-properties-property-class
}
