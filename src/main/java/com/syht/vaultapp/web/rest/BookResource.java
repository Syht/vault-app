package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.controller.BookApi;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.service.BookService;
import java.net.URI;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class BookResource implements BookApi {

    private final BookService bookService;

    /**
     * POST /book : Create a new book
     * Adds a new book to the database.
     *
     * @param pBookDTO Book object to be created (required)
     * @return Book created successfully (status code 201)
     * or Invalid book data (status code 400)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<BookDTO> createBook(final BookDTO pBookDTO) {
        final BookDTO bookDTO = bookService.createBook(pBookDTO);
        return ResponseEntity.created(URI.create("/api/book/" + bookDTO.getId())).body(bookDTO);
    }

    /**
     * DELETE /book/{id} : Delete an book
     * Deletes an book by its unique identifier.
     *
     * @param id The ID of the book to delete (required)
     * @return Book deleted successfully (status code 204)
     * or Book not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<Void> deleteBook(final Long id) {
        if (bookService.deleteBook(id)) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.notFound().build();
    }

    @Override
    public ResponseEntity<List<BookDTO>> getAllBooks(
        Integer page,
        Integer size,
        String title,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        CatalogResponses.validatePageOffset(page, size);
        return CatalogResponses.page(bookService.getAllBook(page, size, title, releaseState, genre));
    }

    @Override
    public ResponseEntity<BookDTO> getBookById(Long id) {
        return ResponseEntity.of(bookService.getBookById(id));
    }

    /**
     * PUT /book/{id} : Update an book
     * Update the details of an existing book.
     *
     * @param id       The ID of the book to update (required)
     * @param pBookDTO Updated book object (required)
     * @return Book updated successfully (status code 200)
     * or Invalid book data (status code 400)
     * or Book not found (status code 404)
     * or Internal server error (status code 500)
     */
    @Override
    public ResponseEntity<BookDTO> updateBook(final Long id, final BookDTO pBookDTO) {
        final BookDTO bookDTO = this.bookService.updateBook(id, pBookDTO);
        if (bookDTO != null) {
            return ResponseEntity.ok(bookDTO);
        }
        return ResponseEntity.notFound().build();
    }
}
