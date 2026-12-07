package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class SeriesService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public SeriesDTO createSeries(final SeriesDTO seriesDTO) {
        return catalogWriteService.create(new Series(), seriesDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteSeries(final Long id) {
        return catalogWriteService.delete(MediaType.SERIES, id);
    }

    @Transactional(readOnly = true)
    public Page<SeriesDTO> getAllSeries(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.SERIES, Series.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<SeriesDTO> getSeriesById(Long id) {
        return catalogReadService.findById(MediaType.SERIES, Series.class, mediaMapper::toDto, id);
    }

    public SeriesDTO updateSeries(final Long id, final SeriesDTO seriesDTO) {
        return catalogWriteService
            .replace(MediaType.SERIES, Series.class, id, seriesDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
