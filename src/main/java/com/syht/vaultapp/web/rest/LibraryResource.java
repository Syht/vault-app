package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.LibraryApi;
import com.syht.vaultapp.api.model.LibraryEntryDTO;
import com.syht.vaultapp.api.model.LibraryProgressRequest;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.request.LibraryProgressStateRequest;
import com.syht.vaultapp.api.request.LibraryRatingRequest;
import com.syht.vaultapp.service.LibraryService;
import com.syht.vaultapp.service.LibraryService.Addition;
import com.syht.vaultapp.service.LibraryService.CatalogAddition;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class LibraryResource implements LibraryApi {

    private static final String CATALOG_WORK_CREATED_HEADER = "X-Catalog-Work-Created";

    private final LibraryService libraryService;

    @Override
    public ResponseEntity<List<LibraryEntryDTO>> getLibraryEntries(
        Integer page,
        Integer size,
        String title,
        String mediaType,
        ProgressState progressState
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(libraryService.findAll(page, size, title, parseMediaType(mediaType), progressState));
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> getLibraryEntry(Long mediaId) {
        return ResponseEntity.of(libraryService.findByMediaId(mediaId));
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> addLibraryEntry(Long mediaId) {
        return libraryService
            .add(mediaId)
            .map(addition -> additionResponse(addition).body(addition.entry()))
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> createOrAddLibraryEntry(MediaDTO request) {
        CatalogAddition result = libraryService.createOrAdd(request);
        return additionResponse(result.addition())
            .header(CATALOG_WORK_CREATED_HEADER, Boolean.toString(result.catalogWorkCreated()))
            .body(result.addition().entry());
    }

    @Override
    public ResponseEntity<Void> removeLibraryEntry(Long mediaId) {
        libraryService.remove(mediaId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> updateLibraryProgressState(Long mediaId, LibraryProgressStateRequest request) {
        return ResponseEntity.of(libraryService.updateProgressState(mediaId, request.progressState()));
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> updateLibraryProgress(Long mediaId, LibraryProgressRequest request) {
        return ResponseEntity.of(libraryService.updateProgress(mediaId, request));
    }

    @Override
    public ResponseEntity<Void> clearLibraryProgress(Long mediaId) {
        return libraryService.clearProgress(mediaId) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    @Override
    public ResponseEntity<LibraryEntryDTO> updateLibraryRating(Long mediaId, LibraryRatingRequest request) {
        return ResponseEntity.of(libraryService.updateRating(mediaId, request.personalRating()));
    }

    @Override
    public ResponseEntity<Void> clearLibraryRating(Long mediaId) {
        return libraryService.clearRating(mediaId) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    private static ResponseEntity.BodyBuilder additionResponse(Addition addition) {
        if (addition.created()) {
            return ResponseEntity.created(URI.create("/api/library/entries/" + addition.entry().getMedia().getId()));
        }
        return ResponseEntity.ok();
    }

    private static MediaType parseMediaType(String mediaType) {
        if (mediaType == null) {
            return null;
        }
        try {
            return MediaType.fromValue(mediaType);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid media type");
        }
    }
}
