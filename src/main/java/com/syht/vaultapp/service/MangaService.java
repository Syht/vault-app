package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class MangaService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public MangaDTO createManga(final MangaDTO mangaDTO) {
        return catalogWriteService.create(new Manga(), mangaDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteManga(final Long id) {
        return catalogWriteService.delete(MediaType.MANGA, id);
    }

    @Transactional(readOnly = true)
    public Page<MangaDTO> getAllManga(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.MANGA, Manga.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<MangaDTO> getMangaById(Long id) {
        return catalogReadService.findById(MediaType.MANGA, Manga.class, mediaMapper::toDto, id);
    }

    public MangaDTO updateManga(final Long id, final MangaDTO mangaDTO) {
        return catalogWriteService
            .replace(MediaType.MANGA, Manga.class, id, mangaDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
