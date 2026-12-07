package com.syht.vaultapp.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@MappedSuperclass
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public abstract class EmailCodeState {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Getter
    @Column(name = "code_nonce", length = 36)
    private String nonce;

    @Getter
    @Column(name = "code_verifier", length = 64)
    private String verifier;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "code_failures", nullable = false)
    private int codeFailures;

    // At most ten failures and five sends are stored. Keep exact timestamps
    // so the limits roll independently rather than resetting on a fixed window.
    @Column(name = "failure_history", length = 300)
    private String failureHistory;

    @Column(name = "send_history", length = 150)
    private String sendHistory;

    protected EmailCodeState(Long userId) {
        this.userId = userId;
    }

    public boolean canSend(Instant now) {
        List<Instant> sends = recent(sendHistory, now);
        return sends.size() < 5 && (sends.isEmpty() || !now.isBefore(sends.getLast().plusSeconds(60)));
    }

    public void issue(UUID nonce, String verifier, Instant now) {
        this.nonce = nonce.toString();
        this.verifier = verifier;
        expiresAt = now.plus(15, ChronoUnit.MINUTES);
        codeFailures = 0;
        sendHistory = append(sendHistory, now);
    }

    public boolean canVerify(Instant now) {
        return verifier != null && expiresAt.isAfter(now) && codeFailures < 5 && recent(failureHistory, now).size() < 10;
    }

    public void recordFailure(Instant now) {
        codeFailures++;
        failureHistory = append(failureHistory, now);
    }

    public void consume() {
        verifier = null;
        nonce = null;
        expiresAt = null;
        codeFailures = 0;
    }

    private static String append(String history, Instant now) {
        List<Instant> events = recent(history, now);
        events.add(now);
        return events.stream().map(Instant::toEpochMilli).map(String::valueOf).collect(Collectors.joining(","));
    }

    private static List<Instant> recent(String history, Instant now) {
        List<Instant> events = new ArrayList<>();
        if (history != null) {
            Instant start = now.minus(1, ChronoUnit.HOURS);
            Arrays.stream(history.split(","))
                .map(Long::parseLong)
                .map(Instant::ofEpochMilli)
                .filter(event -> event.isAfter(start))
                .forEach(events::add);
        }
        return events;
    }
}
