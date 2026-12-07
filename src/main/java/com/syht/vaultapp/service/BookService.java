package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class BookService {

    private final MediaMapper mediaMapper;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;

    public BookDTO createBook(final BookDTO bookDTO) {
        return catalogWriteService.create(new Book(), bookDTO, mediaMapper::replaceDetails, mediaMapper::toDto);
    }

    public boolean deleteBook(final Long id) {
        return catalogWriteService.delete(MediaType.BOOK, id);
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
        return catalogWriteService
            .replace(MediaType.BOOK, Book.class, id, bookDTO, mediaMapper::replaceDetails, mediaMapper::toDto)
            .orElse(null);
    }
}
