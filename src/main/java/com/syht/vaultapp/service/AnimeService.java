package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class AnimeService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public AnimeDTO createAnime(final AnimeDTO animeDTO) {
        return catalogWriteService.create(new Anime(), animeDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteAnime(final Long id) {
        return catalogWriteService.delete(MediaType.ANIME, id);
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
        return catalogWriteService
            .replace(MediaType.ANIME, Anime.class, id, animeDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
