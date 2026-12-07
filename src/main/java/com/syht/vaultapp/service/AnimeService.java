package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Anime;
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
public class AnimeService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;
    private final CatalogReadService catalogReadService;

    public AnimeDTO createAnime(final AnimeDTO animeDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(animeDTO, genreRepository)));
    }

    public boolean deleteAnime(final Long id) {
        try {
            this.mediaRepository.deleteById(id);
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
    }

    @Transactional(readOnly = true)
    public Page<AnimeDTO> getAllAnime(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.ANIME, Anime.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<AnimeDTO> getAnimeById(Long id) {
        return catalogReadService.findById(MediaType.ANIME, Anime.class, mediaMapper::toDto, id);
    }

    public AnimeDTO updateAnime(final Long id, final AnimeDTO animeDTO) {
        if (this.mediaRepository.existsById(id)) {
            animeDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(animeDTO, genreRepository)));
        }
        return null;
    }
}
