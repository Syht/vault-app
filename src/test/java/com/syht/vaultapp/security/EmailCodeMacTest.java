package com.syht.vaultapp.security;

import static com.syht.vaultapp.security.EmailCodeMac.Purpose.ACTIVATION;
import static com.syht.vaultapp.security.EmailCodeMac.Purpose.PASSWORD_RECOVERY;
import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import org.junit.jupiter.api.Test;

class EmailCodeMacTest {

    @Test
    void verifierIsStableAndSeparatesKeyAccountAndCode() {
        byte[] key = new byte[64];
        Arrays.fill(key, (byte) 7);
        var first = new EmailCodeMac(key);
        var second = new EmailCodeMac(key);
        assertEquals(first.verifier(ACTIVATION, "1:nonce", "000001"), second.verifier(ACTIVATION, "1:nonce", "000001"));
        assertNotEquals(first.verifier(ACTIVATION, "1:nonce", "000001"), first.verifier(ACTIVATION, "1:nonce", "000002"));
        assertNotEquals(first.verifier(ACTIVATION, "1:nonce", "000001"), first.verifier(ACTIVATION, "2:nonce", "000001"));
        assertNotEquals(first.verifier(ACTIVATION, "1:nonce", "000001"), first.verifier(PASSWORD_RECOVERY, "1:nonce", "000001"));
        key[0]++;
        assertNotEquals(first.verifier(ACTIVATION, "1:nonce", "000001"), new EmailCodeMac(key).verifier(ACTIVATION, "1:nonce", "000001"));
    }
}
