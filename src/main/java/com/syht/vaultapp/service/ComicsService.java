package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class ComicsService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public ComicsDTO createComics(final ComicsDTO comicsDTO) {
        return catalogWriteService.create(new Comics(), comicsDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteComics(final Long id) {
        return catalogWriteService.delete(MediaType.COMICS, id);
    }

    @Transactional(readOnly = true)
    public Page<ComicsDTO> getAllComics(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.COMICS, Comics.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<ComicsDTO> getComicsById(Long id) {
        return catalogReadService.findById(MediaType.COMICS, Comics.class, mediaMapper::toDto, id);
    }

    public ComicsDTO updateComics(final Long id, final ComicsDTO comicsDTO) {
        return catalogWriteService
            .replace(MediaType.COMICS, Comics.class, id, comicsDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
