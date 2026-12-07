package com.syht.vaultapp.service;

import com.syht.vaultapp.domain.RegistrationActivation;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.RegistrationActivationRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.ActivationCodeMac;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
@Transactional
@RequiredArgsConstructor
@Slf4j
public class RegistrationActivationService {

    private final UserService users;
    private final UserRepository userRepository;
    private final RegistrationActivationRepository activations;
    private final PasswordEncoder passwordEncoder;
    private final ActivationCodeMac codeMac;
    private final MailService mail;
    private final SecureRandom random = new SecureRandom();

    public void register(AdminUserDTO details) {
        User user = users.registerUser(details);
        RegistrationActivation activation = new RegistrationActivation(user.getId());
        send(user, activation, now());
        activations.save(activation);
    }

    public void resend(String email) {
        User user = userRepository.lockByEmail(email).filter(candidate -> !candidate.isActivated()).orElse(null);
        if (user == null) {
            return;
        }
        RegistrationActivation activation = activations.findById(user.getId()).orElse(null);
        Instant now = now();
        if (activation != null && activation.canSend(now)) {
            send(user, activation, now);
        }
    }

    public boolean activate(String email, String code, String password) {
        User user = userRepository.lockByEmail(email).filter(candidate -> !candidate.isActivated()).orElse(null);
        if (user == null) {
            return false;
        }
        RegistrationActivation activation = activations.findById(user.getId()).orElse(null);
        Instant now = now();
        if (activation == null || !activation.canVerify(now)) {
            return false;
        }
        if (!matches(user, activation, code)) {
            activation.recordFailure(now);
            return false;
        }
        user.setPassword(passwordEncoder.encode(password));
        user.setActivated(true);
        activations.delete(activation);
        afterCommit(() -> users.clearUserCaches(user));
        return true;
    }

    private void send(User user, RegistrationActivation activation, Instant now) {
        String code;
        do {
            code = formatCode(random.nextInt(1_000_000));
        } while (activation.getVerifier() != null && matches(user, activation, code));

        UUID nonce = UUID.randomUUID();
        activation.issue(nonce, codeMac.verifier(accountContext(user, nonce.toString()), code), now);
        String recipient = user.getEmail();
        String language = user.getLangKey();
        String issuedCode = code;
        afterCommit(() -> {
            try {
                mail.sendActivationEmail(recipient, language, issuedCode);
            } catch (RuntimeException ex) {
                log.warn("Activation email could not be queued ({})", ex.getClass().getSimpleName());
            }
        });
    }

    private boolean matches(User user, RegistrationActivation activation, String code) {
        String computed = codeMac.verifier(accountContext(user, activation.getNonce()), code);
        return MessageDigest.isEqual(
            activation.getVerifier().getBytes(StandardCharsets.US_ASCII),
            computed.getBytes(StandardCharsets.US_ASCII)
        );
    }

    private static String accountContext(User user, String nonce) {
        return user.getId() + ":" + nonce + ":" + user.getEmail().toLowerCase(Locale.ROOT);
    }

    static String formatCode(int number) {
        return String.format(Locale.ROOT, "%06d", number);
    }

    private static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }

    private static void afterCommit(Runnable action) {
        TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            }
        );
    }
}
