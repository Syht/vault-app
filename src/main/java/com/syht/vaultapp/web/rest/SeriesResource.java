package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.SeriesApi;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.service.SeriesService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class SeriesResource implements SeriesApi {

    private final SeriesService seriesService;

    /**
     * POST /series : Create a new series
     * Adds a new series to the database.
     *
     * @param pSeriesDTO Series object to be created (required)
     * @return Series created successfully (status code 201)
     * or Invalid series data (status code 400)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<SeriesDTO> createSeries(final SeriesDTO pSeriesDTO) {
        final SeriesDTO seriesDTO = seriesService.createSeries(pSeriesDTO);
        return ResponseEntity.created(URI.create("/api/series/" + seriesDTO.getId())).body(seriesDTO);
    }

    /**
     * DELETE /series/{id} : Delete an series
     * Deletes an series by its unique identifier.
     *
     * @param id The ID of the series to delete (required)
     * @return Series deleted successfully (status code 204)
     * or Series not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<Void> deleteSeries(final Long id) {
        if (seriesService.deleteSeries(id)) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.notFound().build();
    }

    @Override
    public ResponseEntity<List<SeriesDTO>> getAllSeries(
        Integer page,
        Integer size,
        String title,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(seriesService.getAllSeries(page, size, title, releaseState, genre));
    }

    @Override
    public ResponseEntity<SeriesDTO> getSeriesById(Long id) {
        return ResponseEntity.of(seriesService.getSeriesById(id));
    }

    /**
     * PUT /series/{id} : Update an series
     * Update the details of an existing series.
     *
     * @param id       The ID of the series to update (required)
     * @param pSeriesDTO Updated series object (required)
     * @return Series updated successfully (status code 200)
     * or Invalid series data (status code 400)
     * or Series not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<SeriesDTO> updateSeries(final Long id, final SeriesDTO pSeriesDTO) {
        final SeriesDTO seriesDTO = this.seriesService.updateSeries(id, pSeriesDTO);
        if (seriesDTO != null) {
            return ResponseEntity.ok(seriesDTO);
        }
        return ResponseEntity.notFound().build();
    }
}
