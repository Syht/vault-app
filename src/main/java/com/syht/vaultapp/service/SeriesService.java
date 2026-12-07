package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class SeriesService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;
    private final CatalogReadService catalogReadService;

    public SeriesDTO createSeries(final SeriesDTO seriesDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(seriesDTO, genreRepository)));
    }

    public boolean deleteSeries(final Long id) {
        try {
            this.mediaRepository.deleteById(id);
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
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
        if (this.mediaRepository.existsById(id)) {
            seriesDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(seriesDTO, genreRepository)));
        }
        return null;
    }
}
