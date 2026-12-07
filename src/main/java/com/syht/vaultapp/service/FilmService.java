package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class FilmService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public FilmDTO createFilm(final FilmDTO filmDTO) {
        return catalogWriteService.create(new Film(), filmDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteFilm(final Long id) {
        return catalogWriteService.delete(MediaType.FILM, id);
    }

    @Transactional(readOnly = true)
    public Page<FilmDTO> getAllFilm(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.FILM, Film.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<FilmDTO> getFilmById(Long id) {
        return catalogReadService.findById(MediaType.FILM, Film.class, mediaMapper::toDto, id);
    }

    public FilmDTO updateFilm(final Long id, final FilmDTO filmDTO) {
        return catalogWriteService
            .replace(MediaType.FILM, Film.class, id, filmDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
