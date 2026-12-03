package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.service.mapper.MediaMapper;
import jakarta.transaction.Transactional;
import java.util.List;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

@Service
@Transactional
public class AnimeService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;

    /**
     * Constructor for dependencies injection
     *
     * @param pMediaRepository media repository
     * @param pMediaMapper media mapper
     * @param pGenreRepository genre repository
     */
    public AnimeService(final MediaRepository pMediaRepository, final MediaMapper pMediaMapper, final GenreRepository pGenreRepository) {
        mediaRepository = pMediaRepository;
        mediaMapper = pMediaMapper;
        genreRepository = pGenreRepository;
    }

    public AnimeDTO createAnime(final AnimeDTO animeDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(animeDTO, genreRepository)));
    }

    public boolean deleteAnime(final Integer id) {
        try {
            this.mediaRepository.deleteById(id.longValue());
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
    }

    public List<AnimeDTO> getAllAnime(final Integer page, final Integer size) {
        Page<Anime> animePage = this.mediaRepository.findAllAnime(PageRequest.of(page, size));
        return this.mediaMapper.mapList(animePage.getContent(), this.mediaMapper::toDto);
    }

    public AnimeDTO getAnimeById(final Integer id) {
        final Media media = this.mediaRepository.findById(id.longValue()).orElse(null);
        if (media instanceof Anime) {
            return this.mediaMapper.toDto((Anime) media);
        }
        return null;
    }

    public AnimeDTO updateAnime(final Integer id, final AnimeDTO animeDTO) {
        if (this.mediaRepository.existsById(id.longValue())) {
            animeDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(animeDTO, genreRepository)));
        }
        return null;
    }
}
