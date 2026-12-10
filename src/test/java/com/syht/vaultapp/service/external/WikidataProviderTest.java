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

import com.syht.vaultapp.api.model.AdaptedFrom;
import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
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
    void animeSearchKeepsWholeSeriesAndRejectsPartsFranchisesAndFilm() {
        search("fr", "0").andRespond(
            json(
                """
                {"search":[{"id":"Q101"},{"id":"Q102"},{"id":"Q103"},{"id":"Q104"},{"id":"Q105"},{"id":"Q106"}]}
                """
            )
        );
        entities("Q101%7CQ102%7CQ103%7CQ104%7CQ105%7CQ106").andRespond(
            json(
                """
                {"entities":{
                  "Q101":%s,"Q102":%s,"Q103":%s,"Q104":%s,"Q105":%s,"Q106":%s}}
                """.formatted(
                        typedEntity("Q101", "Anime", "Q80", "Q5398426"),
                        typedEntity("Q102", "Season", "Q63952888", "Q100269041"),
                        typedEntity("Q103", "Episode", "Q102364578"),
                        typedEntity("Q104", "Franchise", "Q196600", "Q63952888"),
                        typedEntity("Q105", "Anime movie", "Q20650540"),
                        typedEntity("Q106", "Manga source", "Q21198342")
                    )
            )
        );
        entities("Q80").andRespond(
            json(
                """
                {"entities":{"Q80":%s}}
                """.formatted(entity("Q80", "Anime subclass", property("P279", claim("normal", item("Q63952888")))))
            )
        );
        search("en", "0").andRespond(json("{\"search\":[]}"));
        entities("Q102").andRespond(json("{\"entities\":{\"Q102\":" + typedEntity("Q102", "Season", "Q63952888", "Q100269041") + "}}"));

        assertThat(provider.search(client, MediaType.ANIME, "Anime"))
            .extracting(candidate -> candidate.key().externalId())
            .containsExactly("Q101");
        assertThatThrownBy(() -> provider.preview(client, MediaType.ANIME, "item", "Q102")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(NOT_FOUND)
        );
        server.verify();
    }

    @Test
    void animePreviewMapsStudioAndSourceButOmitsPointInTimeEpisodesAndPartialDates() {
        var claims = String.join(
            ",",
            property("P31", claim("normal", item("Q63952888"))),
            property("P144", claim("normal", item("Q320"))),
            property("P272", claim("normal", item("Q321")) + "," + claim("normal", item("Q322"))),
            property("P580", claim("normal", date("+2002-10-00", 10))),
            property(
                "P1113",
                """
                {"rank":"normal","qualifiers":{"P585":[{}]},"mainsnak":{"snaktype":"value","datavalue":{"value":{"amount":"+38","unit":"1"}}}}
                """
            )
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Anime", claims) + "}}"));
        entities("Q320%7CQ321%7CQ322").andRespond(
            json(
                """
                {"entities":{"Q320":%s,"Q321":%s,"Q322":%s}}
                """.formatted(
                        typedEntity("Q320", "Source work", "Q21198342"),
                        typedEntity("Q321", "Producer", "Q1616075"),
                        typedEntity("Q322", "Animation studio", "Q1107679")
                    )
            )
        );

        var details = provider.preview(client, MediaType.ANIME, "item", "Q101");
        var media = (AnimeDTO) details.media();
        assertThat(media.getStudio()).isEqualTo("Animation studio");
        assertThat(media.getAdaptedFrom()).isEqualTo(AdaptedFrom.MANGA);
        assertThat(media.getEpisodesCount()).isNull();
        assertThat(media.getReleaseDate()).isNull();
        assertThat(details.releaseYear()).isEqualTo(2002);
        assertThat(details.key().externalId()).isEqualTo("Q101");
        assertThat(details.facts().license()).isEqualTo("CC0-1.0");
        server.verify();
    }

    @Test
    void animePreviewResolvesExplicitStudioRoleBeforeGenericPreferredProducer() {
        String studio =
            """
            {"rank":"normal","qualifiers":{"P3831":[{"datavalue":{"value":{"id":"Q1107679"}}}]},
             "mainsnak":{"snaktype":"value","datavalue":{"value":{"id":"Q322"}}}}
            """;
        String claims =
            property("P31", claim("normal", item("Q63952888"))) + "," + property("P272", claim("preferred", item("Q321")) + "," + studio);
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Anime", claims) + "}}"));
        entities("Q322").andRespond(json("{\"entities\":{\"Q322\":" + entity("Q322", "Animation studio", "") + "}}"));

        var details = provider.preview(client, MediaType.ANIME, "item", "Q101");

        assertThat(((AnimeDTO) details.media()).getStudio()).isEqualTo("Animation studio");
        server.verify();
    }

    @Test
    void comicsSearchKeepsSeriesAndOriginalAlbumInCycleButRejectsCompilationAndEdition() {
        String identity = String.join(
            ",",
            property("P1476", claim("normal", "{\"text\":\"Original title\"}")),
            property("P50", claim("normal", item("Q321"))),
            property("P577", claim("normal", date("+1980-00-00", 9))),
            property("P179", claim("normal", item("Q900")))
        );
        search("fr", "0").andRespond(
            json(
                """
                {"search":[{"id":"Q101"},{"id":"Q102"},{"id":"Q103"},{"id":"Q104"},{"id":"Q105"},{"id":"Q106"}]}
                """
            )
        );
        entities("Q101%7CQ102%7CQ103%7CQ104%7CQ105%7CQ106").andRespond(
            json(
                """
                {"entities":{"Q101":%s,"Q102":%s,"Q103":%s,"Q104":%s,"Q105":%s,"Q106":%s}}
                """.formatted(
                        typedEntity("Q101", "Comic series", "Q14406742"),
                        entity("Q102", "Original album", property("P31", claim("normal", item("Q2831984"))) + "," + identity),
                        entity(
                            "Q103",
                            "Edition",
                            property("P31", claim("normal", item("Q2831984"))) +
                            "," +
                            identity +
                            "," +
                            property("P629", claim("normal", item("Q102")))
                        ),
                        entity(
                            "Q104",
                            "Compilation",
                            property("P31", claim("normal", item("Q2831984"))) + "," + property("P179", claim("normal", item("Q900")))
                        ),
                        typedEntity("Q105", "Manga volume", "Q2831984", "Q125632018"),
                        typedEntity("Q106", "Numbered issue", "Q140727568", "Q14406742")
                    )
            )
        );
        search("en", "0").andRespond(json("{\"search\":[]}"));
        entities("Q106").andRespond(
            json("{\"entities\":{\"Q106\":" + typedEntity("Q106", "Numbered issue", "Q140727568", "Q14406742") + "}}")
        );

        assertThat(provider.search(client, MediaType.COMICS, "Comics"))
            .extracting(candidate -> candidate.key().externalId())
            .containsExactly("Q101", "Q102");
        assertThatThrownBy(() -> provider.preview(client, MediaType.COMICS, "item", "Q106")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(NOT_FOUND)
        );
        server.verify();
    }

    @Test
    void comicsPreviewMapsCreditsAndOnlyVolumeScopedCounts() {
        String claims = String.join(
            ",",
            property("P31", claim("normal", item("Q14406742"))),
            property("P58", claim("normal", item("Q320"))),
            property("P110", claim("normal", item("Q321"))),
            property("P6338", claim("normal", item("Q322"))),
            property("P123", claim("normal", item("Q323")) + "," + claim("normal", item("Q324"))),
            property("P2635", partCount("75", "Q140727568") + "," + partCount("10", "Q1238720"))
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Comic series", claims) + "}}"));
        entities("Q320%7CQ321%7CQ322%7CQ323%7CQ324").andRespond(
            json(
                """
                {"entities":{"Q320":%s,"Q321":%s,"Q322":%s,"Q323":%s,"Q324":%s}}
                """.formatted(
                        entity("Q320", "Writer", ""),
                        entity("Q321", "Illustrator", ""),
                        entity("Q322", "Colorist", ""),
                        entity("Q323", "Publisher", ""),
                        entity("Q324", "Other publisher", "")
                    )
            )
        );

        var media = (ComicsDTO) provider.preview(client, MediaType.COMICS, "item", "Q101").media();
        assertThat(media.getScenarist()).isEqualTo("Writer");
        assertThat(media.getIllustrator()).isEqualTo("Illustrator");
        assertThat(media.getColorist()).isEqualTo("Colorist");
        assertThat(media.getPublisher()).isNull();
        assertThat(media.getVolumeCount()).isEqualTo(10);
        server.verify();
    }

    @Test
    void comicsPreviewDoesNotPromoteAGenericSeriesAuthorToWriter() {
        String claims = String.join(
            ",",
            property("P31", claim("normal", item("Q14406742"))),
            property("P50", claim("normal", item("Q321")))
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":" + entity("Q101", "Comic series", claims) + "}}"));

        var media = (ComicsDTO) provider.preview(client, MediaType.COMICS, "item", "Q101").media();
        assertThat(media.getScenarist()).isNull();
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
    void upstreamThrottleInterruptsSearchAndAppliesToAllMediaTypes() {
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
        for (var type : provider.mediaTypes()) {
            assertThatThrownBy(() -> provider.preview(client, type, "item", "Q101")).isInstanceOfSatisfying(
                ExternalMediaException.class,
                error -> assertThat(error.getReason()).isEqualTo(RATE_LIMITED)
            );
        }
        server.verify();
    }

    @Test
    void upstreamUnavailabilityHonorsRetryAfterDateAcrossMediaTypes() {
        var clock = mock(Clock.class);
        Instant start = Instant.parse("2026-01-01T00:00:00Z");
        when(clock.instant()).thenReturn(start);
        var throttled = new WikidataProvider(clock);
        search("fr", "0").andRespond(
            withStatus(HttpStatus.SERVICE_UNAVAILABLE).header(HttpHeaders.RETRY_AFTER, "Thu, 01 Jan 2026 00:02:00 GMT")
        );
        entities("Q101").andRespond(json("{\"entities\":{\"Q101\":{\"missing\":\"\"}}}"));
        assertThatThrownBy(() -> throttled.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            RestClientResponseException.class,
            error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        );
        when(clock.instant()).thenReturn(start.plusSeconds(119));
        for (var type : throttled.mediaTypes()) {
            assertThatThrownBy(() -> throttled.preview(client, type, "item", "Q101")).isInstanceOfSatisfying(
                ExternalMediaException.class,
                error -> assertThat(error.getReason()).isEqualTo(UNAVAILABLE)
            );
        }
        when(clock.instant()).thenReturn(start.plusSeconds(120));
        assertThatThrownBy(() -> throttled.preview(client, MediaType.MANGA, "item", "Q101")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> assertThat(error.getReason()).isEqualTo(NOT_FOUND)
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
            error -> assertThat(error.getReason()).isEqualTo(UNAVAILABLE)
        );
        server.verify();
    }

    @Test
    void malformedSearchShapeIsAnError() {
        search("fr", "0").andRespond(json("{\"search\":{}}"));
        assertThatThrownBy(() -> provider.search(client, MediaType.FILM, "Manga")).isInstanceOfSatisfying(
            ExternalMediaException.class,
            error -> {
                assertThat(error.getReason()).isEqualTo(INVALID_RESPONSE);
                assertThat(error.getDiagnostic()).isEqualTo(ExternalMediaException.Diagnostic.WIKIDATA_SEARCH);
            }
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

    private static String typedEntity(String id, String label, String... classes) {
        var claims = java.util.Arrays.stream(classes).map(type -> claim("normal", item(type))).toList();
        return entity(id, label, property("P31", String.join(",", claims)));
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
