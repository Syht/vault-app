package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.service.CatalogWriteException.Reason;
import java.util.Collection;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.hibernate.JDBCException;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
public class CatalogWriteService {

    private static final Set<String> CATALOG_UNIQUE_INDEXES = Set.of("ux_media_known_release", "ux_media_unknown_release");
    private static final Set<String> STORAGE_LIMIT_STATES = Set.of("22001", "22003", "22008", "22021");

    private final MediaRepository mediaRepository;
    private final GenreRepository genreRepository;
    private final LibraryEntryRepository libraryEntryRepository;
    private final CatalogReadService catalogReadService;

    public <M extends Media, D extends MediaDTO> D create(M media, D dto, BiConsumer<D, M> replaceDetails, Function<M, D> toDto) {
        if (dto.getId() != null) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "A new catalog work cannot specify an identifier");
        }
        applyDetails(media, dto, replaceDetails);
        try {
            mediaRepository.saveAndFlush(media);
        } catch (DataIntegrityViolationException exception) {
            throw translateIntegrityViolation(exception);
        }
        return catalogReadService.toCatalogDto(media, toDto);
    }

    public <M extends Media, D extends MediaDTO> Optional<D> replace(
        MediaType mediaType,
        Class<M> mediaClass,
        Long id,
        D dto,
        BiConsumer<D, M> replaceDetails,
        Function<M, D> toDto
    ) {
        if (dto.getId() != null && !dto.getId().equals(id)) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "The body identifier must match the path identifier");
        }
        return findForWrite(mediaType, id)
            .map(mediaClass::cast)
            .map(media -> {
                applyDetails(media, dto, replaceDetails);
                flush();
                return catalogReadService.toCatalogDto(media, toDto);
            });
    }

    public boolean delete(MediaType mediaType, Long id) {
        Optional<Media> work = findForWrite(mediaType, id);
        if (work.isEmpty()) {
            return false;
        }
        if (libraryEntryRepository.existsByMediaId(id)) {
            throw inUse(null);
        }
        mediaRepository.delete(work.orElseThrow());
        flush();
        return true;
    }

    private Optional<Media> findForWrite(MediaType mediaType, Long id) {
        // Lock the parent row first so concurrent replacements see the committed genre associations.
        return mediaRepository
            .lockCatalogId(mediaType.name(), id)
            .flatMap(mediaRepository::findById)
            .map(media -> Hibernate.unproxy(media, Media.class));
    }

    private <M extends Media, D extends MediaDTO> void applyDetails(M media, D dto, BiConsumer<D, M> replaceDetails) {
        if (dto instanceof FilmDTO film) {
            validateFilmAmount(film.getBoxOffice());
            validateFilmAmount(film.getBudget());
        }

        Collection<Genre> genres = resolveGenres(dto.getGenres());
        replaceDetails.accept(dto, media);
        media.getGenres().retainAll(genres);
        media.getGenres().addAll(genres);
    }

    private static void validateFilmAmount(Float amount) {
        if (amount != null && !Float.isFinite(amount)) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "Film budget and box office must be finite numbers");
        }
    }

    private Collection<Genre> resolveGenres(Set<MediaGenre> names) {
        if (names == null || names.isEmpty()) {
            return Set.of();
        }
        if (names.stream().anyMatch(Objects::isNull)) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "Catalog genres cannot contain null");
        }
        // Acquire uniqueness checks in a consistent order when requests introduce overlapping genres.
        names.stream().sorted().forEach(name -> genreRepository.ensureExists(name.name()));
        return genreRepository.findByNameIn(names);
    }

    private void flush() {
        try {
            mediaRepository.flush();
        } catch (DataIntegrityViolationException exception) {
            throw translateIntegrityViolation(exception);
        }
    }

    private static CatalogWriteException translateIntegrityViolation(DataIntegrityViolationException exception) {
        for (Throwable cause = exception.getCause(); cause != null; cause = cause.getCause()) {
            if (cause instanceof JDBCException jdbc) {
                for (Throwable databaseCause : jdbc.getSQLException()) {
                    if (databaseCause instanceof PSQLException postgres) {
                        ServerErrorMessage error = postgres.getServerErrorMessage();
                        String constraint = error == null ? null : error.getConstraint();
                        if ("23505".equals(postgres.getSQLState()) && constraint != null && CATALOG_UNIQUE_INDEXES.contains(constraint)) {
                            return new CatalogWriteException(
                                Reason.DUPLICATE,
                                "A catalog work with this title, type and release date already exists",
                                exception
                            );
                        }
                        if ("23503".equals(postgres.getSQLState()) && "fk_library_entry_media".equals(constraint)) {
                            return inUse(exception);
                        }
                    }
                }
                if (jdbc.getSQLState() != null && STORAGE_LIMIT_STATES.contains(jdbc.getSQLState())) {
                    return new CatalogWriteException(
                        Reason.INVALID_INPUT,
                        "Catalog work data exceeds the supported storage limits",
                        exception
                    );
                }
            }
        }
        return new CatalogWriteException(Reason.PERSISTENCE_FAILURE, "Unable to save the catalog change", exception);
    }

    private static CatalogWriteException inUse(Throwable cause) {
        return new CatalogWriteException(Reason.REFERENCED, "A personal library references this catalog work", cause);
    }
}
