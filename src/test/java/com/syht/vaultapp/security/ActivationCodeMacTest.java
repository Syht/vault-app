package com.syht.vaultapp.security;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import org.junit.jupiter.api.Test;

class ActivationCodeMacTest {

    @Test
    void verifierIsStableAndSeparatesKeyAccountAndCode() {
        byte[] key = new byte[64];
        Arrays.fill(key, (byte) 7);
        var first = new ActivationCodeMac(key);
        var second = new ActivationCodeMac(key);
        assertEquals(first.verifier("1:nonce", "000001"), second.verifier("1:nonce", "000001"));
        assertNotEquals(first.verifier("1:nonce", "000001"), first.verifier("1:nonce", "000002"));
        assertNotEquals(first.verifier("1:nonce", "000001"), first.verifier("2:nonce", "000001"));
        key[0]++;
        assertNotEquals(first.verifier("1:nonce", "000001"), new ActivationCodeMac(key).verifier("1:nonce", "000001"));
    }
}
