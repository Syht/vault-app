package com.syht.vaultapp.service.external;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.config.ApplicationProperties;
import com.syht.vaultapp.service.LibraryService;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;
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
    @ValueSource(ints = { 500, 502, 503 })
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

    @Test
    void logsOnlySafeMetadataForInvalidProviderResponses() {
        var properties = new ApplicationProperties();
        properties.getExternalMedia().getProviders().put("fixture", true);
        var provider = mock(ExternalMediaProvider.class);
        when(provider.id()).thenReturn("fixture");
        when(provider.mediaTypes()).thenReturn(Set.of(MediaType.BOOK));
        when(provider.isConfigured()).thenReturn(true);
        var service = new ExternalMediaService(List.of(provider), properties, mock(LibraryService.class), new ObjectMapper());
        var logger = (Logger) LoggerFactory.getLogger(ExternalMediaService.class);
        var appender = new ListAppender<ILoggingEvent>();
        var previousLevel = logger.getLevel();
        appender.start();
        logger.setLevel(Level.WARN);
        logger.addAppender(appender);
        try {
            when(provider.search(any(), eq(MediaType.BOOK), eq("private-search"))).thenThrow(
                HttpClientErrorException.create(
                    "private-uri-and-configured-contact",
                    HttpStatus.BAD_REQUEST,
                    "Bad Request",
                    null,
                    "private-response-body".getBytes(StandardCharsets.UTF_8),
                    StandardCharsets.UTF_8
                )
            );
            when(provider.preview(any(), eq(MediaType.BOOK), eq("work"), eq("private-id"), isNull())).thenThrow(
                new ExternalMediaException(
                    ExternalMediaException.Reason.INVALID_RESPONSE,
                    ExternalMediaException.Diagnostic.WIKIDATA_ENTITY_RECORD
                )
            );

            assertThatThrownBy(() -> service.search(MediaType.BOOK, "private-search")).isInstanceOf(ExternalMediaException.class);
            assertThatThrownBy(() -> service.preview(MediaType.BOOK, "fixture", "work", "private-id", null)).isInstanceOf(
                ExternalMediaException.class
            );
            assertThat(appender.list)
                .extracting(ILoggingEvent::getFormattedMessage)
                .containsExactly(
                    "External media provider failure provider=fixture operation=SEARCH category=INVALID_RESPONSE phase=HTTP_STATUS httpStatus=400",
                    "External media provider failure provider=fixture operation=PREVIEW category=INVALID_RESPONSE phase=WIKIDATA_ENTITY_RECORD httpStatus=null"
                );
            assertThat(appender.list).allSatisfy(event -> assertThat(event.getThrowableProxy()).isNull());
        } finally {
            logger.detachAppender(appender);
            logger.setLevel(previousLevel);
            appender.stop();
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
