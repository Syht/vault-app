package com.syht.vaultapp.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.context.properties.bind.UnboundConfigurationPropertiesException;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class ApplicationPropertiesTest {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
        .withUserConfiguration(PropertiesConfiguration.class);

    @Test
    void keepsTheDefaultNestedObjectAndNullableSetting() {
        contextRunner.run(context -> {
            var properties = context.getBean(ApplicationProperties.class);
            var liquibase = properties.getLiquibase();

            assertThat(liquibase.getAsyncStart()).isNull();
            assertThat(properties.getLiquibase()).isSameAs(liquibase);
        });
    }

    @Test
    void bindsExplicitFalseToTheNestedBoxedBoolean() {
        contextRunner
            .withPropertyValues("application.liquibase.async-start=false")
            .run(context -> assertThat(context.getBean(ApplicationProperties.class).getLiquibase().getAsyncStart()).isFalse());
    }

    @Test
    void rejectsUnknownApplicationProperties() {
        contextRunner
            .withPropertyValues("application.liquibase.unknown-setting=true")
            .run(context -> {
                assertThat(context).hasFailed();
                assertThat(context.getStartupFailure()).hasRootCauseInstanceOf(UnboundConfigurationPropertiesException.class);
            });
    }

    @TestConfiguration(proxyBeanMethods = false)
    @EnableConfigurationProperties(ApplicationProperties.class)
    static class PropertiesConfiguration {}
}
