package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Diagnostic.COOLDOWN;
import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import java.net.URI;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class TvmazeProvider implements ExternalMediaProvider {

    private static final String BASE_URL = "https://api.tvmaze.com";
    private static final String NAMESPACE = "show";
    private static final String USER_AGENT = "Vault/1.0 (https://github.com/Syht/vault-app)";
    private static final Pattern SHOW_ID = Pattern.compile("[1-9][0-9]{0,18}");
    private static final int REQUESTS_PER_WINDOW = 20;
    private static final Duration REQUEST_WINDOW = Duration.ofSeconds(10);

    private final Deque<Long> requests = new ArrayDeque<>();
    private Instant retryAt = Instant.MIN;
    private ExternalMediaException.Reason cooldownReason;

    @Override
    public String id() {
        return "tvmaze";
    }

    @Override
    public Set<MediaType> mediaTypes() {
        return Set.of(MediaType.SERIES);
    }

    @Override
    public List<Candidate> search(RestClient client, MediaType mediaType, String query) {
        var uri = UriComponentsBuilder.fromUriString(BASE_URL)
            .path("/search/shows")
            .queryParam("q", "{query}")
            .encode()
            .buildAndExpand(query)
            .toUri();
        var results = get(client, uri);
        if (results == null || !results.isArray()) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        List<Candidate> candidates = new ArrayList<>();
        for (var hit : results) {
            var show = hit.path("show");
            if (isAnime(show)) continue;
            var premiered = date(show.path("premiered"));
            candidates.add(new Candidate(key(show), title(show), premiered == null ? null : premiered.getYear()));
        }
        return List.copyOf(candidates);
    }

    @Override
    public Details preview(RestClient client, MediaType mediaType, String namespace, String externalId) {
        if (!NAMESPACE.equals(namespace) || externalId == null || !SHOW_ID.matcher(externalId).matches()) {
            throw new ExternalMediaException(INVALID_INPUT);
        }
        var show = get(client, URI.create(BASE_URL + "/shows/" + externalId + "?embed=episodes"));
        if (show == null) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        var reference = key(show);
        if (isAnime(show)) throw new ExternalMediaException(NOT_FOUND);
        if (!reference.externalId().equals(externalId)) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        var now = Instant.now();
        var today = now.atOffset(ZoneOffset.UTC).toLocalDate();
        var premiered = date(show.path("premiered"));
        var status = releaseState(show.path("status").asText(), premiered, today);
        var series = new SeriesDTO("series", title(show), status);
        series.setReleaseDate(premiered);
        series.setGenres(genres(show.path("genres")));
        series.setNetwork(network(show));
        var aired = airedEpisodes(show.path("_embedded").path("episodes"), now, today);
        if (aired != null) {
            series.setSeasonsCount(aired.seasons());
            series.setEpisodesCount(aired.episodes());
            var ended = date(show.path("ended"));
            // TVmaze can include a late special in the show-level end date.
            if (
                status == ReleaseState.COMPLETE &&
                ended != null &&
                (premiered == null || !ended.isBefore(premiered)) &&
                ended.equals(aired.latestDate())
            ) {
                series.setEndDate(ended);
            }
        }
        URI source = sourceUrl(show, externalId);
        return new Details(
            reference,
            series,
            premiered == null ? null : premiered.getYear(),
            source,
            new Rights("CC-BY-SA-4.0", "TVmaze", source),
            null
        );
    }

    private JsonNode get(RestClient client, URI uri) {
        acquire();
        try {
            return client.get().uri(uri).header(HttpHeaders.USER_AGENT, USER_AGENT).retrieve().body(JsonNode.class);
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 429 || status == 503) {
                var headers = exception.getResponseHeaders();
                String retryAfter = headers == null ? null : headers.getFirst(HttpHeaders.RETRY_AFTER);
                if (status == 429 || retryAfter != null) {
                    backOff(retryAfter, status == 429 ? RATE_LIMITED : UNAVAILABLE);
                }
            }
            throw exception;
        }
    }

    private synchronized void acquire() {
        long now = System.nanoTime();
        while (!requests.isEmpty() && now - requests.peekFirst() >= REQUEST_WINDOW.toNanos()) {
            requests.removeFirst();
        }
        if (Instant.now().isBefore(retryAt)) {
            throw new ExternalMediaException(cooldownReason, COOLDOWN);
        }
        if (requests.size() >= REQUESTS_PER_WINDOW) {
            throw new ExternalMediaException(RATE_LIMITED);
        }
        requests.addLast(now);
    }

    private synchronized void backOff(String retryAfter, ExternalMediaException.Reason reason) {
        var now = Instant.now();
        var next = now.plus(REQUEST_WINDOW);
        if (retryAfter != null) {
            try {
                // HTTP allows either a delay in seconds or an absolute date.
                next = now.plusSeconds(Math.max(0, Long.parseLong(retryAfter)));
            } catch (NumberFormatException exception) {
                try {
                    next = ZonedDateTime.parse(retryAfter, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
                } catch (DateTimeParseException ignored) {
                    // Keep the conservative default for malformed headers.
                }
            } catch (DateTimeException | ArithmeticException ignored) {
                // Keep the default for delays that cannot be represented.
            }
        }
        if (next.isAfter(retryAt)) {
            retryAt = next;
            cooldownReason = reason;
        }
    }

    private static Key key(JsonNode show) {
        var id = show.path("id");
        if (!id.isIntegralNumber() || !id.canConvertToLong() || id.longValue() <= 0) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        return new Key(NAMESPACE, id.asText(), ExternalMediaGranularity.WORK);
    }

    private static String title(JsonNode show) {
        var title = catalogText(show.path("name"));
        if (title == null) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        return title;
    }

    private static URI sourceUrl(JsonNode show, String externalId) {
        var prefix = "https://www.tvmaze.com/shows/" + externalId;
        var url = show.path("url").textValue();
        if (url != null && (url.equals(prefix) || url.startsWith(prefix + "/"))) {
            try {
                return URI.create(url);
            } catch (IllegalArgumentException ignored) {
                // Use the canonical ID-based link when the optional slug is malformed.
            }
        }
        return URI.create(prefix);
    }

    private static ReleaseState releaseState(String status, LocalDate premiered, LocalDate today) {
        return switch (status) {
            case "Running" -> ReleaseState.ONGOING;
            case "Ended" -> ReleaseState.COMPLETE;
            case "In Development" -> premiered != null && premiered.isAfter(today) ? ReleaseState.UPCOMING : null;
            default -> null;
        };
    }

    private static boolean isAnime(JsonNode show) {
        var genres = show.path("genres");
        if (!genres.isArray()) return false;
        for (var genre : genres) {
            if (genre.isTextual() && "Anime".equalsIgnoreCase(genre.asText())) return true;
        }
        return false;
    }

    private static String network(JsonNode show) {
        var network = catalogText(show.path("network").path("name"));
        return network != null ? network : catalogText(show.path("webChannel").path("name"));
    }

    private static Set<MediaGenre> genres(JsonNode genres) {
        var result = EnumSet.noneOf(MediaGenre.class);
        if (genres.isArray()) {
            for (var genre : genres) {
                if (!genre.isTextual()) {
                    continue;
                }
                String value =
                    switch (genre.asText()) {
                        case "Science-Fiction" -> "SCI-FI";
                        case "History" -> "HISTORICAL";
                        default -> genre.asText().toUpperCase(Locale.ROOT);
                    };
                for (var supported : MediaGenre.values()) {
                    if (supported.getValue().equals(value)) {
                        result.add(supported);
                        break;
                    }
                }
            }
        }
        return result;
    }

    private static AiredEpisodes airedEpisodes(JsonNode entries, Instant now, LocalDate today) {
        if (!entries.isArray()) {
            return null;
        }
        Set<Integer> seasons = new HashSet<>();
        Set<EpisodeNumber> episodes = new HashSet<>();
        LocalDate latestDate = null;
        boolean allAirDatesKnown = true;
        for (var episode : entries) {
            String type = episode.path("type").asText();
            if ("significant_special".equals(type) || "insignificant_special".equals(type)) {
                continue;
            }
            if (!"regular".equals(type)) {
                return null;
            }
            var date = date(episode.path("airdate"));
            var stamp = instant(episode.path("airstamp"));
            if (stamp == null && (date == null || date.equals(today))) {
                return null;
            }
            if (stamp != null ? stamp.isAfter(now) : date.isAfter(today)) {
                continue;
            }
            var season = episode.path("season");
            var number = episode.path("number");
            if (!positiveInt(season) || !positiveInt(number) || !episodes.add(new EpisodeNumber(season.intValue(), number.intValue()))) {
                return null;
            }
            seasons.add(season.intValue());
            allAirDatesKnown &= date != null;
            if (date != null && (latestDate == null || date.isAfter(latestDate))) {
                latestDate = date;
            }
        }
        // A missing regular season or episode makes an exact total unreliable.
        for (int season = 1; season <= seasons.size(); season++) {
            if (!seasons.contains(season)) return null;
            final int currentSeason = season;
            int count = (int) episodes.stream().filter(item -> item.season() == currentSeason).count();
            for (int number = 1; number <= count; number++) {
                if (!episodes.contains(new EpisodeNumber(season, number))) return null;
            }
        }
        return episodes.isEmpty() ? null : new AiredEpisodes(seasons.size(), episodes.size(), allAirDatesKnown ? latestDate : null);
    }

    private static boolean positiveInt(JsonNode value) {
        return value.isIntegralNumber() && value.canConvertToInt() && value.intValue() > 0;
    }

    private static LocalDate date(JsonNode value) {
        var text = value.textValue();
        if (text == null || text.length() != 10) {
            return null;
        }
        try {
            return LocalDate.parse(text);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static Instant instant(JsonNode value) {
        var text = value.textValue();
        try {
            return text == null ? null : OffsetDateTime.parse(text).toInstant();
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static String catalogText(JsonNode value) {
        var text = value.textValue();
        return text != null && !text.isBlank() && text.indexOf(0) == -1 && text.codePointCount(0, text.length()) <= 255 ? text : null;
    }

    private record EpisodeNumber(int season, int episode) {}

    private record AiredEpisodes(int seasons, int episodes, LocalDate latestDate) {}
}
