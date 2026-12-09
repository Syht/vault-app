package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.syht.vaultapp.api.model.Demographic;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.ResponseActions;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

class WikidataProviderTest {

    private final WikidataProvider provider = new WikidataProvider(Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC));
    private MockRestServiceServer server;
    private RestClient client;

    @BeforeEach
    void setUp() {
        var builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = builder.build();
    }

    @Test
    void searchQualifiesBatchesAndCanonizesRedirectsWithOneAdditionalPage() {
        search("fr", "0").andRespond(
            json(
                """
                {"search":[{"id":"Q101"},{"id":"Q102"},{"id":"Q103"}],"search-continue":3}
                """
            )
        );
        entities("Q101%7CQ102%7CQ103").andRespond(
            json(
                """
                {"redirects":[{"from":"Q101","to":"Q104"}],"entities":{
                  "Q104":%s,
                  "Q102":%s,
                  "Q103":%s}}
                """.formatted(
                        entity("Q104", "Manga", property("P31", claim("normal", item("Q80")))),
                        entity("Q102", "Film adaptation", property("P31", claim("normal", item("Q11424")))),
                        entity(
                            "Q103",
                            "Franchise",
                            property("P31", claim("normal", item("Q196600")) + "," + claim("normal", item("Q8274")))
                        )
                    )
            )
        );
        entities("Q80").andRespond(
            json(
                """
                {"entities":{"Q80":%s}}
                """.formatted(entity("Q80", "Subclass", property("P279", claim("normal", item("Q21198342")))))
            )
        );
        search("fr", "3").andRespond(
            json(
                """
                {"search":[{"id":"Q104"},{"id":"Q105"}],"search-continue":10}
                """
            )
        );
        entities("Q104%7CQ105").andRespond(
            json(
                """
                {"entities":{"Q104":%s,"Q105":%s}}
                """.formatted(
                        entity("Q104", "Manga", property("P31", claim("normal", item("Q80")))),
                        entity("Q105", "Another manga", property("P31", claim("normal", item("Q8274"))))
                    )
            )
        );

        assertThat(provider.search(client, MediaType.MANGA, "Manga"))
            .extracting(candidate -> candidate.key().externalId())
            .containsExactly("Q104", "Q105");
        server.verify();
    }

    @Test
    void cyclicClassesTerminateAndDoNotTurnIntoMatches() {
        search("fr", "0").andRespond(
            json(
                """
                {"search":[{"id":"Q101"}]}
                """
            )
        );
        entities("Q101").andRespond(
            json(
                """
                {"entities":{"Q101":%s}}
                """.formatted(entity("Q101", "Unknown type", property("P31", claim("normal", item("Q80")))))
            )
        );
        entities("Q80").andRespond(
            json(
                """
                {"entities":{"Q80":%s}}
                """.formatted(entity("Q80", "Cyclic class", property("P279", claim("normal", item("Q80")))))
            )
        );
        search("en", "0").andRespond(json("{\"search\":[]}"));

        assertThat(provider.search(client, MediaType.FILM, "Manga")).isEmpty();
        server.verify();
    }

    @Test
    void filmPreviewMapsSupportedFactsAndOnlyExactUnscopedQuantities() {
        var claims = String.join(
            ",",
            property("P31", claim("normal", item("Q11424"))),
            property("P57", claim("normal", item("Q321"))),
            property("P136", claim("normal", item("Q471839"))),
            property("P577", claim("preferred", date("+2014-10-26", 11)) + "," + claim("normal", date("+2014-11-06", 11))),
            property("P2047", claim("preferred", quantity("+10140", "Q11574")) + "," + claim("normal", quantity("+180", "Q7727"))),
            property("P18", claim("normal", "\"Unlicensed.jpg\"")),
            property("P2130", claim("normal", quantity("+165000000", "Q4917")))
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Declared title", claims) + "}}"));
        entities("Q321").andRespond(json("{\"entities\":{\"Q321\":" + entity("Q321", "Director", "") + "}}"));

        var preview = provider.preview(client, MediaType.FILM, "item", "Q101");
        var film = (FilmDTO) preview.media();
        assertThat(film.getTitle()).isEqualTo("Declared title");
        assertThat(film.getDuration()).isEqualTo(169);
        assertThat(film.getDirector()).isEqualTo("Director");
        assertThat(film.getGenres()).containsExactly(MediaGenre.SCI_FI);
        assertThat(film.getReleaseDate()).isEqualTo(LocalDate.of(2014, 10, 26));
        assertThat(film.getReleaseState()).isNull();
        assertThat(film.getDescription()).isNull();
        assertThat(film.getBudget()).isNull();
        assertThat(preview.facts().license()).isEqualTo("CC0-1.0");
        assertThat(preview.sourceUrl()).hasToString("https://www.wikidata.org/wiki/Q101");
        server.verify();
    }

    @Test
    void mangaPreviewRetainsPartialYearAndOnlyUnambiguousCounters() {
        var claims = String.join(
            ",",
            property("P31", claim("normal", item("Q21198342"))),
            property("P50", claim("normal", item("Q321"))),
            property("P2360", claim("normal", item("Q237338"))),
            property("P580", claim("normal", date("+1998-00-00", 9))),
            property(
                "P2635",
                partCount("300", "Q1980247") + "," + partCount("299", "Q1980247") + "," + claim("normal", quantity("+37", "Q1238720"))
            )
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Manga", claims) + "}}"));
        entities("Q321").andRespond(json("{\"entities\":{\"Q321\":" + entity("Q321", "Author", "") + "}}"));

        var preview = provider.preview(client, MediaType.MANGA, "item", "Q101");
        var manga = (MangaDTO) preview.media();
        assertThat(manga.getMangaka()).isEqualTo("Author");
        assertThat(manga.getIllustrator()).isNull();
        assertThat(manga.getDemographic()).isEqualTo(Demographic.SEINEN);
        assertThat(manga.getChaptersCount()).isNull();
        assertThat(manga.getVolumeCount()).isEqualTo(37);
        assertThat(manga.getReleaseDate()).isNull();
        assertThat(preview.releaseYear()).isEqualTo(1998);
        server.verify();
    }

    @Test
    void conflictingAndVersionSpecificFilmValuesAreOmitted() {
        var claims = String.join(
            ",",
            property("P31", claim("normal", item("Q11424"))),
            property("P577", claim("normal", date("+2014-10-26", 11)) + "," + claim("normal", date("+2014-11-06", 11))),
            property(
                "P2047",
                """
                {"rank":"preferred","qualifiers":{"P518":[{}]},"mainsnak":{"snaktype":"value","datavalue":{"value":%s}}},
                %s
                """.formatted(quantity("+127", "Q7727"), claim("normal", quantity("+7261", "Q11574")))
            )
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Film", claims) + "}}"));

        var preview = provider.preview(client, MediaType.FILM, "item", "Q101");
        var film = (FilmDTO) preview.media();
        assertThat(film.getReleaseDate()).isNull();
        assertThat(film.getDuration()).isNull();
        server.verify();
    }

    @Test
    void rejectsAnotherMediaTypeAndInvalidIdsOnDirectPreview() {
        entities("Q101").andRespond(
            json("{\"entities\":{\"Q101\":" + entity("Q101", "Film", property("P31", claim("normal", item("Q11424")))) + "}}")
        );

        assertThatThrownBy(() -> provider.preview(client, MediaType.MANGA, "item", "../../Q101")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(INVALID_INPUT)
        );
        assertThatThrownBy(() -> provider.preview(client, MediaType.MANGA, "item", "Q101")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(NOT_FOUND)
        );
        server.verify();
    }

    @Test
    void upstreamThrottleInterruptsSearchAndAppliesToBothMediaTypes() {
        search("fr", "0").andRespond(
            json(
                """
                {"search":[{"id":"Q101"}]}
                """
            )
        );
        entities("Q101").andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).header(HttpHeaders.RETRY_AFTER, "120"));

        assertThatThrownBy(() -> provider.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            RestClientResponseException.class,
            error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS)
        );
        assertThatThrownBy(() -> provider.preview(client, MediaType.MANGA, "item", "Q101")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(RATE_LIMITED)
        );
        server.verify();
    }

    @Test
    void wikidataProtocolErrorsDoNotProduceAnEmptySearch() {
        var clock = mock(Clock.class);
        Instant start = Instant.parse("2026-01-01T00:00:00Z");
        when(clock.instant()).thenReturn(start);
        var throttled = new WikidataProvider(clock);
        search("fr", "0").andRespond(
            withSuccess("{\"error\":{\"code\":\"maxlag\"}}", org.springframework.http.MediaType.APPLICATION_JSON).header(
                HttpHeaders.RETRY_AFTER,
                "120"
            )
        );
        assertThatThrownBy(() -> throttled.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(UNAVAILABLE)
        );
        when(clock.instant()).thenReturn(start.plusSeconds(61));
        assertThatThrownBy(() -> throttled.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(RATE_LIMITED)
        );
        server.verify();
    }

    @Test
    void malformedSearchShapeIsAnError() {
        search("fr", "0").andRespond(json("{\"search\":{}}"));
        assertThatThrownBy(() -> provider.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(INVALID_RESPONSE)
        );
        server.verify();
    }

    private ResponseActions search(String language, String offset) {
        return server
            .expect(queryParam("action", "wbsearchentities"))
            .andExpect(queryParam("language", language))
            .andExpect(queryParam("continue", offset))
            .andExpect(header(HttpHeaders.USER_AGENT, "Vault/1.0 (https://github.com/Syht/vault-app)"));
    }

    private ResponseActions entities(String ids) {
        return server.expect(queryParam("action", "wbgetentities")).andExpect(queryParam("ids", ids));
    }

    private static org.springframework.test.web.client.ResponseCreator json(String body) {
        return withSuccess(body, org.springframework.http.MediaType.APPLICATION_JSON);
    }

    private static String entity(String id, String label, String claims) {
        return """
        {"id":"%s","labels":{"fr":{"value":"%s"}},"claims":{%s}}
        """.formatted(id, label, claims);
    }

    private static String item(String id) {
        return "{\"id\":\"" + id + "\"}";
    }

    private static String property(String property, String claims) {
        return "\"%s\":[%s]".formatted(property, claims);
    }

    private static String claim(String rank, String value) {
        return """
        {"rank":"%s","mainsnak":{"snaktype":"value","datavalue":{"value":%s}}}
        """.formatted(rank, value);
    }

    private static String date(String date, int precision) {
        return """
        {"time":"%sT00:00:00Z","precision":%d,"calendarmodel":"http://www.wikidata.org/entity/Q1985727"}
        """.formatted(date, precision);
    }

    private static String quantity(String amount, String unit) {
        return """
        {"amount":"%s","unit":"http://www.wikidata.org/entity/%s"}
        """.formatted(amount, unit);
    }

    private static String partCount(String count, String part) {
        return """
        {"rank":"normal","qualifiers":{"P518":[{"datavalue":{"value":{"id":"%s"}}}]},
         "mainsnak":{"snaktype":"value","datavalue":{"value":{"amount":"+%s","unit":"1"}}}}
        """.formatted(part, count);
    }
}
