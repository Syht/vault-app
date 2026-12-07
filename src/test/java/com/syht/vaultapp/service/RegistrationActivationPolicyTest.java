package com.syht.vaultapp.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.syht.vaultapp.domain.EmailCodeState;
import com.syht.vaultapp.domain.PasswordRecovery;
import com.syht.vaultapp.domain.RegistrationActivation;
import java.time.Instant;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class RegistrationActivationPolicyTest {

    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

    @Test
    void sixDigitsIncludeLeadingZeros() {
        assertThat(EmailCodeSupport.formatCode(42)).isEqualTo("000042");
    }

    @ParameterizedTest
    @MethodSource("emailCodeStates")
    void codeExpiresAtExactlyFifteenMinutes(EmailCodeState activation) {
        issue(activation, START);
        assertThat(activation.canVerify(START.plusSeconds(899))).isTrue();
        assertThat(activation.canVerify(START.plusSeconds(900))).isFalse();
    }

    @ParameterizedTest
    @MethodSource("emailCodeStates")
    void resendsKeepTheRollingFailureWindow(EmailCodeState activation) {
        issue(activation, START);
        for (int i = 0; i < 5; i++) {
            assertThat(activation.canVerify(START.plusSeconds(5))).isTrue();
            activation.recordFailure(START.plusSeconds(5));
        }
        assertThat(activation.canVerify(START.plusSeconds(6))).isFalse();
        issue(activation, START.plusSeconds(60));
        for (int i = 0; i < 5; i++) {
            activation.recordFailure(START.plusSeconds(70));
        }
        issue(activation, START.plusSeconds(3530));
        assertThat(activation.canVerify(START.plusSeconds(3604))).isFalse();
        assertThat(activation.canVerify(START.plusSeconds(3605))).isTrue();
    }

    @ParameterizedTest
    @MethodSource("emailCodeStates")
    void firstSendCountsAndEachOlderSendExpiresIndividually(EmailCodeState activation) {
        issue(activation, START);
        assertThat(activation.canSend(START.plusSeconds(59))).isFalse();
        for (int i = 1; i < 5; i++) {
            Instant next = START.plusSeconds(i * 60L);
            assertThat(activation.canSend(next)).isTrue();
            issue(activation, next);
        }
        assertThat(activation.canSend(START.plusSeconds(3599))).isFalse();
        assertThat(activation.canSend(START.plusSeconds(3600))).isTrue();
        issue(activation, START.plusSeconds(3600));
        assertThat(activation.canSend(START.plusSeconds(3659))).isFalse();
    }

    @Test
    void consumingRecoveryCodeKeepsTheSendCooldown() {
        var recovery = new PasswordRecovery(1L);
        issue(recovery, START);
        recovery.consume();
        assertThat(recovery.canVerify(START.plusSeconds(5))).isFalse();
        assertThat(recovery.canSend(START.plusSeconds(59))).isFalse();
        assertThat(recovery.canSend(START.plusSeconds(60))).isTrue();
    }

    private static Stream<EmailCodeState> emailCodeStates() {
        return Stream.of(new RegistrationActivation(1L), new PasswordRecovery(1L));
    }

    private static void issue(EmailCodeState activation, Instant now) {
        activation.issue(UUID.randomUUID(), "test-verifier", now);
    }
}
