package com.syht.vaultapp.service.external;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.config.ApplicationProperties;
import com.syht.vaultapp.service.LibraryService;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.client.RestClient;

class ExternalMediaServiceTest {

    @ParameterizedTest
    @ValueSource(booleans = { false, true })
    void mapsTimeoutWhileAwaitingHeadersOrBody(boolean sendHeaders) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var releaseResponse = new CountDownLatch(1);
        server.createContext("/", exchange -> {
            try (exchange) {
                if (sendHeaders) {
                    exchange.getResponseHeaders().set("Content-Type", "application/json");
                    exchange.sendResponseHeaders(200, 0);
                    exchange.getResponseBody().write('[');
                    exchange.getResponseBody().flush();
                }
                try {
                    releaseResponse.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                }
            }
        });
        server.start();
        try {
            var properties = new ApplicationProperties();
            properties.getExternalMedia().getProviders().put("fixture", true);
            properties.getExternalMedia().setResponseTimeout(Duration.ofMillis(250));
            var provider = new StallingProvider("http://127.0.0.1:" + server.getAddress().getPort());
            var service = new ExternalMediaService(List.of(provider), properties, mock(LibraryService.class), new ObjectMapper());
            assertThatThrownBy(() -> service.search(MediaType.BOOK, "test")).isInstanceOfSatisfying(ExternalMediaException.class, error ->
                assertThat(error.getReason()).isEqualTo(ExternalMediaException.Reason.TIMEOUT)
            );
        } finally {
            releaseResponse.countDown();
            server.stop(0);
        }
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = { 500, 502 })
    void mapsUpstreamServerErrorsToUnavailable(int status) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            try (exchange) {
                exchange.sendResponseHeaders(status, -1);
            }
        });
        server.start();
        try {
            var properties = new ApplicationProperties();
            properties.getExternalMedia().getProviders().put("fixture", true);
            var provider = new StallingProvider("http://127.0.0.1:" + server.getAddress().getPort());
            var service = new ExternalMediaService(List.of(provider), properties, mock(LibraryService.class), new ObjectMapper());
            assertThatThrownBy(() -> service.search(MediaType.BOOK, "test")).isInstanceOfSatisfying(ExternalMediaException.class, error ->
                assertThat(error.getReason()).isEqualTo(ExternalMediaException.Reason.UNAVAILABLE)
            );
        } finally {
            server.stop(0);
        }
    }

    private record StallingProvider(String endpoint) implements ExternalMediaProvider {
        @Override
        public String id() {
            return "fixture";
        }

        @Override
        public Set<MediaType> mediaTypes() {
            return Set.of(MediaType.BOOK);
        }

        @Override
        public List<Candidate> search(RestClient client, MediaType mediaType, String query) {
            client.get().uri(endpoint).retrieve().body(Object.class);
            return List.of();
        }

        @Override
        public Details preview(RestClient client, MediaType mediaType, String namespace, String externalId) {
            throw new UnsupportedOperationException();
        }
    }
}
