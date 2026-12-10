package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.ExternalMediaApi;
import com.syht.vaultapp.api.model.ExternalMediaCandidate;
import com.syht.vaultapp.api.model.ExternalMediaPreview;
import com.syht.vaultapp.api.model.LibraryEntryDTO;
import com.syht.vaultapp.api.request.ExternalMediaImportRequest;
import com.syht.vaultapp.api.response.ExternalProviderAvailability;
import com.syht.vaultapp.service.external.ExternalMediaService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class ExternalMediaResource implements ExternalMediaApi {

    private final ExternalMediaService externalMedia;

    @Override
    public ResponseEntity<List<ExternalProviderAvailability>> getExternalMediaProviders() {
        return ResponseEntity.ok(externalMedia.providers());
    }

    @Override
    public ResponseEntity<List<ExternalMediaCandidate>> searchExternalMedia(String mediaType, String query) {
        return ResponseEntity.ok(externalMedia.search(CatalogResponses.parseMediaType(mediaType), query));
    }

    @Override
    public ResponseEntity<ExternalMediaPreview> previewExternalMedia(
        String mediaType,
        String provider,
        String namespace,
        String externalId,
        String editionId
    ) {
        return ResponseEntity.ok(
            externalMedia.preview(CatalogResponses.parseMediaType(mediaType), provider, namespace, externalId, editionId)
        );
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> importExternalMedia(ExternalMediaImportRequest request) {
        var result = externalMedia.confirm(request);
        return result.created()
            ? ResponseEntity.created(URI.create("/api/library/entries/" + result.entry().getMedia().getId())).body(result.entry())
            : ResponseEntity.ok(result.entry());
    }
}
