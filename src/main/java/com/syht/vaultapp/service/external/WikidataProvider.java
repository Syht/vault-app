package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Diagnostic.*;
import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;
import static com.syht.vaultapp.service.external.WikidataMetadata.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaType;
import java.net.URI;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class WikidataProvider implements ExternalMediaProvider {

    private static final String API = "https://www.wikidata.org/w/api.php";
    private static final String USER_AGENT = "Vault/1.0 (https://github.com/Syht/vault-app)";
    private static final String NAMESPACE = "item";
    private static final int SEARCH_PAGE_SIZE = 20;
    private static final int MAX_RESULTS = 10;
    private static final int MIN_RESULTS = 5;
    private static final int MAX_CLASS_LEVELS = 3;
    private static final int MAX_CLASS_LOOKUPS = 50;
    private static final int MAX_ENTITY_BATCH = 50;
    private static final int MAX_CLASS_CACHE = 256;
    private static final Duration CLASS_CACHE_TTL = Duration.ofMinutes(5);
    private static final Duration REQUEST_WINDOW = Duration.ofMinutes(1);
    private static final int MAX_REQUESTS = 30;
    private static final Set<String> FILM_CLASSES = Set.of("Q11424", "Q24869", "Q24862");
    private static final Set<String> ANIME_CLASSES = Set.of("Q63952888", "Q113671041", "Q113687694");
    private static final String TELEVISION_SERIES = "Q5398426";
    private static final String COMIC_SERIES = "Q14406742";
    private static final Set<String> COMIC_CLASSES = Set.of(COMIC_SERIES, COMIC_BOOK_ALBUM, GRAPHIC_NOVEL);
    private static final Set<String> NON_WORK_CLASSES = Set.of(
        "Q196600",
        "Q24856",
        "Q3331189",
        "Q1238720",
        "Q1980247",
        TELEVISION_SERIES,
        "Q63952888",
        "Q21191270",
        "Q7889"
    );
    private static final Set<String> OTHER_FILM_CONFLICTS = Set.of("Q7725634", "Q8261");
    private static final Set<String> NEW_TYPE_NON_WORK_CLASSES = Set.of(
        "Q559618", // fictional universe
        "Q95074", // fictional character
        "Q1114461", // comics character
        "Q100269041", // anime season
        "Q102364578", // anime episode
        "Q29982285", // anime film series
        "Q1983062", // episode
        "Q140727568", // comic book issue
        "Q867242", // comics anthology
        "Q125632018", // manga volume
        "Q53460949" // manga chapter
    );

    private final Clock clock;
    private final ReentrantLock lookup = new ReentrantLock();
    private final Deque<Instant> requests = new ArrayDeque<>();
    private final Map<String, CachedClass> classes = new LinkedHashMap<>();
    private Instant retryAt = Instant.MIN;
    private ExternalMediaException.Reason cooldownReason;

    public WikidataProvider() {
        this(Clock.systemUTC());
    }

    WikidataProvider(Clock clock) {
        this.clock = clock;
    }

    @Override
    public String id() {
        return "wikidata";
    }

    @Override
    public Set<MediaType> mediaTypes() {
        return Set.of(MediaType.MANGA, MediaType.FILM, MediaType.ANIME, MediaType.COMICS);
    }

    @Override
    public List<Candidate> search(RestClient client, MediaType type, String query) {
        validateType(type);
        return withBudget(() -> {
            var candidates = new LinkedHashMap<String, Candidate>();
            var french = searchPage(client, query, "fr", 0);
            addQualified(client, type, french, candidates);
            if (candidates.size() < MIN_RESULTS) {
                var additional = french.next() == null
                    ? searchPage(client, query, "en", 0)
                    : searchPage(client, query, "fr", french.next());
                addQualified(client, type, additional, candidates);
            }
            return candidates.values().stream().limit(MAX_RESULTS).toList();
        });
    }

    @Override
    public Details preview(RestClient client, MediaType type, String namespace, String externalId) {
        validateType(type);
        if (!NAMESPACE.equals(namespace) || !isItemId(externalId)) {
            throw new ExternalMediaException(INVALID_INPUT);
        }
        return withBudget(() -> {
            var entity = entities(client, List.of(externalId), "labels|claims").get(externalId);
            if (entity == null || !qualification(client, List.of(entity), type).contains(entity.path("id").asText())) {
                throw new ExternalMediaException(NOT_FOUND);
            }
            String canonicalId = entity.path("id").asText();
            if (!externalId.equals(canonicalId)) {
                // Search emits canonical IDs. A stale redirected key needs a new search and preview.
                throw new ExternalMediaException(NOT_FOUND);
            }
            String title = title(entity);
            if (title == null) {
                throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_TITLE);
            }
            var references = detailReferences(entity, type);
            var related = entities(client, references, type == MediaType.FILM || type == MediaType.ANIME ? "labels|claims" : "labels");
            URI source = URI.create("https://www.wikidata.org/wiki/" + canonicalId);
            return new Details(
                key(canonicalId),
                map(entity, type, title, related),
                releaseYear(entity, type),
                source,
                new Rights("CC0-1.0", "Wikidata", source),
                null
            );
        });
    }

    private SearchPage searchPage(RestClient client, String query, String language, int offset) {
        URI uri = request("wbsearchentities")
            .queryParam("type", "item")
            .queryParam("language", language)
            .queryParam("limit", SEARCH_PAGE_SIZE)
            .queryParam("continue", offset)
            .queryParam("search", "{query}")
            .encode()
            .buildAndExpand(query)
            .toUri();
        JsonNode response = get(client, uri);
        JsonNode hits = response.path("search");
        if (!hits.isArray() || hits.size() > SEARCH_PAGE_SIZE) {
            throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_SEARCH);
        }
        var ids = new LinkedHashSet<String>();
        for (JsonNode hit : hits) {
            String id = hit.path("id").textValue();
            if (!isItemId(id)) {
                throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_SEARCH);
            }
            ids.add(id);
        }
        JsonNode token = response.path("search-continue");
        Integer next = token.isIntegralNumber() &&
            token.canConvertToInt() &&
            token.intValue() > offset &&
            token.intValue() <= SEARCH_PAGE_SIZE
            ? token.intValue()
            : null;
        return new SearchPage(List.copyOf(ids), next);
    }

    private void addQualified(RestClient client, MediaType type, SearchPage page, Map<String, Candidate> candidates) {
        var entries = entities(client, page.ids(), "labels|claims");
        var qualified = qualification(client, entries.values(), type);
        for (String id : page.ids()) {
            JsonNode entity = entries.get(id);
            if (entity != null) {
                String canonicalId = entity.path("id").asText();
                if (qualified.contains(canonicalId)) {
                    String title = title(entity);
                    if (title != null) {
                        candidates.putIfAbsent(canonicalId, new Candidate(key(canonicalId), title, releaseYear(entity, type)));
                    }
                }
            }
        }
    }

    private Set<String> qualification(RestClient client, Collection<JsonNode> entries, MediaType type) {
        var allowed =
            switch (type) {
                case MANGA -> MANGA_CLASSES;
                case FILM -> FILM_CLASSES;
                case ANIME -> ANIME_CLASSES;
                case COMICS -> COMIC_CLASSES;
                default -> throw new ExternalMediaException(INVALID_INPUT);
            };
        var excluded = new LinkedHashSet<>(type == MediaType.MANGA ? FILM_CLASSES : MANGA_CLASSES);
        excluded.addAll(NON_WORK_CLASSES);
        if (type == MediaType.FILM) {
            excluded.addAll(OTHER_FILM_CONFLICTS);
        }
        if (type == MediaType.ANIME || type == MediaType.COMICS) {
            excluded.addAll(FILM_CLASSES);
            excluded.addAll(NEW_TYPE_NON_WORK_CLASSES);
            excluded.addAll(Set.of("Q20650540", "Q29168811")); // anime film and animated feature film
        }
        if (type == MediaType.ANIME) {
            excluded.removeAll(ANIME_CLASSES);
            excluded.remove(TELEVISION_SERIES);
            excluded.addAll(COMIC_CLASSES);
        } else if (type == MediaType.COMICS) {
            excluded.addAll(ANIME_CLASSES);
        }
        var examined = new LinkedHashMap<String, Set<String>>();
        var frontiers = new LinkedHashMap<String, Set<String>>();
        for (JsonNode entity : entries) {
            String id = entity.path("id").asText();
            frontiers.put(id, itemIds(unqualified(entity, "P31")));
            examined.put(id, new LinkedHashSet<>());
        }
        int remaining = MAX_CLASS_LOOKUPS;
        for (int level = 0; level <= MAX_CLASS_LEVELS; level++) {
            var unresolved = new LinkedHashSet<String>();
            for (var entry : frontiers.entrySet()) {
                var visited = examined.get(entry.getKey());
                for (String candidateClass : entry.getValue()) {
                    if (
                        visited.add(candidateClass) &&
                        !allowed.contains(candidateClass) &&
                        !excluded.contains(candidateClass) &&
                        !(type == MediaType.ANIME && TELEVISION_SERIES.equals(candidateClass))
                    ) {
                        unresolved.add(candidateClass);
                    }
                }
            }
            if (unresolved.isEmpty() || level == MAX_CLASS_LEVELS) {
                break;
            }
            var missing = unresolved.stream().filter(id -> cachedParents(id) == null).limit(remaining).toList();
            if (!missing.isEmpty()) {
                var classEntities = entities(client, missing, "claims");
                for (String id : missing) {
                    JsonNode entity = classEntities.get(id);
                    var parents = entity == null ? Set.<String>of() : itemIds(unqualified(entity, "P279"));
                    if (entity != null && !id.equals(entity.path("id").asText())) {
                        parents.add(entity.path("id").asText());
                    }
                    cacheParents(id, parents);
                }
                remaining -= missing.size();
            }
            frontiers.replaceAll((id, frontier) -> {
                var next = new LinkedHashSet<String>();
                for (String candidateClass : frontier) {
                    if (unresolved.contains(candidateClass)) {
                        Set<String> parents = cachedParents(candidateClass);
                        if (parents != null) {
                            next.addAll(parents);
                        }
                    }
                }
                next.removeAll(examined.get(id));
                return next;
            });
        }
        Set<String> qualified = new LinkedHashSet<>();
        for (var entity : entries) {
            String id = entity.path("id").asText();
            var ancestry = examined.get(id);
            if (
                ancestry.stream().anyMatch(allowed::contains) &&
                ancestry.stream().noneMatch(excluded::contains) &&
                (type != MediaType.COMICS || isComicWork(entity, ancestry))
            ) {
                qualified.add(id);
            }
        }
        return qualified;
    }

    private static boolean isComicWork(JsonNode entity, Set<String> ancestry) {
        return (
            !isComicEditionOrNumberedIssue(entity) &&
            (!(ancestry.contains(COMIC_BOOK_ALBUM) || ancestry.contains(GRAPHIC_NOVEL)) || hasOriginalComicIdentity(entity))
        );
    }

    private Set<String> cachedParents(String id) {
        var entry = classes.get(id);
        return entry != null && clock.instant().isBefore(entry.expiresAt()) ? entry.parents() : null;
    }

    private void cacheParents(String id, Set<String> parents) {
        classes.remove(id);
        if (classes.size() >= MAX_CLASS_CACHE) {
            classes.remove(classes.keySet().iterator().next());
        }
        classes.put(id, new CachedClass(Set.copyOf(parents), clock.instant().plus(CLASS_CACHE_TTL)));
    }

    private Map<String, JsonNode> entities(RestClient client, Collection<String> ids, String properties) {
        Map<String, JsonNode> result = new LinkedHashMap<>();
        List<String> bounded = ids.stream().limit(MAX_ENTITY_BATCH).toList();
        if (bounded.isEmpty()) {
            return result;
        }
        URI uri = request("wbgetentities")
            .queryParam("ids", "{ids}")
            .queryParam("props", "{properties}")
            .queryParam("languages", "{languages}")
            .queryParam("redirects", "yes")
            .encode()
            .buildAndExpand(String.join("|", bounded), properties, "fr|en|ja|mul")
            .toUri();
        JsonNode response = get(client, uri);
        JsonNode entries = response.path("entities");
        if (!entries.isObject()) {
            throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_ENTITY_BATCH);
        }
        Map<String, String> redirects = new HashMap<>();
        for (JsonNode redirect : response.path("redirects")) {
            String from = redirect.path("from").textValue();
            String to = redirect.path("to").textValue();
            if (isItemId(from) && isItemId(to)) {
                redirects.put(from, to);
            }
        }
        for (String id : bounded) {
            String target = id;
            // Bound redirect chains independently of the class graph.
            for (int hop = 0; hop < 5 && redirects.containsKey(target); hop++) {
                target = redirects.get(target);
            }
            JsonNode entity = entries.path(target);
            if (entity.has("missing")) {
                continue;
            }
            if (!entity.isObject() || !target.equals(entity.path("id").textValue())) {
                throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_ENTITY_RECORD);
            }
            result.put(id, entity);
        }
        return result;
    }

    private JsonNode get(RestClient client, URI uri) {
        Instant now = clock.instant();
        while (!requests.isEmpty() && !requests.peekFirst().plus(REQUEST_WINDOW).isAfter(now)) {
            requests.removeFirst();
        }
        if (now.isBefore(retryAt)) {
            throw new ExternalMediaException(cooldownReason, COOLDOWN);
        }
        if (requests.size() >= MAX_REQUESTS) {
            throw new ExternalMediaException(RATE_LIMITED);
        }
        requests.addLast(now);
        ResponseEntity<JsonNode> exchange;
        try {
            exchange = client.get().uri(uri).header(HttpHeaders.USER_AGENT, USER_AGENT).retrieve().toEntity(JsonNode.class);
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 429 || status == 503) {
                var headers = exception.getResponseHeaders();
                pause(headers == null ? null : headers.getFirst(HttpHeaders.RETRY_AFTER), status == 429 ? RATE_LIMITED : UNAVAILABLE);
            }
            throw exception;
        }
        JsonNode response = exchange.getBody();
        if (response == null || !response.isObject()) {
            throw new ExternalMediaException(INVALID_RESPONSE, HTTP_ENVELOPE);
        }
        if (response.has("error")) {
            String code = response.path("error").path("code").asText();
            if ("ratelimited".equals(code) || "maxlag".equals(code)) {
                var reason = "maxlag".equals(code) ? UNAVAILABLE : RATE_LIMITED;
                pause(exchange.getHeaders().getFirst(HttpHeaders.RETRY_AFTER), reason);
                throw new ExternalMediaException(reason, WIKIDATA_ACTION_ERROR);
            }
            throw new ExternalMediaException(INVALID_RESPONSE, WIKIDATA_ACTION_ERROR);
        }
        return response;
    }

    private void pause(String retryAfter, ExternalMediaException.Reason reason) {
        Instant now = clock.instant();
        Instant next = now.plus(REQUEST_WINDOW);
        if (retryAfter != null) {
            try {
                next = now.plusSeconds(Math.max(0, Long.parseLong(retryAfter)));
            } catch (NumberFormatException exception) {
                try {
                    next = ZonedDateTime.parse(retryAfter, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
                } catch (DateTimeException ignored) {
                    // Keep the default pause for a malformed header.
                }
            } catch (DateTimeException | ArithmeticException ignored) {
                // Keep the default pause if the delay cannot be represented.
            }
        }
        if (next.isAfter(retryAt)) {
            retryAt = next;
            cooldownReason = reason;
        }
    }

    private <T> T withBudget(Supplier<T> request) {
        if (!lookup.tryLock()) {
            throw new ExternalMediaException(RATE_LIMITED);
        }
        try {
            return request.get();
        } finally {
            lookup.unlock();
        }
    }

    private void validateType(MediaType type) {
        if (!mediaTypes().contains(type)) {
            throw new ExternalMediaException(INVALID_INPUT);
        }
    }

    private static UriComponentsBuilder request(String action) {
        return UriComponentsBuilder.fromUriString(API).queryParam("action", action).queryParam("format", "json").queryParam("maxlag", 5);
    }

    private static boolean isItemId(String id) {
        return id != null && ITEM_ID.matcher(id).matches();
    }

    private static Key key(String id) {
        return new Key(NAMESPACE, id, ExternalMediaGranularity.WORK);
    }

    private record SearchPage(List<String> ids, Integer next) {}

    private record CachedClass(Set<String> parents, Instant expiresAt) {}
}
