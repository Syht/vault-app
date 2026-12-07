package com.syht.vaultapp.service;

import com.syht.vaultapp.domain.EmailCodeState;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.security.EmailCodeMac;
import com.syht.vaultapp.security.EmailCodeMac.Purpose;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.UUID;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

final class EmailCodeSupport {

    private static final SecureRandom RANDOM = new SecureRandom();

    private EmailCodeSupport() {}

    static String issue(EmailCodeState state, User user, EmailCodeMac mac, Purpose purpose, Instant now) {
        String code;
        do {
            code = formatCode(RANDOM.nextInt(1_000_000));
        } while (state.getVerifier() != null && matches(state, user, mac, purpose, code));

        UUID nonce = UUID.randomUUID();
        state.issue(nonce, mac.verifier(purpose, context(user, nonce.toString(), purpose), code), now);
        return code;
    }

    static boolean matches(EmailCodeState state, User user, EmailCodeMac mac, Purpose purpose, String code) {
        String computed = mac.verifier(purpose, context(user, state.getNonce(), purpose), code);
        return MessageDigest.isEqual(state.getVerifier().getBytes(StandardCharsets.US_ASCII), computed.getBytes(StandardCharsets.US_ASCII));
    }

    private static String context(User user, String nonce, Purpose purpose) {
        String account = user.getId() + ":" + nonce + ":" + user.getEmail().toLowerCase(Locale.ROOT);
        // A password change invalidates any recovery code issued for the previous password.
        return purpose == Purpose.PASSWORD_RECOVERY ? account + "\u0000" + user.getPassword() : account;
    }

    static String formatCode(int number) {
        return String.format(Locale.ROOT, "%06d", number);
    }

    static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }

    static void afterCommit(Runnable action) {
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
