package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Diagnostic.COOLDOWN;
import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.config.ApplicationProperties;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class OpenLibraryProvider implements ExternalMediaProvider {

    static final String ID = "open-library";
    static final String FACTUAL_POLICY = "LicenseRef-OpenLibrary-Factual-Metadata";
    static final Set<String> IMPORTABLE_FIELDS = Set.of("title", "author", "edition", "pageCount");
    private static final String BASE_URL = "https://openlibrary.org";
    private static final String WORK_NAMESPACE = "work";
    private static final String EDITION_NAMESPACE = "edition";
    private static final int SEARCH_LIMIT = 12;
    private static final int SEARCH_CACHE_SIZE = 64;
    private static final long SEARCH_CACHE_TTL = Duration.ofMinutes(2).toNanos();
    private static final int REQUESTS_PER_SECOND = 3;
    private static final long WINDOW = Duration.ofSeconds(1).toNanos();
    private static final long MAX_RETRY_SECONDS = Duration.ofNanos(Long.MAX_VALUE).toSeconds();
    private static final Pattern WORK_ID = Pattern.compile("OL[0-9]{1,20}W");
    private static final Pattern EDITION_ID = Pattern.compile("OL[0-9]{1,20}M");
    private static final Pattern CONTACT_EMAIL = Pattern.compile("[^\\s()@]+@[^\\s()@]+\\.[^\\s()@]+");
    private static final String SEARCH_FIELDS =
        "key,title,author_name,first_publish_year,editions,editions.key,editions.title,editions.language";

    private final String userAgent;
    // Serialize a logical lookup while reserving enough room for both work and edition requests.
    private final ReentrantLock access = new ReentrantLock();
    private final Deque<Long> requestStarts = new ArrayDeque<>();
    private final Map<String, CachedSearch> searchCache = new LinkedHashMap<>();
    private long retryAt;
    private ExternalMediaException.Reason cooldownReason;

    public OpenLibraryProvider(ApplicationProperties properties) {
        String contact = properties.getExternalMedia().getOpenLibraryContactEmail();
        userAgent = contact != null && CONTACT_EMAIL.matcher(contact.strip()).matches() ? "Vault/1.0 (" + contact.strip() + ")" : null;
    }

    @Override
    public String id() {
        return ID;
    }

    @Override
    public boolean isConfigured() {
        return userAgent != null;
    }

    @Override
    public Set<MediaType> mediaTypes() {
        return Set.of(MediaType.BOOK);
    }

    @Override
    public List<Candidate> search(RestClient client, MediaType mediaType, String query) {
        return withAccess(() -> {
            long now = System.nanoTime();
            CachedSearch cached = searchCache.get(query);
            if (cached != null && now - cached.createdAt() < SEARCH_CACHE_TTL) {
                return cached.candidates();
            }
            reserve(1);
            JsonNode documents = searchDocuments(client, "title", query, SEARCH_LIMIT, SEARCH_FIELDS);
            List<Candidate> candidates = new ArrayList<>();
            for (JsonNode document : documents) {
                String id = identity(document.path("key"), "/works/", WORK_ID);
                String title = text(document.path("title"), 255);
                if (id != null && title != null) {
                    candidates.add(
                        new Candidate(
                            workKey(id),
                            title,
                            year(document.path("first_publish_year")),
                            authors(document),
                            suggestedEdition(document)
                        )
                    );
                }
            }
            if (!documents.isEmpty() && candidates.isEmpty()) {
                throw new ExternalMediaException(INVALID_RESPONSE);
            }
            if (searchCache.size() >= SEARCH_CACHE_SIZE) {
                searchCache.remove(searchCache.keySet().iterator().next());
            }
            var result = List.copyOf(candidates);
            searchCache.put(query, new CachedSearch(System.nanoTime(), result));
            return result;
        });
    }

    @Override
    public Details preview(RestClient client, MediaType mediaType, String namespace, String externalId) {
        return preview(client, mediaType, namespace, externalId, null);
    }

    @Override
    public Details preview(RestClient client, MediaType mediaType, String namespace, String externalId, String editionId) {
        if (
            !WORK_NAMESPACE.equals(namespace) ||
            !WORK_ID.matcher(externalId).matches() ||
            (editionId != null && !EDITION_ID.matcher(editionId).matches())
        ) {
            throw new ExternalMediaException(INVALID_INPUT, "A valid Open Library work and optional edition identifier are required");
        }
        return withAccess(() -> {
            reserve(editionId == null ? 1 : 2);
            JsonNode documents = searchDocuments(
                client,
                "q",
                "key:\"/works/" + externalId + "\"",
                1,
                "key,title,author_name,first_publish_year"
            );
            if (documents.isEmpty()) {
                throw new ExternalMediaException(NOT_FOUND);
            }
            JsonNode work = documents.get(0);
            String title = text(work.path("title"), 255);
            if (!externalId.equals(identity(work.path("key"), "/works/", WORK_ID)) || title == null) {
                throw new ExternalMediaException(INVALID_RESPONSE);
            }
            var media = BookDTO.builder().mediaType("book").title(title).build();
            var names = authors(work);
            if (names != null) {
                media.setAuthor(constrained(String.join(", ", names), 255));
            }
            var sourceUrl = URI.create(BASE_URL + "/works/" + externalId);
            Edition edition = editionId == null ? null : readEdition(client, externalId, editionId, media);
            return new Details(
                workKey(externalId),
                media,
                year(work.path("first_publish_year")),
                sourceUrl,
                rights(sourceUrl),
                null,
                edition
            );
        });
    }

    private Edition readEdition(RestClient client, String workId, String editionId, BookDTO media) {
        var sourceUrl = URI.create(BASE_URL + "/books/" + editionId);
        JsonNode edition = get(client, URI.create(sourceUrl + ".json"));
        if (!editionId.equals(identity(edition.path("key"), "/books/", EDITION_ID))) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        JsonNode works = edition.path("works");
        boolean belongsToWork =
            works.isArray() && works.size() == 1 && workId.equals(identity(works.get(0).path("key"), "/works/", WORK_ID));
        if (!belongsToWork) {
            throw new ExternalMediaException(INVALID_INPUT, "The selected edition does not identify this work unambiguously");
        }
        media.setEdition(text(edition.path("edition_name"), 255));
        media.setPageCount(positiveInt(edition.path("number_of_pages")));
        return new Edition(new Key(EDITION_NAMESPACE, editionId, ExternalMediaGranularity.EDITION), rights(sourceUrl));
    }

    private JsonNode searchDocuments(RestClient client, String parameter, String value, int limit, String fields) {
        var searchUrl = UriComponentsBuilder.fromUriString(BASE_URL + "/search.json")
            .queryParam(parameter, "{query}")
            .queryParam("fields", fields)
            .queryParam("limit", limit)
            .queryParam("lang", "fr")
            .encode()
            .buildAndExpand(value)
            .toUri();
        JsonNode docs = get(client, searchUrl).path("docs");
        if (!docs.isArray() || docs.size() > limit) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        return docs;
    }

    private JsonNode get(RestClient client, URI uri) {
        requestStarts.addLast(System.nanoTime());
        try {
            JsonNode response = client.get().uri(uri).header(HttpHeaders.USER_AGENT, userAgent).retrieve().body(JsonNode.class);
            if (response == null || !response.isObject()) {
                throw new ExternalMediaException(INVALID_RESPONSE);
            }
            return response;
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 429 || status == 503) {
                HttpHeaders headers = exception.getResponseHeaders();
                String retryAfter = headers == null ? null : headers.getFirst(HttpHeaders.RETRY_AFTER);
                if (status == 429 || retryAfter != null) {
                    retryAt = System.nanoTime() + retryDelay(retryAfter, Instant.now());
                    cooldownReason = status == 429 ? RATE_LIMITED : UNAVAILABLE;
                }
            }
            throw exception;
        }
    }

    static long retryDelay(String retryAfter, Instant now) {
        if (retryAfter != null) {
            try {
                return Duration.ofSeconds(Math.clamp(Long.parseLong(retryAfter), 1, MAX_RETRY_SECONDS)).toNanos();
            } catch (NumberFormatException ignored) {
                try {
                    var retryDate = ZonedDateTime.parse(retryAfter, DateTimeFormatter.RFC_1123_DATE_TIME);
                    var remaining = Duration.between(now, retryDate.toInstant());
                    long seconds = remaining.getSeconds() + (remaining.getNano() == 0 ? 0 : 1);
                    return Duration.ofSeconds(Math.clamp(seconds, 1, MAX_RETRY_SECONDS)).toNanos();
                } catch (DateTimeParseException invalidDate) {
                    // The documented local request window still applies.
                }
            }
        }
        return WINDOW;
    }

    private <T> T withAccess(Supplier<T> request) {
        if (!isConfigured()) {
            throw new ExternalMediaException(MISCONFIGURED);
        }
        if (!access.tryLock()) {
            throw new ExternalMediaException(RATE_LIMITED);
        }
        try {
            return request.get();
        } finally {
            access.unlock();
        }
    }

    private void reserve(int count) {
        long now = System.nanoTime();
        if (cooldownReason != null && retryAt - now > 0) {
            throw new ExternalMediaException(cooldownReason, COOLDOWN);
        }
        cooldownReason = null;
        while (!requestStarts.isEmpty() && now - requestStarts.getFirst() >= WINDOW) {
            requestStarts.removeFirst();
        }
        if (requestStarts.size() + count > REQUESTS_PER_SECOND) {
            throw new ExternalMediaException(RATE_LIMITED);
        }
    }

    private static Key workKey(String id) {
        return new Key(WORK_NAMESPACE, id, ExternalMediaGranularity.WORK);
    }

    private static Rights rights(URI sourceUrl) {
        // The policy covers selected individual bibliographic facts only. It does not assert a license for the record.
        return new Rights(FACTUAL_POLICY, "Open Library", sourceUrl);
    }

    private static EditionHint suggestedEdition(JsonNode doc) {
        JsonNode edition = doc.path("editions").path("docs").path(0);
        String id = identity(edition.path("key"), "/books/", EDITION_ID);
        String title = text(edition.path("title"), 255);
        return id == null || title == null ? null : new EditionHint(id, title, text(edition.path("language").path(0), 16));
    }

    private static List<String> authors(JsonNode document) {
        JsonNode names = document.path("author_name");
        if (!names.isArray() || names.isEmpty()) {
            return null;
        }
        List<String> authors = new ArrayList<>();
        for (JsonNode name : names) {
            String author = text(name, 255);
            if (author == null) {
                return null;
            }
            authors.add(author);
        }
        return List.copyOf(authors);
    }

    private static String identity(JsonNode node, String prefix, Pattern format) {
        String value = text(node, 50);
        if (value == null) {
            return null;
        }
        String id = value.startsWith(prefix) ? value.substring(prefix.length()) : value;
        return format.matcher(id).matches() ? id : null;
    }

    private static String text(JsonNode node, int limit) {
        return node.isTextual() ? constrained(node.textValue().strip(), limit) : null;
    }

    private static String constrained(String value, int limit) {
        return value.isBlank() || value.indexOf(0) >= 0 || value.codePointCount(0, value.length()) > limit ? null : value;
    }

    private static Integer positiveInt(JsonNode value) {
        return value.isIntegralNumber() && value.canConvertToInt() && value.intValue() > 0 ? value.intValue() : null;
    }

    private static Integer year(JsonNode value) {
        Integer year = positiveInt(value);
        return year != null && year <= 9999 ? year : null;
    }

    private record CachedSearch(long createdAt, List<Candidate> candidates) {}
}
