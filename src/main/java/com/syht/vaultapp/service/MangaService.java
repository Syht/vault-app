package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Manga;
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
public class MangaService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;
    private final CatalogReadService catalogReadService;

    public MangaDTO createManga(final MangaDTO mangaDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(mangaDTO, genreRepository)));
    }

    public boolean deleteManga(final Long id) {
        try {
            this.mediaRepository.deleteById(id);
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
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
        if (this.mediaRepository.existsById(id)) {
            mangaDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(mangaDTO, genreRepository)));
        }
        return null;
    }
}
