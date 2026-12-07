package com.syht.vaultapp.security;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Derives a purpose-specific key using HKDF-SHA-256 (RFC 5869). */
public final class EmailCodeMac {

    public enum Purpose {
        ACTIVATION,
        PASSWORD_RECOVERY,
    }

    private final byte[] activationKey;
    private final byte[] recoveryKey;

    public EmailCodeMac(byte[] jwtSecret) {
        try {
            Mac extract = Mac.getInstance("HmacSHA256");
            extract.init(new SecretKeySpec(new byte[32], "HmacSHA256"));
            byte[] pseudorandomKey = extract.doFinal(jwtSecret);
            try {
                activationKey = expand(pseudorandomKey, "vault/account-activation/v1");
                recoveryKey = expand(pseudorandomKey, "vault/password-recovery/v1");
            } finally {
                Arrays.fill(pseudorandomKey, (byte) 0);
            }
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Email code verifier unavailable");
        }
    }

    private static byte[] expand(byte[] pseudorandomKey, String label) throws GeneralSecurityException {
        Mac expand = Mac.getInstance("HmacSHA256");
        expand.init(new SecretKeySpec(pseudorandomKey, "HmacSHA256"));
        expand.update(label.getBytes(StandardCharsets.UTF_8));
        return expand.doFinal(new byte[] { 1 });
    }

    public String verifier(Purpose purpose, String account, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            byte[] key =
                switch (purpose) {
                    case ACTIVATION -> activationKey;
                    case PASSWORD_RECOVERY -> recoveryKey;
                };
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            mac.update(account.getBytes(StandardCharsets.UTF_8));
            mac.update((byte) 0);
            return Base64.getEncoder().encodeToString(mac.doFinal(code.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Email code verifier unavailable");
        }
    }
}
