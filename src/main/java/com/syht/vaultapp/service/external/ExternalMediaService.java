package com.syht.vaultapp.service.external;

import static com.syht.vaultapp.service.external.ExternalMediaException.Reason.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.ExternalMediaCandidate;
import com.syht.vaultapp.api.model.ExternalMediaEditionHint;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.ExternalMediaPreview;
import com.syht.vaultapp.api.model.ExternalProviderStatus;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.api.request.CatalogWorkRequest;
import com.syht.vaultapp.api.request.ExternalMediaImportRequest;
import com.syht.vaultapp.api.request.ExternalMediaKey;
import com.syht.vaultapp.api.response.ExternalMediaRights;
import com.syht.vaultapp.api.response.ExternalProviderAvailability;
import com.syht.vaultapp.config.ApplicationProperties;
import com.syht.vaultapp.domain.ExternalMediaReference.Attribution;
import com.syht.vaultapp.service.CatalogMetadataFields;
import com.syht.vaultapp.service.LibraryService;
import com.syht.vaultapp.service.LibraryService.Addition;
import com.syht.vaultapp.service.external.ExternalMediaProvider.Key;
import com.syht.vaultapp.service.external.ExternalMediaProvider.Rights;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Supplier;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Service
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class ExternalMediaService {

    private static final Set<String> SUPPORTED_LICENSES = Set.of("CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0");
    private static final String DESCRIPTION_FIELD = "description";
    private static final Set<String> EDITION_FIELDS = Set.of("edition", "pageCount");

    private final List<ExternalMediaProvider> providers;
    private final Map<String, Boolean> enabledProviders;
    private final RestClient client;
    private final LibraryService library;
    private final ObjectMapper objectMapper;

    public ExternalMediaService(
        List<ExternalMediaProvider> providers,
        ApplicationProperties properties,
        LibraryService library,
        ObjectMapper objectMapper
    ) {
        this.providers = List.copyOf(providers);
        var configuration = properties.getExternalMedia();
        this.enabledProviders = Map.copyOf(configuration.getProviders());
        var requestFactory = new SimpleClientHttpRequestFactory() {
            @Override
            protected void prepareConnection(HttpURLConnection connection, String method) throws IOException {
                super.prepareConnection(connection, method);
                connection.setInstanceFollowRedirects(false);
            }
        };
        requestFactory.setConnectTimeout(configuration.getConnectTimeout());
        requestFactory.setReadTimeout(configuration.getResponseTimeout());
        this.client = RestClient.builder().requestFactory(requestFactory).build();
        this.library = library;
        this.objectMapper = objectMapper;
    }

    public List<ExternalProviderAvailability> providers() {
        return providers
            .stream()
            .sorted(Comparator.comparing(ExternalMediaProvider::id))
            .flatMap(provider ->
                provider
                    .mediaTypes()
                    .stream()
                    .sorted()
                    .map(type ->
                        new ExternalProviderAvailability(
                            type.name().toLowerCase(Locale.ROOT),
                            provider.id(),
                            ExternalMediaProvider.label(provider.id()),
                            status(provider)
                        )
                    )
            )
            .toList();
    }

    public List<ExternalMediaCandidate> search(MediaType type, String query) {
        if (query.isBlank()) {
            throw new ExternalMediaException(ExternalMediaException.Reason.INVALID_INPUT, "An external search query is required");
        }
        var provider = select(type, null);
        return callProvider(() -> provider.search(client, type, query.strip()))
            .stream()
            .map(candidate -> {
                if (candidate == null || !validText(candidate.title(), 255)) {
                    throw new ExternalMediaException(INVALID_RESPONSE);
                }
                var suggestion = candidate.suggestedEdition();
                return new ExternalMediaCandidate(key(provider, candidate.key()), candidate.title())
                    .releaseYear(candidate.releaseYear())
                    .authors(candidate.authors())
                    .suggestedEdition(
                        suggestion == null
                            ? null
                            : new ExternalMediaEditionHint(suggestion.id(), suggestion.title()).language(suggestion.language())
                    );
            })
            .toList();
    }

    public ExternalMediaPreview preview(MediaType type, String providerId, String namespace, String externalId, String editionId) {
        return loadPreview(type, providerId, namespace, externalId, editionId).preview();
    }

    public Addition confirm(ExternalMediaImportRequest request) {
        var media = request.media();
        var reference = request.reference();
        if (media.getId() != null) {
            throw new ExternalMediaException(
                ExternalMediaException.Reason.INVALID_INPUT,
                "An external import cannot specify a local media identifier"
            );
        }
        var type = mediaType(media);
        if (type == null) {
            throw new ExternalMediaException(ExternalMediaException.Reason.INVALID_INPUT, "A supported external media type is required");
        }
        var snapshot = loadPreview(type, reference.provider(), reference.namespace(), reference.externalId(), request.editionId());
        var preview = snapshot.preview();
        if (!reference.equals(preview.getReference()) || !preview.getRevision().equals(request.revision())) {
            throw new ExternalMediaException(PREVIEW_CHANGED);
        }
        Map<String, Object> confirmedFields = CatalogMetadataFields.from(objectMapper, media);
        Map<String, Attribution> provenance = new TreeMap<>();
        Map<String, Attribution> editionProvenance = new TreeMap<>();
        preview
            .getFields()
            .forEach((field, value) -> {
                boolean unchanged = value.equals(confirmedFields.get(field));
                boolean description = DESCRIPTION_FIELD.equals(field);
                boolean derivedDescription =
                    description &&
                    media.getDescription() != null &&
                    !media.getDescription().isBlank() &&
                    !Boolean.FALSE.equals(request.descriptionDerivedFromProvider());
                if (unchanged || derivedDescription) {
                    boolean fromEdition = snapshot.edition() != null && EDITION_FIELDS.contains(field);
                    var rights = description ? snapshot.description() : fromEdition ? snapshot.edition() : snapshot.facts();
                    (fromEdition ? editionProvenance : provenance).put(
                            field,
                            new Attribution(rights.license(), rights.attribution(), rights.sourceUrl().toString(), !unchanged)
                        );
                }
            });
        return library.addExternal(
            new CatalogWorkRequest(media, null, null),
            type,
            preview.getReference(),
            preview.getSourceUrl().toString(),
            Instant.now(),
            provenance,
            snapshot.edition() == null
                ? null
                : new LibraryService.ExternalEdition(preview.getEdition(), snapshot.edition().sourceUrl().toString(), editionProvenance),
            request.personalCoverImage()
        );
    }

    private Snapshot loadPreview(MediaType type, String providerId, String namespace, String externalId, String editionId) {
        if (providerId.isBlank() || namespace.isBlank() || externalId.isBlank()) {
            throw new ExternalMediaException(
                ExternalMediaException.Reason.INVALID_INPUT,
                "A provider and external identifier are required"
            );
        }
        var provider = select(type, providerId);
        var details = callProvider(() -> provider.preview(client, type, namespace, externalId, editionId));
        var reference = key(provider, details.key());
        if (
            !namespace.equals(reference.namespace()) ||
            !externalId.equals(reference.externalId()) ||
            mediaType(details.media()) != type ||
            !type.name().equalsIgnoreCase(details.media().getMediaType()) ||
            !validText(details.media().getTitle(), 255) ||
            !validUrl(details.sourceUrl())
        ) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        if (!importableFacts(provider, details.facts())) {
            throw new ExternalMediaException(RIGHTS_UNVERIFIED);
        }
        Map<String, Object> fields = CatalogMetadataFields.from(objectMapper, details.media());
        if (OpenLibraryProvider.ID.equals(provider.id())) {
            fields.keySet().retainAll(OpenLibraryProvider.IMPORTABLE_FIELDS);
        }
        Rights description = importable(details.description()) ? details.description() : null;
        if (description == null) {
            fields.remove(DESCRIPTION_FIELD);
        }
        var preview = new ExternalMediaPreview(reference, type, fields, details.sourceUrl(), toApiRights(details.facts()), "")
            .releaseYear(details.releaseYear())
            .descriptionRights(fields.containsKey(DESCRIPTION_FIELD) ? toApiRights(description) : null);
        Rights editionRights = null;
        if (details.edition() != null) {
            var edition = key(provider, details.edition().key());
            if (!Objects.equals(editionId, edition.externalId()) || edition.granularity() != ExternalMediaGranularity.EDITION) {
                throw new ExternalMediaException(INVALID_RESPONSE);
            }
            editionRights = details.edition().rights();
            if (!importableFacts(provider, editionRights)) {
                throw new ExternalMediaException(RIGHTS_UNVERIFIED);
            }
            preview.edition(edition).editionRights(toApiRights(editionRights));
        } else if (editionId != null) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        preview.setRevision(revision(preview));
        return new Snapshot(preview, details.facts(), description, editionRights);
    }

    private ExternalMediaProvider select(MediaType type, String providerId) {
        var candidates = providers
            .stream()
            .filter(provider -> provider.mediaTypes().contains(type))
            .filter(provider -> providerId == null || providerId.equals(provider.id()))
            .toList();
        return candidates
            .stream()
            .filter(provider -> status(provider) == ExternalProviderStatus.READY)
            .findFirst()
            .orElseThrow(() ->
                new ExternalMediaException(
                    candidates.stream().anyMatch(provider -> status(provider) == ExternalProviderStatus.MISCONFIGURED)
                        ? MISCONFIGURED
                        : DISABLED
                )
            );
    }

    private ExternalProviderStatus status(ExternalMediaProvider provider) {
        if (!Boolean.TRUE.equals(enabledProviders.get(provider.id()))) {
            return ExternalProviderStatus.DISABLED;
        }
        return provider.isConfigured() ? ExternalProviderStatus.READY : ExternalProviderStatus.MISCONFIGURED;
    }

    private static <T> T callProvider(Supplier<T> request) {
        try {
            var result = request.get();
            if (result == null) {
                throw new ExternalMediaException(INVALID_RESPONSE);
            }
            return result;
        } catch (RestClientResponseException exception) {
            throw new ExternalMediaException(
                switch (exception.getStatusCode().value()) {
                    case 404 -> NOT_FOUND;
                    case 429 -> RATE_LIMITED;
                    case 408, 504 -> TIMEOUT;
                    case 401, 403, 503 -> UNAVAILABLE;
                    default -> exception.getStatusCode().is5xxServerError() ? UNAVAILABLE : INVALID_RESPONSE;
                }
            );
        } catch (RestClientException exception) {
            // Conversion can wrap a socket timeout when response headers arrived before the body stalled.
            if (exception.contains(SocketTimeoutException.class)) {
                throw new ExternalMediaException(TIMEOUT);
            }
            throw new ExternalMediaException(exception instanceof ResourceAccessException ? COMMUNICATION : INVALID_RESPONSE);
        }
    }

    private static ExternalMediaKey key(ExternalMediaProvider provider, Key key) {
        if (
            key == null ||
            !validText(provider.id(), 50) ||
            !validText(key.namespace(), 50) ||
            !validText(key.externalId(), 255) ||
            key.granularity() == null
        ) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
        return new ExternalMediaKey(provider.id(), key.namespace(), key.externalId(), key.granularity());
    }

    private static MediaType mediaType(MediaDTO media) {
        return switch (media) {
            case AnimeDTO ignored -> MediaType.ANIME;
            case BookDTO ignored -> MediaType.BOOK;
            case ComicsDTO ignored -> MediaType.COMICS;
            case FilmDTO ignored -> MediaType.FILM;
            case MangaDTO ignored -> MediaType.MANGA;
            case SeriesDTO ignored -> MediaType.SERIES;
            case null, default -> null;
        };
    }

    private static boolean importable(Rights rights) {
        return (
            rights != null &&
            rights.license() != null &&
            SUPPORTED_LICENSES.contains(rights.license()) &&
            validText(rights.attribution(), 2048) &&
            validUrl(rights.sourceUrl())
        );
    }

    private static boolean importableFacts(ExternalMediaProvider provider, Rights rights) {
        return (
            importable(rights) ||
            (OpenLibraryProvider.ID.equals(provider.id()) &&
                rights != null &&
                OpenLibraryProvider.FACTUAL_POLICY.equals(rights.license()) &&
                validText(rights.attribution(), 2048) &&
                validUrl(rights.sourceUrl()))
        );
    }

    private static ExternalMediaRights toApiRights(Rights rights) {
        return new ExternalMediaRights(rights.license(), rights.attribution(), rights.sourceUrl());
    }

    private static boolean validText(String value, int maxLength) {
        return value != null && !value.isBlank() && value.codePointCount(0, value.length()) <= maxLength && value.indexOf(0) < 0;
    }

    private static boolean validUrl(URI url) {
        return url != null && "https".equalsIgnoreCase(url.getScheme()) && url.getHost() != null && url.getUserInfo() == null;
    }

    private String revision(ExternalMediaPreview preview) {
        try {
            byte[] content = objectMapper.writeValueAsBytes(preview);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            throw new ExternalMediaException(INVALID_RESPONSE);
        }
    }

    private record Snapshot(ExternalMediaPreview preview, Rights facts, Rights description, Rights edition) {}
}
