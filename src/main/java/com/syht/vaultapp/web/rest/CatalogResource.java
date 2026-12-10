package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.CatalogApi;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.request.CatalogWorkRequest;
import com.syht.vaultapp.api.response.CatalogDataSource;
import com.syht.vaultapp.service.CatalogCoverService;
import com.syht.vaultapp.service.CatalogProvenanceService;
import com.syht.vaultapp.service.CatalogReadService;
import com.syht.vaultapp.service.CatalogWriteService;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class CatalogResource implements CatalogApi {

    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;
    private final CatalogCoverService catalogCoverService;
    private final CatalogProvenanceService catalogProvenance;

    @Override
    public ResponseEntity<List<MediaDTO>> getCatalogWorks(
        Integer page,
        Integer size,
        String title,
        String mediaType,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(
            catalogReadService.findAll(CatalogResponses.parseMediaType(mediaType), page, size, title, releaseState, genre)
        );
    }

    @Override
    public ResponseEntity<MediaDTO> getCatalogWork(Long mediaId) {
        return ResponseEntity.of(catalogReadService.findById(mediaId));
    }

    @Override
    public ResponseEntity<List<CatalogDataSource>> getCatalogProvenance(Long mediaId) {
        return ResponseEntity.of(catalogProvenance.findByMediaId(mediaId));
    }

    @Override
    public ResponseEntity<Resource> getCatalogCover(Long mediaId, String ifNoneMatch) {
        // Spring MVC evaluates If-None-Match against the response ETag after the security filter chain.
        return catalogCoverService
            .findCover(mediaId)
            .<ResponseEntity<Resource>>map(cover ->
                ResponseEntity.ok()
                    .cacheControl(CacheControl.noCache().cachePrivate())
                    .varyBy(HttpHeaders.AUTHORIZATION)
                    .eTag(cover.entityTag())
                    .contentType(MediaType.parseMediaType(cover.contentType()))
                    .body(new ByteArrayResource(cover.bytes()))
            )
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @Override
    public ResponseEntity<MediaDTO> createCatalogWork(
        @RequestBody(
            content = @Content(schema = @Schema(implementation = CatalogWorkRequest.CreationSchema.class))
        ) CatalogWorkRequest request
    ) {
        MediaDTO created = catalogWriteService.create(request);
        return ResponseEntity.created(URI.create("/api/catalog/" + created.getId())).body(created);
    }

    @Override
    public ResponseEntity<MediaDTO> replaceCatalogWork(
        Long mediaId,
        @RequestBody(
            content = @Content(schema = @Schema(implementation = CatalogWorkRequest.ReplacementSchema.class))
        ) CatalogWorkRequest request
    ) {
        return ResponseEntity.of(catalogWriteService.replace(mediaId, request));
    }

    @Override
    public ResponseEntity<Void> deleteCatalogWork(Long mediaId) {
        return catalogWriteService.delete(mediaId) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
