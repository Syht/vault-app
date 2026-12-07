package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Film;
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
public class FilmService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;
    private final CatalogReadService catalogReadService;

    public FilmDTO createFilm(final FilmDTO filmDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(filmDTO, genreRepository)));
    }

    public boolean deleteFilm(final Long id) {
        try {
            this.mediaRepository.deleteById(id);
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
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
        if (this.mediaRepository.existsById(id)) {
            filmDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(filmDTO, genreRepository)));
        }
        return null;
    }
}
