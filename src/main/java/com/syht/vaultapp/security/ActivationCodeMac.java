package com.syht.vaultapp.security;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Derives a purpose-specific key using HKDF-SHA-256 (RFC 5869). */
public final class ActivationCodeMac {

    private final byte[] key;

    public ActivationCodeMac(byte[] jwtSecret) {
        try {
            Mac extract = Mac.getInstance("HmacSHA256");
            extract.init(new SecretKeySpec(new byte[32], "HmacSHA256"));
            byte[] pseudorandomKey = extract.doFinal(jwtSecret);
            Mac expand = Mac.getInstance("HmacSHA256");
            expand.init(new SecretKeySpec(pseudorandomKey, "HmacSHA256"));
            expand.update("vault/account-activation/v1".getBytes(StandardCharsets.UTF_8));
            this.key = expand.doFinal(new byte[] { 1 });
            java.util.Arrays.fill(pseudorandomKey, (byte) 0);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Activation verifier unavailable");
        }
    }

    public String verifier(String account, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            mac.update(account.getBytes(StandardCharsets.UTF_8));
            mac.update((byte) 0);
            return Base64.getEncoder().encodeToString(mac.doFinal(code.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Activation verifier unavailable");
        }
    }
}
