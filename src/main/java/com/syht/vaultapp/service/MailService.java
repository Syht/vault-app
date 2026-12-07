package com.syht.vaultapp.service;

import com.syht.vaultapp.domain.User;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.MessageSource;
import org.springframework.lang.Nullable;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import tech.jhipster.config.JHipsterProperties;

/**
 * Service for sending emails asynchronously.
 * <p>
 * We use the {@link Async} annotation to send emails asynchronously.
 */
@Service
@Slf4j
public class MailService {

    private static final String USER = "user";

    private static final String BASE_URL = "baseUrl";

    private final JHipsterProperties jHipsterProperties;

    @Nullable
    private final JavaMailSender javaMailSender;

    private final MessageSource messageSource;

    private final SpringTemplateEngine templateEngine;

    public MailService(
        JHipsterProperties jHipsterProperties,
        @Nullable JavaMailSender javaMailSender,
        MessageSource messageSource,
        SpringTemplateEngine templateEngine
    ) {
        this.jHipsterProperties = jHipsterProperties;
        this.javaMailSender = javaMailSender instanceof JavaMailSenderImpl sender && sender.getHost() != null && sender.getHost().isBlank()
            ? null
            : javaMailSender;
        this.messageSource = messageSource;
        this.templateEngine = templateEngine;
    }

    public boolean isMailConfigured() {
        return javaMailSender != null;
    }

    @Async
    public void sendEmail(String to, String subject, String content, boolean isMultipart, boolean isHtml) {
        this.sendEmailSync(to, subject, content, isMultipart, isHtml);
    }

    private void sendEmailSync(String to, String subject, String content, boolean isMultipart, boolean isHtml) {
        if (javaMailSender == null) {
            log.debug("Skipping email because no mail transport is configured");
            return;
        }

        try {
            MimeMessage mimeMessage = javaMailSender.createMimeMessage();
            MimeMessageHelper message = new MimeMessageHelper(mimeMessage, isMultipart, StandardCharsets.UTF_8.name());
            message.setTo(to);
            message.setFrom(jHipsterProperties.getMail().getFrom());
            message.setSubject(subject);
            message.setText(content, isHtml);
            javaMailSender.send(mimeMessage);
            log.debug("Sent email");
        } catch (MailException | MessagingException e) {
            log.warn("Email could not be sent ({})", e.getClass().getSimpleName());
        }
    }

    @Async
    public void sendEmailFromTemplate(User user, String templateName, String titleKey) {
        this.sendEmailFromTemplateSync(user, templateName, titleKey);
    }

    private void sendEmailFromTemplateSync(User user, String templateName, String titleKey) {
        if (!isMailConfigured()) {
            log.debug("Skipping email because no mail transport is configured");
            return;
        }
        if (user.getEmail() == null) {
            log.debug("Skipping email because the recipient has no email address");
            return;
        }
        Locale locale = Locale.forLanguageTag(user.getLangKey());
        Context context = new Context(locale);
        context.setVariable(USER, user);
        context.setVariable(BASE_URL, jHipsterProperties.getMail().getBaseUrl());
        String content = templateEngine.process(templateName, context);
        String subject = messageSource.getMessage(titleKey, null, locale);
        this.sendEmailSync(user.getEmail(), subject, content, false, true);
    }

    @Async
    public void sendActivationEmail(String email, String language, String code) {
        sendCodeEmail(email, language, code, "mail/activationEmail", "email.activation.title", "activationCode");
    }

    @Async
    public void sendPasswordResetMail(String email, String language, String code) {
        sendCodeEmail(email, language, code, "mail/passwordResetEmail", "email.reset.title", "recoveryCode");
    }

    private void sendCodeEmail(String email, String language, String code, String template, String titleKey, String variable) {
        if (!isMailConfigured()) {
            return;
        }
        try {
            Locale locale = language == null ? Locale.ENGLISH : Locale.forLanguageTag(language);
            Context context = new Context(locale);
            context.setVariable(variable, code);
            String subject = messageSource.getMessage(titleKey, null, locale);
            String content = templateEngine.process(template, context);
            this.sendEmailSync(email, subject, content, false, true);
        } catch (RuntimeException ex) {
            log.warn("Code email could not be prepared ({})", ex.getClass().getSimpleName());
        }
    }

    @Async
    public void sendCreationEmail(User user) {
        log.debug("Sending creation email");
        this.sendEmailFromTemplateSync(user, "mail/creationEmail", "email.activation.title");
    }
}
