package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.ComicsApi;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.service.ComicsService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class ComicsResource implements ComicsApi {

    private final ComicsService comicsService;

    /**
     * POST /comics : Create a new comics
     * Adds a new comics to the database.
     *
     * @param pComicsDTO Comics object to be created (required)
     * @return Comics created successfully (status code 201)
     * or Invalid comics data (status code 400)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<ComicsDTO> createComics(final ComicsDTO pComicsDTO) {
        final ComicsDTO comicsDTO = comicsService.createComics(pComicsDTO);
        return ResponseEntity.created(URI.create("/api/comics/" + comicsDTO.getId())).body(comicsDTO);
    }

    /**
     * DELETE /comics/{id} : Delete an comics
     * Deletes an comics by its unique identifier.
     *
     * @param id The ID of the comics to delete (required)
     * @return Comics deleted successfully (status code 204)
     * or Comics not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<Void> deleteComics(final Long id) {
        if (comicsService.deleteComics(id)) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.notFound().build();
    }

    @Override
    public ResponseEntity<List<ComicsDTO>> getAllComics(
        Integer page,
        Integer size,
        String title,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(comicsService.getAllComics(page, size, title, releaseState, genre));
    }

    @Override
    public ResponseEntity<ComicsDTO> getComicsById(Long id) {
        return ResponseEntity.of(comicsService.getComicsById(id));
    }

    /**
     * PUT /comics/{id} : Update an comics
     * Update the details of an existing comics.
     *
     * @param id       The ID of the comics to update (required)
     * @param pComicsDTO Updated comics object (required)
     * @return Comics updated successfully (status code 200)
     * or Invalid comics data (status code 400)
     * or Comics not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<ComicsDTO> updateComics(final Long id, final ComicsDTO pComicsDTO) {
        final ComicsDTO comicsDTO = this.comicsService.updateComics(id, pComicsDTO);
        if (comicsDTO != null) {
            return ResponseEntity.ok(comicsDTO);
        }
        return ResponseEntity.notFound().build();
    }
}
