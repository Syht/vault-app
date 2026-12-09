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

    List<Candidate> search(RestClient client, MediaType mediaType, String query);

    Details preview(RestClient client, MediaType mediaType, String namespace, String externalId);

    record Key(String namespace, String externalId, ExternalMediaGranularity granularity) {}

    record Candidate(Key key, String title, Integer releaseYear) {}

    record Details(Key key, MediaDTO media, Integer releaseYear, URI sourceUrl, Rights facts, Rights description) {}

    record Rights(String license, String attribution, URI sourceUrl) {}
}
