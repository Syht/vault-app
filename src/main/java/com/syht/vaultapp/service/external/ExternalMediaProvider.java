package com.syht.vaultapp.service.external;

import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import java.net.URI;
import java.util.List;
import java.util.Set;
import org.springframework.web.client.RestClient;

/** Adapters use their configured endpoints and treat external identifiers as opaque values. */
public interface ExternalMediaProvider {
    String id();

    Set<MediaType> mediaTypes();

    default boolean isConfigured() {
        return true;
    }

    static String label(String provider) {
        return switch (provider) {
            case "open-library" -> "Open Library";
            case "tvmaze" -> "TVmaze";
            case "wikidata" -> "Wikidata";
            default -> provider;
        };
    }

    List<Candidate> search(RestClient client, MediaType mediaType, String query);

    Details preview(RestClient client, MediaType mediaType, String namespace, String externalId);

    default Details preview(RestClient client, MediaType mediaType, String namespace, String externalId, String editionId) {
        if (editionId != null) {
            throw new ExternalMediaException(
                ExternalMediaException.Reason.INVALID_INPUT,
                "This provider does not support edition selection"
            );
        }
        return preview(client, mediaType, namespace, externalId);
    }

    record Key(String namespace, String externalId, ExternalMediaGranularity granularity) {}

    record Candidate(Key key, String title, Integer releaseYear, List<String> authors, EditionHint suggestedEdition) {
        public Candidate(Key key, String title, Integer releaseYear) {
            this(key, title, releaseYear, null, null);
        }
    }

    record EditionHint(String id, String title, String language) {}

    record Edition(Key key, Rights rights) {}

    record Details(Key key, MediaDTO media, Integer releaseYear, URI sourceUrl, Rights facts, Rights description, Edition edition) {
        public Details(Key key, MediaDTO media, Integer releaseYear, URI sourceUrl, Rights facts, Rights description) {
            this(key, media, releaseYear, sourceUrl, facts, description, null);
        }
    }

    record Rights(String license, String attribution, URI sourceUrl) {}
}
