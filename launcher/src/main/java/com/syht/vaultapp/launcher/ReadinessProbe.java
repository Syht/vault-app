package com.syht.vaultapp.launcher;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

final class ReadinessProbe {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(1);
    private static final Duration ATTEMPT_TIMEOUT = Duration.ofSeconds(2);
    private static final Duration RETRY_DELAY = Duration.ofMillis(250);
    private static final Duration DEFAULT_BUDGET = Duration.ofSeconds(10);
    private static final int MAX_RESPONSE_BYTES = 16 * 1024;

    private final Duration budget;

    ReadinessProbe() {
        this(DEFAULT_BUDGET);
    }

    ReadinessProbe(Duration budget) {
        if (budget.isZero() || budget.isNegative()) {
            throw new IllegalArgumentException("The readiness budget must be positive.");
        }
        this.budget = budget;
    }

    boolean awaitReady(int port) throws InterruptedException {
        if (port < 1 || port > 65535) {
            throw new IllegalArgumentException("The readiness port is out of range.");
        }
        URI endpoint = URI.create("http://127.0.0.1:" + port + "/management/health/readiness");
        long deadline = System.nanoTime() + budget.toNanos();
        HttpClient client = HttpClient.newBuilder()
            .connectTimeout(CONNECT_TIMEOUT)
            .proxy(HttpClient.Builder.NO_PROXY)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
        try {
            long remaining;
            while ((remaining = deadline - System.nanoTime()) > 0) {
                if (attempt(client, endpoint, Math.min(remaining, ATTEMPT_TIMEOUT.toNanos()))) {
                    return deadline - System.nanoTime() > 0;
                }
                remaining = deadline - System.nanoTime();
                if (remaining > 0) {
                    TimeUnit.NANOSECONDS.sleep(Math.min(remaining, RETRY_DELAY.toNanos()));
                }
            }
            return false;
        } finally {
            client.shutdownNow();
        }
    }

    private boolean attempt(HttpClient client, URI endpoint, long timeoutNanos) throws InterruptedException {
        var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofNanos(timeoutNanos)).GET().build();
        var pending = client.sendAsync(request, ignored -> new LimitedBody());
        try {
            // The future completes after the body, even if a server sends headers immediately.
            var response = pending.get(timeoutNanos, TimeUnit.NANOSECONDS);
            return response.statusCode() == 200 && ReadinessJson.isUp(decode(response.body()));
        } catch (ExecutionException | TimeoutException | CharacterCodingException ex) {
            return false;
        } finally {
            pending.cancel(true);
        }
    }

    private static String decode(byte[] body) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(body)).toString();
    }

    private static final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {

        private final HttpResponse.BodySubscriber<byte[]> delegate = HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private int remaining = MAX_RESPONSE_BYTES;
        private boolean exceeded;

        @Override
        public CompletionStage<byte[]> getBody() {
            return delegate.getBody();
        }

        @Override
        public void onSubscribe(Flow.Subscription subscription) {
            this.subscription = subscription;
            delegate.onSubscribe(subscription);
        }

        @Override
        public void onNext(List<ByteBuffer> buffers) {
            for (var buffer : buffers) {
                if (buffer.remaining() > remaining) {
                    exceeded = true;
                    subscription.cancel();
                    delegate.onError(new IOException("Readiness response exceeds the size limit."));
                    return;
                }
                remaining -= buffer.remaining();
            }
            delegate.onNext(buffers);
        }

        @Override
        public void onError(Throwable error) {
            if (!exceeded) {
                delegate.onError(error);
            }
        }

        @Override
        public void onComplete() {
            if (!exceeded) {
                delegate.onComplete();
            }
        }
    }
}
