package com.syht.vaultapp.launcher;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ReadinessProbeTest {

    private static final String PATH = "/management/health/readiness";
    private static final String UP = "{\"status\":\"UP\"}";
    private HttpServer server;

    @AfterEach
    void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void retriesAnUnavailableServiceAndQueriesOnlyTheReadinessPath() throws Exception {
        var requests = new AtomicInteger();
        int port = serve(exchange -> {
            boolean ready = requests.incrementAndGet() > 1;
            respond(exchange, ready ? 200 : 503, ready ? UP : "{\"status\":\"DOWN\"}");
        });

        assertTrue(new ReadinessProbe(Duration.ofSeconds(4)).awaitReady(port));
        assertEquals(2, requests.get());
    }

    @Test
    void returnsFalseForARefusedConnection() throws Exception {
        int port;
        try (var socket = new ServerSocket(0, 1, java.net.InetAddress.getByName("127.0.0.1"))) {
            port = socket.getLocalPort();
        }
        assertFalse(new ReadinessProbe(Duration.ofMillis(350)).awaitReady(port));
    }

    @ParameterizedTest
    @ValueSource(
        strings = {
            UP,
            "{\"details\":[true,null,{\"value\":-1.2e+2}], \"statu\\u0073\":\"\\u0055P\"}",
            " \r\n{\"status\":\"UP\",\"details\":{\"status\":\"DOWN\"}}\n",
        }
    )
    void acceptsValidJsonWithRootUp(String body) throws Exception {
        int port = serve(exchange -> respond(exchange, 200, body));
        assertTrue(new ReadinessProbe(Duration.ofSeconds(4)).awaitReady(port));
    }

    @ParameterizedTest
    @ValueSource(
        strings = {
            "{}",
            "{\"status\":\"DOWN\"}",
            "{\"status\":\"DOWN\",\"details\":{\"status\":\"UP\"}}",
            "{\"status\":\"UP\",\"status\":\"DOWN\"}",
            "{\"status\":\"UP\",}",
            "{\"status\":\"UP\",\"bad\":01}",
            "{\"status\":\"UP\",\"bad\":\"\\q\"}",
            "{\"status\":\"UP\"} extra",
            "[{\"status\":\"UP\"}]",
            "{\"status\":{\"status\":\"UP\"}}",
        }
    )
    void rejectsMalformedOrNonReadyJson(String body) {
        assertFalse(ReadinessJson.isUp(body));
    }

    @Test
    void rejectsOversizeBodyEvenIfItsPrefixIsReady() throws Exception {
        int port = serve(exchange -> respond(exchange, 200, UP + " ".repeat(20_000)));
        assertFalse(new ReadinessProbe(Duration.ofMillis(600)).awaitReady(port));
    }

    @Test
    void requiresAnExact200() throws Exception {
        int port = serve(exchange -> respond(exchange, 201, UP));
        assertFalse(new ReadinessProbe(Duration.ofMillis(600)).awaitReady(port));
    }

    @Test
    void doesNotFollowRedirects() throws Exception {
        var redirected = new AtomicInteger();
        int port = serve(exchange -> {
            exchange.getResponseHeaders().set("Location", "/elsewhere");
            respond(exchange, 302, "");
        });
        server.createContext("/elsewhere", exchange -> {
            redirected.incrementAndGet();
            respond(exchange, 200, UP);
        });
        assertFalse(new ReadinessProbe(Duration.ofMillis(600)).awaitReady(port));
        assertEquals(0, redirected.get());
    }

    @Test
    void boundsTheGlobalWaitEvenWhenABodyStallsAfterHeaders() throws Exception {
        var sentHeaders = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        int port = serve(exchange -> stall(exchange, sentHeaders, release));
        try {
            assertTimeoutPreemptively(Duration.ofSeconds(4), () -> assertFalse(new ReadinessProbe(Duration.ofSeconds(2)).awaitReady(port)));
            assertEquals(0, sentHeaders.getCount());
        } finally {
            release.countDown();
        }
    }

    @Test
    void propagatesInterruptionWhileWaitingForTheBody() throws Exception {
        var sentHeaders = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        int port = serve(exchange -> stall(exchange, sentHeaders, release));
        var outcome = new AtomicReference<Throwable>();
        var waiter = Thread.ofVirtual()
            .start(() -> {
                try {
                    new ReadinessProbe().awaitReady(port);
                } catch (Throwable ex) {
                    outcome.set(ex);
                }
            });
        try {
            assertTrue(sentHeaders.await(5, TimeUnit.SECONDS));
            waiter.interrupt();
            assertTrue(waiter.join(Duration.ofSeconds(3)));
            assertInstanceOf(InterruptedException.class, outcome.get());
        } finally {
            waiter.interrupt();
            release.countDown();
        }
    }

    private int serve(HttpHandler handler) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(PATH, handler);
        server.start();
        return server.getAddress().getPort();
    }

    private static void respond(HttpExchange exchange, int code, String body) throws IOException {
        try (exchange) {
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(code, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }

    private static void stall(HttpExchange exchange, CountDownLatch sentHeaders, CountDownLatch release) throws IOException {
        try (exchange) {
            exchange.sendResponseHeaders(200, 1);
            sentHeaders.countDown();
            release.await();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }
}
