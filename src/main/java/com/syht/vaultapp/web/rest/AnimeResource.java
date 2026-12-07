package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.AnimeApi;
import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.service.AnimeService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AnimeResource implements AnimeApi {

    private final AnimeService animeService;

    /**
     * POST /anime : Create a new anime
     * Adds a new anime to the database.
     *
     * @param pAnimeDTO Anime object to be created (required)
     * @return Anime created successfully (status code 201)
     * or Invalid anime data (status code 400)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<AnimeDTO> createAnime(final AnimeDTO pAnimeDTO) {
        final AnimeDTO animeDTO = animeService.createAnime(pAnimeDTO);
        return ResponseEntity.created(URI.create("/api/anime/" + animeDTO.getId())).body(animeDTO);
    }

    /**
     * DELETE /anime/{id} : Delete an anime
     * Deletes an anime by its unique identifier.
     *
     * @param id The ID of the anime to delete (required)
     * @return Anime deleted successfully (status code 204)
     * or Anime not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<Void> deleteAnime(final Long id) {
        if (animeService.deleteAnime(id)) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.notFound().build();
    }

    @Override
    public ResponseEntity<List<AnimeDTO>> getAllAnime(
        Integer page,
        Integer size,
        String title,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(animeService.getAllAnime(page, size, title, releaseState, genre));
    }

    @Override
    public ResponseEntity<AnimeDTO> getAnimeById(Long id) {
        return ResponseEntity.of(animeService.getAnimeById(id));
    }

    /**
     * PUT /anime/{id} : Update an anime
     * Update the details of an existing anime.
     *
     * @param id       The ID of the anime to update (required)
     * @param pAnimeDTO Updated anime object (required)
     * @return Anime updated successfully (status code 200)
     * or Invalid anime data (status code 400)
     * or Anime not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<AnimeDTO> updateAnime(final Long id, final AnimeDTO pAnimeDTO) {
        final AnimeDTO animeDTO = this.animeService.updateAnime(id, pAnimeDTO);
        if (animeDTO != null) {
            return ResponseEntity.ok(animeDTO);
        }
        return ResponseEntity.notFound().build();
    }
}
