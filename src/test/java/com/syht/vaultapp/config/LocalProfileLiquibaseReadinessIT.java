package com.syht.vaultapp.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.VaultApp;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.service.MailService;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import liquibase.Contexts;
import liquibase.LabelExpression;
import liquibase.Liquibase;
import liquibase.database.core.PostgresDatabase;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.postgresql.util.PSQLException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationListener;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
@ActiveProfiles("local")
@AutoConfigureMockMvc
// Load the application configuration without the test fixtures for SMTP and JWT.
@TestPropertySource(properties = LocalProfileLiquibaseReadinessIT.CONFIG_LOCATION)
class LocalProfileLiquibaseReadinessIT {

    static final String CONFIG_LOCATION = "spring.config.location=file:./src/main/resources/config/application.yml";
    private static final String JWT_SECRET = generateKey(64);

    @Autowired
    private ApplicationAvailability applicationAvailability;

    @Autowired
    private ApplicationContext applicationContext;

    @Autowired
    private Environment environment;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private JwtDecoder jwtDecoder;

    @Autowired
    private MailService mailService;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @DynamicPropertySource
    static void supplyLocalJwtSecret(DynamicPropertyRegistry registry) {
        registry.add("VAULT_JWT_SECRET", () -> JWT_SECRET);
    }

    @Test
    void localProfileCompletesLiquibaseBeforeAcceptingTraffic() throws Exception {
        assertThat(environment.getProperty("application.liquibase.async-start", Boolean.class)).isFalse();
        assertThat(environment.getProperty("spring.docker.compose.enabled", Boolean.class)).isFalse();
        assertThat(environment.getProperty("spring.datasource.hikari.auto-commit", Boolean.class)).isFalse();
        assertThat(environment.getProperty("server.port", Integer.class)).isEqualTo(8080);
        assertThat(environment.getProperty("server.shutdown")).isEqualTo("graceful");
        assertThat(environment.getProperty("spring.lifecycle.timeout-per-shutdown-phase")).isEqualTo("8s");
        assertThat(applicationAvailability.getReadinessState()).isEqualTo(ReadinessState.ACCEPTING_TRAFFIC);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM databasechangelog", Integer.class)).isPositive();
        assertThat(environment.getProperty("spring.mail.host")).isNull();
        assertThat(applicationContext.getBeansOfType(JavaMailSender.class)).isEmpty();
        mockMvc.perform(get("/management/health/readiness")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void registrationMigrationPreservesActiveAndAdministrativelyDisabledAccounts() throws Exception {
        String schema = "activation_migration_" + UUID.randomUUID().toString().replace("-", "");
        try {
            try (var connection = migrationConnection(); var statement = connection.createStatement()) {
                statement.execute("CREATE SCHEMA " + schema);
                connection.setSchema(schema);
                statement.execute(
                    """
                    CREATE TABLE jhi_user (
                        id bigint PRIMARY KEY,
                        activated boolean NOT NULL,
                        password_hash varchar(60) NOT NULL,
                        activation_key varchar(20),
                        reset_key varchar(20),
                        reset_date timestamp
                    )
                    """
                );
                statement.execute(
                    """
                    INSERT INTO jhi_user VALUES
                       (1, true, 'active-hash', NULL, 'existing-reset-key', CURRENT_TIMESTAMP),
                       (2, false, 'untrusted-hash', 'legacy-activation', NULL, NULL),
                       (3, false, 'disabled-hash', NULL, NULL, NULL)
                    """
                );
                var database = new PostgresDatabase();
                database.setConnection(new JdbcConnection(connection));
                database.setDefaultSchemaName(schema);
                database.setLiquibaseSchemaName(schema);
                for (String changeLog : List.of("02_registration_activation.xml", "03_password_recovery.xml")) {
                    var migration = new Liquibase("config/liquibase/changelog/" + changeLog, new ClassLoaderResourceAccessor(), database);
                    migration.setChangeLogParameter("datetimeType", "timestamp");
                    migration.update(new Contexts(), new LabelExpression());
                }
            }
            assertThat(jdbcTemplate.queryForList("SELECT user_id FROM " + schema + ".registration_activation", Long.class)).containsExactly(
                2L
            );
            assertThat(
                jdbcTemplate.queryForObject("SELECT password_hash FROM " + schema + ".jhi_user WHERE id = 1", String.class)
            ).isEqualTo("active-hash");
            assertThat(jdbcTemplate.queryForList("SELECT user_id FROM " + schema + ".password_recovery", Long.class)).isEmpty();
            assertThat(
                jdbcTemplate.queryForObject("SELECT password_hash FROM " + schema + ".jhi_user WHERE id = 2", String.class)
            ).isNull();
            assertThat(
                jdbcTemplate.queryForObject("SELECT password_hash FROM " + schema + ".jhi_user WHERE id = 3", String.class)
            ).isEqualTo("disabled-hash");
            assertThat(
                jdbcTemplate.queryForObject(
                    "SELECT count(*) FROM information_schema.columns WHERE table_schema = ? AND table_name = 'jhi_user' AND column_name IN ('activation_key', 'reset_key', 'reset_date')",
                    Integer.class,
                    schema
                )
            ).isZero();
        } finally {
            try (var connection = migrationConnection(); var statement = connection.createStatement()) {
                statement.execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
            }
        }
    }

    private Connection migrationConnection() throws SQLException {
        return DriverManager.getConnection(
            environment.getRequiredProperty("spring.datasource.url"),
            environment.getRequiredProperty("spring.datasource.username"),
            environment.getRequiredProperty("spring.datasource.password")
        );
    }

    @ParameterizedTest
    @ValueSource(booleans = { false, true })
    void activatedAccountCanSignInWithoutSmtp(boolean rememberMe) throws Exception {
        String authorization = mockMvc
            .perform(
                post("/api/authenticate")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"username":"user","password":"user","rememberMe":%s}
                        """.formatted(rememberMe)
                    )
            )
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getHeader(HttpHeaders.AUTHORIZATION);
        assertThat(authorization).startsWith("Bearer ");

        var jwt = jwtDecoder.decode(authorization.substring("Bearer ".length()));
        assertThat(Duration.between(jwt.getIssuedAt(), jwt.getExpiresAt())).isEqualTo(Duration.ofSeconds(rememberMe ? 2592000 : 86400));
        mockMvc
            .perform(get("/api/account").header(HttpHeaders.AUTHORIZATION, authorization))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.login").value("user"));
    }

    @Test
    void registeringWithoutSmtpReturnsServiceUnavailableWithoutCreatingAccount() throws Exception {
        mockMvc
            .perform(
                post("/api/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"login":"mail-unavailable","email":"mail-unavailable@example.com"}
                        """
                    )
            )
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.message").value("error.registration.mailUnavailable"));

        assertThat(userRepository.findOneByLogin("mail-unavailable")).isEmpty();
        assertThat(userRepository.findOneByEmailIgnoreCase("mail-unavailable@example.com")).isEmpty();
    }

    @Test
    void passwordResetWithoutSmtpDoesNotChangeStoredResetState() throws Exception {
        String email = "user@localhost";
        User before = userRepository.findOneByEmailIgnoreCase(email).orElseThrow();

        mockMvc
            .perform(
                post("/api/account/reset-password/init").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + email + "\"}")
            )
            .andExpect(status().isAccepted());

        User after = userRepository.findOneByEmailIgnoreCase(email).orElseThrow();
        assertThat(after.getPassword()).isEqualTo(before.getPassword());
        assertThat(
            jdbcTemplate.queryForList("SELECT user_id FROM password_recovery WHERE user_id = ?", Long.class, before.getId())
        ).isEmpty();
    }

    @Test
    void allMailEntryPointsHandleAnUnconfiguredTransport() {
        User user = new User();
        user.setEmail("mail-unavailable@example.com");

        MailService target = AopTestUtils.getUltimateTargetObject(mailService);

        assertThatCode(() -> {
            target.sendEmail(user.getEmail(), "Test", "Test message", false, false);
            target.sendEmailFromTemplate(user, "mail/activationEmail", "email.activation.title");
            target.sendActivationEmail(user.getEmail(), "en", "012345");
            target.sendCreationEmail(user);
            target.sendPasswordResetMail(user.getEmail(), "en", "012345");
        }).doesNotThrowAnyException();
    }

    @Test
    void localProfileStartsWithAnUnresponsiveSmtpServer() throws Exception {
        // Accept TCP connections without ever sending an SMTP greeting.
        try (ServerSocket smtp = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            try (
                ConfigurableApplicationContext context = localApplication()
                    .run(
                        startupArguments(
                            "VAULT_JWT_SECRET=" + JWT_SECRET,
                            "spring.mail.host=127.0.0.1",
                            "spring.mail.port=" + smtp.getLocalPort(),
                            "spring.mail.properties.mail.smtp.timeout=500"
                        )
                    )
            ) {
                assertThat(context.getBeansOfType(JavaMailSender.class)).hasSize(1);
                assertThat(context.getBean(ApplicationAvailability.class).getReadinessState()).isEqualTo(ReadinessState.ACCEPTING_TRAFFIC);
            }
        }
    }

    @Test
    void localProfileTreatsBlankSmtpHostAsUnconfigured() {
        try (
            ConfigurableApplicationContext context = localApplication()
                .run(startupArguments("VAULT_JWT_SECRET=" + JWT_SECRET, "spring.mail.host="))
        ) {
            assertThat(context.getBean(MailService.class).isMailConfigured()).isFalse();
            assertThat(context.getBean(ApplicationAvailability.class).getReadinessState()).isEqualTo(ReadinessState.ACCEPTING_TRAFFIC);
        }
    }

    @ParameterizedTest
    @EnumSource(RejectedKey.class)
    void absentOrInvalidJwtKeyPreventsStartup(RejectedKey rejectedKey) {
        String[] overrides = rejectedKey.value == null ? new String[0] : new String[] { "VAULT_JWT_SECRET=" + rejectedKey.value };
        Throwable startupFailure = catchThrowable(() -> {
            try (ConfigurableApplicationContext ignored = localApplication().run(startupArguments(overrides))) {}
        });
        assertThat(startupFailure)
            .hasRootCauseInstanceOf(IllegalArgumentException.class)
            .hasRootCauseMessage("VAULT_JWT_SECRET must be standard Base64 encoding of exactly 64 bytes");
    }

    @Test
    void liquibaseFailurePreventsApplicationReadyEvent() {
        AtomicBoolean applicationReadyObserved = new AtomicBoolean();
        SpringApplication application = localApplication();
        application.addListeners((ApplicationListener<ApplicationReadyEvent>) event -> applicationReadyObserved.set(true));

        Throwable startupFailure = catchThrowable(() -> {
            try (
                ConfigurableApplicationContext ignored = application.run(
                    startupArguments(
                        "VAULT_JWT_SECRET=" + JWT_SECRET,
                        "spring.liquibase.url=" + environment.getRequiredProperty("spring.datasource.url"),
                        "spring.liquibase.user=missing_liquibase_user",
                        "spring.liquibase.password=invalid-password"
                    )
                )
            ) {}
        });

        assertThat(startupFailure)
            .rootCause()
            .isInstanceOfSatisfying(PSQLException.class, failure -> assertThat(failure.getSQLState()).isEqualTo("28P01"));
        assertThat(applicationReadyObserved).isFalse();
    }

    private SpringApplication localApplication() {
        // A separate class loader gives the temporary context its own JCache manager.
        DefaultResourceLoader resourceLoader = new DefaultResourceLoader(new ClassLoader(getClass().getClassLoader()) {});
        SpringApplication application = new SpringApplication(resourceLoader, VaultApp.class);
        application.setWebApplicationType(WebApplicationType.SERVLET);
        StandardEnvironment isolatedEnvironment = new StandardEnvironment();
        isolatedEnvironment.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        isolatedEnvironment.getPropertySources().remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        application.setEnvironment(isolatedEnvironment);
        return application;
    }

    private String[] startupArguments(String... overrides) {
        List<String> arguments = new ArrayList<>(
            List.of(
                CONFIG_LOCATION,
                "spring.profiles.active=local",
                "spring.main.banner-mode=off",
                "spring.datasource.url=" + environment.getRequiredProperty("spring.datasource.url"),
                "spring.datasource.username=" + environment.getRequiredProperty("spring.datasource.username"),
                "spring.datasource.password=" + environment.getRequiredProperty("spring.datasource.password"),
                "server.port=0",
                "logging.level.root=OFF"
            )
        );
        arguments.addAll(List.of(overrides));
        return arguments.stream().map(argument -> "--" + argument).toArray(String[]::new);
    }

    private static String generateKey(int length) {
        byte[] key = new byte[length];
        new SecureRandom().nextBytes(key);
        return Base64.getEncoder().encodeToString(key);
    }

    private enum RejectedKey {
        ABSENT(null),
        MALFORMED("not-valid-base64!"),
        TOO_SHORT(generateKey(32));

        private final String value;

        RejectedKey(String value) {
            this.value = value;
        }
    }
}
