package com.syht.vaultapp.service.external;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.config.ApplicationProperties;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.RequestMatcher;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

class OpenLibraryProviderTest {

    private static final String WORK =
        """
        {"docs":[{"key":"/works/OL1W","title":"Original Title","author_name":["First Author","Second Author"],"first_publish_year":1965}]}
        """;
    private static final String EDITION_URL = "https://openlibrary.org/books/OL2M.json";
    private static final org.springframework.http.MediaType JSON = org.springframework.http.MediaType.APPLICATION_JSON;
    private final RestClient.Builder clientBuilder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(clientBuilder).build();
    private final RestClient client = clientBuilder.build();
    private OpenLibraryProvider provider;

    @BeforeEach
    void setUp() {
        var properties = new ApplicationProperties();
        properties.getExternalMedia().setOpenLibraryContactEmail("vault@example.test");
        provider = new OpenLibraryProvider(properties);
    }

    @Test
    void searchesWorksAndReturnsSeparateFrenchEditionHintWithCachedResults() {
        server
            .expect(decodedQueryParam("title", "Le titre français"))
            .andExpect(queryParam("lang", "fr"))
            .andExpect(header(HttpHeaders.USER_AGENT, "Vault/1.0 (vault@example.test)"))
            .andRespond(
                withSuccess(
                    """
                    {"docs":[{"key":"OL1W","title":"Original Title","author_name":["First Author"],"first_publish_year":1965,
                    "editions":{"docs":[{"key":"/books/OL2M","title":"Le titre français","language":["fre"]}]},
                    "cover_i":123}]}
                    """,
                    JSON
                )
            );
        var candidate = provider.search(client, MediaType.BOOK, "Le titre français").getFirst();
        assertThat(candidate.key()).isEqualTo(new ExternalMediaProvider.Key("work", "OL1W", ExternalMediaGranularity.WORK));
        assertThat(candidate.title()).isEqualTo("Original Title");
        assertThat(candidate.authors()).containsExactly("First Author");
        assertThat(candidate.suggestedEdition()).isEqualTo(new ExternalMediaProvider.EditionHint("OL2M", "Le titre français", "fre"));
        assertThat(provider.search(client, MediaType.BOOK, "Le titre français")).containsExactly(candidate);
        server.verify();
    }

    @Test
    void workWithoutEditionLeavesEditionFieldsAndFullDateUnspecified() {
        expectWork();
        var preview = provider.preview(client, MediaType.BOOK, "work", "OL1W");
        var book = (BookDTO) preview.media();
        assertThat(book.getAuthor()).isEqualTo("First Author, Second Author");
        assertThat(preview.releaseYear()).isEqualTo(1965);
        assertThat(book.getReleaseDate()).isNull();
        assertThat(book.getReleaseState()).isNull();
        assertThat(book.getEdition()).isNull();
        assertThat(book.getPageCount()).isNull();
        assertThat(preview.edition()).isNull();
        assertThat(preview.facts().license()).isEqualTo(OpenLibraryProvider.FACTUAL_POLICY);
        server.verify();
    }

    @Test
    void selectsEditionOnlyAfterVerifyingMembershipAndKeepsSeparateSource() {
        expectWork();
        server
            .expect(requestTo(EDITION_URL))
            .andRespond(
                withSuccess(
                    """
                    {"key":"/books/OL2M","works":[{"key":"/works/OL1W"}],"title":"Le titre français","edition_name":"Illustrated",
                     "number_of_pages":421,"publish_date":"October 2020","description":"An unlicensed summary","covers":[123]}
                    """,
                    JSON
                )
            );
        var preview = provider.preview(client, MediaType.BOOK, "work", "OL1W", "OL2M");
        var book = (BookDTO) preview.media();
        assertThat(book.getTitle()).isEqualTo("Original Title");
        assertThat(book.getEdition()).isEqualTo("Illustrated");
        assertThat(book.getPageCount()).isEqualTo(421);
        assertThat(book.getReleaseDate()).isNull();
        assertThat(book.getDescription()).isNull();
        assertThat(preview.edition().key()).isEqualTo(new ExternalMediaProvider.Key("edition", "OL2M", ExternalMediaGranularity.EDITION));
        assertThat(preview.edition().rights().sourceUrl().toString()).endsWith("/books/OL2M");
        assertThat(preview.facts().sourceUrl().toString()).endsWith("/works/OL1W");
        server.verify();
    }

    @Test
    void rejectsEditionBelongingToDifferentWork() {
        expectWork();
        server
            .expect(requestTo(EDITION_URL))
            .andRespond(withSuccess("{\"key\":\"/books/OL2M\",\"works\":[{\"key\":\"/works/OL3W\"}]}", JSON));
        assertThatThrownBy(() -> provider.preview(client, MediaType.BOOK, "work", "OL1W", "OL2M")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(ExternalMediaException.Reason.INVALID_INPUT)
        );
        server.verify();
    }

    @ParameterizedTest
    @EnumSource(value = HttpStatus.class, names = { "TOO_MANY_REQUESTS", "SERVICE_UNAVAILABLE" })
    void observesUpstreamRetryAfterWithoutAnotherHttpRequest(HttpStatus status) {
        server.expect(queryParam("title", "First")).andRespond(withStatus(status).header(HttpHeaders.RETRY_AFTER, "30"));
        assertThatThrownBy(() -> provider.search(client, MediaType.BOOK, "First")).isInstanceOfSatisfying(
            RestClientResponseException.class,
            error -> assertThat(error.getStatusCode()).isEqualTo(status)
        );
        var reason = status == HttpStatus.TOO_MANY_REQUESTS
            ? ExternalMediaException.Reason.RATE_LIMITED
            : ExternalMediaException.Reason.UNAVAILABLE;
        assertThatThrownBy(() -> provider.search(client, MediaType.BOOK, "Second")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(reason)
        );
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = { "172800", "Sat, 03 Jan 2026 00:00:00 GMT" })
    void acceptsRetryAfterLongerThanOneDay(String retryAfter) {
        assertThat(OpenLibraryProvider.retryDelay(retryAfter, Instant.parse("2026-01-01T00:00:00Z"))).isEqualTo(
            Duration.ofDays(2).toNanos()
        );
    }

    @Test
    void rejectsMalformedSearchEnvelope() {
        server.expect(decodedQueryParam("title", "A Book")).andRespond(withSuccess("{\"docs\":{}}", JSON));
        assertThatThrownBy(() -> provider.search(client, MediaType.BOOK, "A Book")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(ExternalMediaException.Reason.INVALID_RESPONSE)
        );
        server.verify();
    }

    private void expectWork() {
        server.expect(decodedQueryParam("q", "key:\"/works/OL1W\"")).andRespond(withSuccess(WORK, JSON));
    }

    private static RequestMatcher decodedQueryParam(String name, String expected) {
        return request -> {
            var value = UriComponentsBuilder.fromUri(request.getURI()).build().getQueryParams().getFirst(name);
            assertThat(value).isNotNull();
            assertThat(URLDecoder.decode(value, StandardCharsets.UTF_8)).isEqualTo(expected);
        };
    }
}
