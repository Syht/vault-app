package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Book;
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
public class BookService {

    private final MediaRepository mediaRepository;
    private final MediaMapper mediaMapper;
    private final GenreRepository genreRepository;
    private final CatalogReadService catalogReadService;

    public BookDTO createBook(final BookDTO bookDTO) {
        return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(bookDTO, genreRepository)));
    }

    public boolean deleteBook(final Long id) {
        try {
            this.mediaRepository.deleteById(id);
            return true;
        } catch (EmptyResultDataAccessException e) {
            return false;
        }
    }

    @Transactional(readOnly = true)
    public Page<BookDTO> getAllBook(Integer page, Integer size, String title, ReleaseState releaseState, MediaGenre genre) {
        return catalogReadService.findAll(MediaType.BOOK, Book.class, mediaMapper::toDto, page, size, title, releaseState, genre);
    }

    @Transactional(readOnly = true)
    public Optional<BookDTO> getBookById(Long id) {
        return catalogReadService.findById(MediaType.BOOK, Book.class, mediaMapper::toDto, id);
    }

    public BookDTO updateBook(final Long id, final BookDTO bookDTO) {
        if (this.mediaRepository.existsById(id)) {
            bookDTO.setId(id);
            return this.mediaMapper.toDto(this.mediaRepository.save(this.mediaMapper.toEntity(bookDTO, genreRepository)));
        }
        return null;
    }
}
