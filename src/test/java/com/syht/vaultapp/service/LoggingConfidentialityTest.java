package com.syht.vaultapp.service;

import static com.syht.vaultapp.security.SecurityUtils.JWT_ALGORITHM;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.syht.vaultapp.aop.logging.LoggingAspect;
import com.syht.vaultapp.config.AsyncConfiguration;
import com.syht.vaultapp.config.SecurityJwtConfiguration;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.management.SecurityMetersService;
import com.syht.vaultapp.repository.AuthorityRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import com.syht.vaultapp.service.dto.UserDTO;
import com.syht.vaultapp.web.rest.vm.LoginVM;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.aop.aspectj.annotation.AspectJProxyFactory;
import org.springframework.boot.autoconfigure.task.TaskExecutionProperties;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Profile;
import org.springframework.core.task.AsyncTaskExecutor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Service;
import org.thymeleaf.spring6.SpringTemplateEngine;
import tech.jhipster.config.JHipsterProperties;

class LoggingConfidentialityTest {

    private static final String SENTINEL = "private-test-sentinel";

    @Test
    void aspectLogsOnlyMethodAndExceptionMetadata() {
        var target = new TraceTarget();
        var factory = new AspectJProxyFactory(target);
        factory.setProxyTargetClass(true);
        factory.addAspect(new LoggingAspect());
        TraceTarget proxy = factory.getProxy();

        try (var capture = new LogCapture(TraceTarget.class)) {
            assertTrue(proxy.echo(SENTINEL + "-argument").equals(SENTINEL + "-result"));
            var rejection = assertThrows(IllegalArgumentException.class, () -> proxy.reject(SENTINEL + "-argument"));
            assertTrue(rejection == target.rejection, "The original exception must propagate");
            assertEquals(2, target.calls, "Each proxied invocation must proceed exactly once");

            assertEquals(
                List.of(Level.DEBUG, Level.DEBUG, Level.DEBUG, Level.ERROR),
                capture.events().stream().map(ILoggingEvent::getLevel).toList()
            );
            assertEquals(
                List.of(
                    "Enter: echo()",
                    "Exit: echo()",
                    "Enter: reject()",
                    "Exception in reject() of type java.lang.IllegalArgumentException"
                ),
                capture.events().stream().map(ILoggingEvent::getFormattedMessage).toList()
            );
            capture.assertConfidential();
        }
    }

    @Test
    void userRepresentationsExcludeCredentialsAndContactData() {
        User user = privateUser();
        user.setActivationKey(SENTINEL + "-activation");
        user.setResetKey(SENTINEL + "-reset");
        LoginVM login = new LoginVM();
        login.setUsername(user.getLogin());
        login.setPassword(user.getPassword());

        assertPrivate(user.toString());
        assertPrivate(new UserDTO(user).toString());
        assertPrivate(new AdminUserDTO(user).toString());
        assertPrivate(login.toString());
    }

    @Test
    void activationAndPasswordResetDoNotLogKeysOrUserData() {
        UserRepository repository = mock(UserRepository.class);
        PasswordEncoder encoder = mock(PasswordEncoder.class);
        var users = new UserService(
            repository,
            encoder,
            mock(AuthorityRepository.class),
            new ConcurrentMapCacheManager(UserRepository.USERS_BY_LOGIN_CACHE, UserRepository.USERS_BY_EMAIL_CACHE)
        );
        User user = privateUser();
        String activationKey = SENTINEL + "-activation";
        String resetKey = SENTINEL + "-reset";
        String password = SENTINEL + "-new-password";
        String hash = SENTINEL + "-new-hash";
        user.setActivationKey(activationKey);
        user.setResetKey(resetKey);
        user.setResetDate(Instant.now());
        when(repository.findOneByActivationKey(activationKey)).thenReturn(Optional.of(user));
        when(repository.findOneByResetKey(resetKey)).thenReturn(Optional.of(user));
        when(encoder.encode(password)).thenReturn(hash);

        try (var capture = new LogCapture(UserService.class)) {
            assertTrue(users.activateRegistration(activationKey).isPresent());
            assertTrue(user.isActivated());
            assertNull(user.getActivationKey());
            assertTrue(users.completePasswordReset(password, resetKey).isPresent());
            assertNull(user.getResetKey());
            assertNull(user.getResetDate());
            assertTrue(hash.equals(user.getPassword()), "The new password hash must be stored");

            assertTrue(capture.events().stream().anyMatch(event -> event.getLevel() == Level.DEBUG));
            capture.assertConfidential();
        }
    }

    @Test
    void mailFailureDoesNotLogMessageRecipientOrCause() {
        JavaMailSender sender = mock(JavaMailSender.class);
        var message = new MimeMessage((Session) null);
        when(sender.createMimeMessage()).thenReturn(message);
        doThrow(new MailSendException(SENTINEL + "-smtp-message", new IllegalStateException(SENTINEL + "-smtp-cause")))
            .when(sender)
            .send(message);
        var properties = new JHipsterProperties();
        properties.getMail().setFrom("vault@example.com");
        var mail = new MailService(properties, sender, mock(MessageSource.class), mock(SpringTemplateEngine.class));

        try (var capture = new LogCapture(MailService.class)) {
            mail.sendEmail(SENTINEL + "@example.com", SENTINEL + "-subject", SENTINEL + "-body", false, false);

            assertTrue(capture.events().stream().anyMatch(event -> event.getLevel() == Level.WARN));
            capture.assertConfidential();
        }
    }

    @Test
    void unhandledAsyncFailureLogsOnlyMethodAndExceptionMetadata() throws NoSuchMethodException {
        var configuration = new AsyncConfiguration(new TaskExecutionProperties());
        var handler = configuration.getAsyncUncaughtExceptionHandler();
        var method = TraceTarget.class.getDeclaredMethod("reject", String.class);
        var failure = new IllegalArgumentException(SENTINEL + "-async-message", new IllegalStateException(SENTINEL + "-async-cause"));

        try (var capture = new LogCapture(AsyncConfiguration.class)) {
            handler.handleUncaughtException(failure, method, SENTINEL + "-async-argument");

            assertEquals(1, capture.events().size());
            assertEquals(Level.ERROR, capture.events().getFirst().getLevel());
            String message = capture.events().getFirst().getFormattedMessage();
            assertTrue(message.contains(TraceTarget.class.getName() + ".reject()"));
            assertTrue(message.contains(IllegalArgumentException.class.getName()));
            capture.assertConfidential();
        }
    }

    @Test
    void failedExecutorTaskLogsOnlyTheExceptionTypeAndKeepsItsCause() {
        var failure = new IllegalStateException(SENTINEL + "-executor-message", new IllegalArgumentException(SENTINEL + "-executor-cause"));
        Callable<Void> task = () -> {
            throw failure;
        };

        try (
            var context = new AnnotationConfigApplicationContext(TaskExecutionProperties.class, AsyncConfiguration.class);
            var capture = new LogCapture(AsyncConfiguration.class)
        ) {
            var executor = context.getBean("taskExecutor", AsyncTaskExecutor.class);
            var future = executor.submit(task);

            var executionFailure = assertThrows(ExecutionException.class, () -> future.get(5, TimeUnit.SECONDS));
            assertTrue(executionFailure.getCause() == failure, "The original exception must be available to the caller");
            assertEquals(1, capture.events().size());
            assertEquals(Level.ERROR, capture.events().getFirst().getLevel());
            assertTrue(capture.events().getFirst().getFormattedMessage().contains(IllegalStateException.class.getName()));
            capture.assertConfidential();
        }
    }

    @Test
    void unknownJwtFailureLogsOnlyTheExceptionType() {
        var environment = new MockEnvironment();
        environment.setActiveProfiles("local");
        String key = Base64.getEncoder().encodeToString(new byte[64]);
        var configuration = new SecurityJwtConfiguration(key, environment);
        var builder = mock(NimbusJwtDecoder.SecretKeyJwtDecoderBuilder.class);
        var delegate = mock(NimbusJwtDecoder.class);
        var dataFailure = new JwtException(SENTINEL + "-jwt-message", new IllegalStateException(SENTINEL + "-jwt-cause"));
        String token = SENTINEL + "-jwt-token";
        when(builder.macAlgorithm(JWT_ALGORITHM)).thenReturn(builder);
        when(builder.build()).thenReturn(delegate);
        when(delegate.decode(token)).thenThrow(dataFailure);

        try (var decoderClass = mockStatic(NimbusJwtDecoder.class); var capture = new LogCapture(SecurityJwtConfiguration.class)) {
            decoderClass.when(() -> NimbusJwtDecoder.withSecretKey(any(SecretKey.class))).thenReturn(builder);
            var decoder = configuration.jwtDecoder(mock(SecurityMetersService.class));

            assertTrue(assertThrows(JwtException.class, () -> decoder.decode(token)) == dataFailure);
            assertEquals(1, capture.events().size());
            assertEquals(Level.ERROR, capture.events().getFirst().getLevel());
            assertTrue(capture.events().getFirst().getFormattedMessage().contains(JwtException.class.getName()));
            capture.assertConfidential();
        }
    }

    private static User privateUser() {
        User user = new User();
        user.setId(42L);
        user.setLogin(SENTINEL + "-login");
        user.setFirstName(SENTINEL + "-first-name");
        user.setLastName(SENTINEL + "-last-name");
        user.setEmail(SENTINEL + "@example.com");
        user.setImageUrl("https://example.com/" + SENTINEL);
        user.setPassword(SENTINEL + "-hash");
        return user;
    }

    private static void assertPrivate(String text) {
        assertTrue(!text.contains(SENTINEL), "Private fixture data must not appear in diagnostics");
    }

    @Service
    @Profile("logging-confidentiality-fixture")
    static class TraceTarget {

        private final IllegalArgumentException rejection = new IllegalArgumentException(
            SENTINEL + "-message",
            new IllegalStateException(SENTINEL + "-cause")
        );
        private int calls;

        public Object echo(String input) {
            calls++;
            return SENTINEL + "-result";
        }

        public void reject(String input) {
            calls++;
            throw rejection;
        }
    }

    private static final class LogCapture implements AutoCloseable {

        private final Logger logger;
        private final Level previousLevel;
        private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

        private LogCapture(Class<?> type) {
            logger = (Logger) LoggerFactory.getLogger(type);
            previousLevel = logger.getLevel();
            appender.start();
            logger.addAppender(appender);
            logger.setLevel(Level.DEBUG);
        }

        private List<ILoggingEvent> events() {
            return appender.list;
        }

        private void assertConfidential() {
            for (ILoggingEvent event : events()) {
                assertPrivate(event.getMessage());
                assertPrivate(event.getFormattedMessage());
                assertNull(event.getThrowableProxy(), "Logs must not attach an exception with arbitrary data");
                Object[] arguments = event.getArgumentArray();
                Stream<Object> values = arguments == null ? Stream.empty() : Arrays.stream(arguments);
                values.forEach(value -> {
                    assertTrue(
                        value == null || value instanceof String || value instanceof Number,
                        "Log arguments must contain only metadata"
                    );
                    assertPrivate(String.valueOf(value));
                });
            }
        }

        @Override
        public void close() {
            logger.detachAppender(appender);
            logger.setLevel(previousLevel);
            appender.stop();
        }
    }
}
