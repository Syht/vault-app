package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.CatalogApi;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.service.CatalogReadService;
import com.syht.vaultapp.service.CatalogWriteService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class CatalogResource implements CatalogApi {

    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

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
    public ResponseEntity<MediaDTO> createCatalogWork(MediaDTO request) {
        MediaDTO created = catalogWriteService.create(request);
        return ResponseEntity.created(URI.create("/api/catalog/" + created.getId())).body(created);
    }

    @Override
    public ResponseEntity<MediaDTO> replaceCatalogWork(Long mediaId, MediaDTO request) {
        return ResponseEntity.of(catalogWriteService.replace(mediaId, request));
    }

    @Override
    public ResponseEntity<Void> deleteCatalogWork(Long mediaId) {
        return catalogWriteService.delete(mediaId) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
