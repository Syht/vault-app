package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.ResponseCreator;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

class TvmazeProviderTest {

    private static final String SEARCH = "https://api.tvmaze.com/search/shows?q=Dark";
    private static final String PREVIEW = "https://api.tvmaze.com/shows/42?embed=episodes";
    private TvmazeProvider provider;
    private MockRestServiceServer server;
    private RestClient client;

    @BeforeEach
    void setUp() {
        var builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = builder.build();
        provider = new TvmazeProvider();
    }

    @Test
    void searchKeepsProviderRankingAndOpaqueWorkIdentities() {
        server
            .expect(requestTo("https://api.tvmaze.com/search/shows?q=Dark%20%26%20Light"))
            .andExpect(header(HttpHeaders.USER_AGENT, "Vault/1.0 (https://github.com/Syht/vault-app)"))
            .andRespond(
                json(
                    """
                    [
                      {"show":{"id":42,"name":"Dark","premiered":"2017-12-01"}},
                      {"show":{"id":17,"name":"Dark Matter","premiered":null}}
                    ]
                    """
                )
            );

        assertThat(provider.mediaTypes()).containsExactly(MediaType.SERIES);
        assertThat(provider.search(client, MediaType.SERIES, "Dark & Light")).containsExactly(
            new ExternalMediaProvider.Candidate(new ExternalMediaProvider.Key("show", "42", ExternalMediaGranularity.WORK), "Dark", 2017),
            new ExternalMediaProvider.Candidate(
                new ExternalMediaProvider.Key("show", "17", ExternalMediaGranularity.WORK),
                "Dark Matter",
                null
            )
        );
        server.verify();
    }

    @Test
    void previewCountsOnlyAiredRegularEpisodesAndRecordsAttribution() {
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {
                      "id":42,"name":"Dark","premiered":"2017-12-01","ended":"2020-06-27","status":"Ended",
                      "url":"https://www.tvmaze.com/shows/42/dark","genres":["Drama","Science-Fiction","History","Unknown"],
                      "network":null,"webChannel":{"name":"Netflix"},"averageRuntime":52,
                      "summary":"unverified prose","image":{"original":"https://example.test/cover.jpg"},
                      "_embedded":{"episodes":[
                        {"season":1,"number":1,"type":"regular","airdate":"2017-12-01","airstamp":"2017-12-01T12:00:00+00:00"},
                        {"season":2,"number":1,"type":"regular","airdate":"2020-06-27"},
                        {"season":9,"number":null,"type":"significant_special","airdate":"2021-01-01"},
                        {"season":10,"number":1,"type":"insignificant_special","airdate":"2021-02-01"},
                        {"season":11,"number":1,"type":"regular","airdate":"2100-01-01","airstamp":"2100-01-01T12:00:00+00:00"}
                      ]}
                    }
                    """
                )
            );

        var preview = provider.preview(client, MediaType.SERIES, "show", "42");
        var media = (SeriesDTO) preview.media();
        assertThat(preview.key()).isEqualTo(new ExternalMediaProvider.Key("show", "42", ExternalMediaGranularity.WORK));
        assertThat(preview.releaseYear()).isEqualTo(2017);
        assertThat(preview.sourceUrl()).hasToString("https://www.tvmaze.com/shows/42/dark");
        assertThat(preview.facts()).isEqualTo(new ExternalMediaProvider.Rights("CC-BY-SA-4.0", "TVmaze", preview.sourceUrl()));
        assertThat(preview.description()).isNull();
        assertThat(media.getReleaseState()).isEqualTo(ReleaseState.COMPLETE);
        assertThat(media.getReleaseDate()).isEqualTo(LocalDate.of(2017, 12, 1));
        assertThat(media.getEndDate()).isEqualTo(LocalDate.of(2020, 6, 27));
        assertThat(media.getGenres()).containsExactlyInAnyOrder(MediaGenre.DRAMA, MediaGenre.SCI_FI, MediaGenre.HISTORICAL);
        assertThat(media.getNetwork()).isEqualTo("Netflix");
        assertThat(media.getSeasonsCount()).isEqualTo(2);
        assertThat(media.getEpisodesCount()).isEqualTo(2);
        assertThat(media.getShowrunner()).isNull();
        assertThat(media.getEpisodeFormat()).isNull();
        assertThat(media.getDescription()).isNull();
        assertThat(media.getHasCover()).isNull();
        server.verify();
    }

    @Test
    void excludesExplicitAnimeButKeepsOtherAnimation() {
        server
            .expect(requestTo(SEARCH))
            .andRespond(
                json(
                    """
                    [{"show":{"id":1,"name":"Anime show","genres":["Anime"]}},
                     {"show":{"id":2,"name":"Animated show","genres":["Animation"]}}]
                    """
                )
            );
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {"id":42,"name":"Anime show","genres":["Anime"]}
                    """
                )
            );
        assertThat(provider.search(client, MediaType.SERIES, "Dark"))
            .extracting(ExternalMediaProvider.Candidate::title)
            .containsExactly("Animated show");
        assertThatThrownBy(() -> provider.preview(client, MediaType.SERIES, "show", "42")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(NOT_FOUND)
        );
    }

    @Test
    void previewOmitsCountsWhenEpisodeNumbersHaveGaps() {
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {"id":42,"name":"Show","status":"Ended","_embedded":{"episodes":[
                      {"season":1,"number":1,"type":"regular","airdate":"2020-01-01"},
                      {"season":1,"number":3,"type":"regular","airdate":"2020-01-03"}]}}
                    """
                )
            );
        var media = (SeriesDTO) provider.preview(client, MediaType.SERIES, "show", "42").media();
        assertThat(media.getSeasonsCount()).isNull();
        assertThat(media.getEpisodesCount()).isNull();
    }

    @Test
    void previewOmitsEndDateBeforePremiere() {
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {"id":42,"name":"Show","status":"Ended","premiered":"2021-01-01","ended":"2020-01-01",
                     "_embedded":{"episodes":[{"season":1,"number":1,"type":"regular","airdate":"2020-01-01"}]}}
                    """
                )
            );
        var media = (SeriesDTO) provider.preview(client, MediaType.SERIES, "show", "42").media();
        assertThat(media.getEndDate()).isNull();
    }

    @Test
    void previewOmitsAmbiguousDatesAndCounts() {
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {
                      "id":42,"name":"Dark","premiered":"2017","ended":"2020-06-27","status":"To Be Determined",
                      "network":{"name":"Example Network"},"webChannel":{"name":"Other Channel"},
                      "_embedded":{"episodes":[{"season":1,"number":1,"type":"regular"}]}
                    }
                    """
                )
            );
        var preview = provider.preview(client, MediaType.SERIES, "show", "42");
        var media = (SeriesDTO) preview.media();
        assertThat(preview.releaseYear()).isNull();
        assertThat(media.getReleaseState()).isNull();
        assertThat(media.getReleaseDate()).isNull();
        assertThat(media.getEndDate()).isNull();
        assertThat(media.getSeasonsCount()).isNull();
        assertThat(media.getEpisodesCount()).isNull();
        assertThat(media.getNetwork()).isEqualTo("Example Network");
        server.verify();
    }

    @Test
    void previewOmitsShowEndDateConflictingWithLastRegularEpisode() {
        server
            .expect(requestTo(PREVIEW))
            .andRespond(
                json(
                    """
                    {
                      "id":42,"name":"Breaking Bad","premiered":"2008-01-20","ended":"2019-10-11","status":"Ended",
                      "_embedded":{"episodes":[{"season":5,"number":16,"type":"regular","airdate":"2013-09-29"}]}
                    }
                    """
                )
            );
        var media = (SeriesDTO) provider.preview(client, MediaType.SERIES, "show", "42").media();
        assertThat(media.getReleaseState()).isEqualTo(ReleaseState.COMPLETE);
        assertThat(media.getEndDate()).isNull();
        server.verify();
    }

    @Test
    void rejectsInvalidSearchPayload() {
        server.expect(requestTo(SEARCH)).andRespond(json("{\"unexpected\":[]}"));
        assertThatThrownBy(() -> provider.search(client, MediaType.SERIES, "Dark")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(INVALID_RESPONSE)
        );
        server.verify();
    }

    @Test
    void rejectsInvalidIdentityBeforeRequestingProvider() {
        assertThatThrownBy(() -> provider.preview(client, MediaType.SERIES, "show", "../42")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(INVALID_INPUT)
        );
        server.verify();
    }

    @Test
    void rejectsProviderIdentityMismatch() {
        server.expect(requestTo(PREVIEW)).andRespond(json("{\"id\":99,\"name\":\"Another show\"}"));
        assertThatThrownBy(() -> provider.preview(client, MediaType.SERIES, "show", "42")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(INVALID_RESPONSE)
        );
        server.verify();
    }

    @Test
    void refusesRequestsAboveTheLocalQuotaAcrossOperations() {
        server.expect(ExpectedCount.times(20), requestTo(SEARCH)).andRespond(json("[]"));
        for (int request = 0; request < 20; request++) {
            assertThat(provider.search(client, MediaType.SERIES, "Dark")).isEmpty();
        }
        assertThatThrownBy(() -> provider.preview(client, MediaType.SERIES, "show", "42")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(RATE_LIMITED)
        );
        server.verify();
    }

    @ParameterizedTest
    @EnumSource(value = HttpStatus.class, names = { "TOO_MANY_REQUESTS", "SERVICE_UNAVAILABLE" })
    void honorsUpstreamRetryAfterWithoutAnotherHttpRequest(HttpStatus status) {
        server.expect(requestTo(SEARCH)).andRespond(withStatus(status).header(HttpHeaders.RETRY_AFTER, "60"));
        assertThatThrownBy(() -> provider.search(client, MediaType.SERIES, "Dark")).isInstanceOfSatisfying(
            RestClientResponseException.class,
            failure -> assertThat(failure.getStatusCode()).isEqualTo(status)
        );
        var reason = status == HttpStatus.TOO_MANY_REQUESTS ? RATE_LIMITED : UNAVAILABLE;
        assertThatThrownBy(() -> provider.preview(client, MediaType.SERIES, "show", "42")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            failure -> assertThat(failure.getReason()).isEqualTo(reason)
        );
        server.verify();
    }

    private static ResponseCreator json(String body) {
        return withSuccess(body, org.springframework.http.MediaType.APPLICATION_JSON);
    }
}
