package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.api.request.CatalogWorkRequest;
import com.syht.vaultapp.api.request.CatalogWorkRequest.CoverAction;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.service.CatalogWriteException.Reason;
import com.syht.vaultapp.service.mapper.MediaMapper;
import com.syht.vaultapp.shared.TitleNormalizer;
import java.util.Collection;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiConsumer;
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
    private final CatalogProvenanceService catalogProvenance;
    private final MediaMapper mediaMapper;
    private final CoverImageProcessor coverImages;

    public MediaDTO create(CatalogWorkRequest request) {
        validateNewWork(request);
        return catalogReadService.toCatalogDto(persistNew(newMedia(request.details()), request));
    }

    CatalogWork findOrCreateForLibrary(CatalogWorkRequest request) {
        validateNewWork(request);
        MediaDTO dto = request.details();
        Media media = newMedia(dto);
        return mediaRepository
            .lockCatalogIdentity(TitleNormalizer.normalize(dto.getTitle()), media.getMediaType().name(), dto.getReleaseDate())
            .flatMap(mediaRepository::findById)
            .map(existing -> new CatalogWork(existing, false))
            .orElseGet(() -> new CatalogWork(persistNew(media, request), true));
    }

    private Media persistNew(Media media, CatalogWorkRequest request) {
        applyDetails(media, request.details());
        byte[] optimized = request.coverImage() == null ? null : optimizeCover(request.coverImage());
        try {
            Media created = mediaRepository.saveAndFlush(media);
            if (optimized != null) {
                mediaRepository.replaceCoverImage(created.getId(), optimized);
                created.setHasCover(true);
            }
            return created;
        } catch (DataIntegrityViolationException exception) {
            throw translateIntegrityViolation(exception);
        }
    }

    public Optional<MediaDTO> replace(Long id, CatalogWorkRequest request) {
        MediaDTO dto = request.details();
        if (dto.getId() != null && !dto.getId().equals(id)) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "The body identifier must match the path identifier");
        }
        return findForWrite(id).map(media -> {
            validateDetails(dto);
            validateCoverChange(request);
            MediaDTO before = mediaMapper.toDto(media);
            applyDetails(media, dto);
            catalogProvenance.markChangedFields(id, before, mediaMapper.toDto(media));
            // Translate metadata constraint violations before a native cover query can trigger a flush.
            flush();
            applyCoverChange(media, request);
            return catalogReadService.toCatalogDto(media);
        });
    }

    public boolean delete(Long id) {
        Optional<Media> work = findForWrite(id);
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

    private Optional<Media> findForWrite(Long id) {
        // Lock the parent row first so concurrent replacements see the committed genre associations.
        return mediaRepository.lockCatalogId(id).flatMap(mediaRepository::findById).map(media -> Hibernate.unproxy(media, Media.class));
    }

    private static Media newMedia(MediaDTO dto) {
        return switch (dto) {
            case AnimeDTO anime -> new Anime();
            case BookDTO book -> new Book();
            case ComicsDTO comics -> new Comics();
            case FilmDTO film -> new Film();
            case MangaDTO manga -> new Manga();
            case SeriesDTO series -> new Series();
            default -> throw new CatalogWriteException(Reason.INVALID_INPUT, "A supported catalog media type is required");
        };
    }

    private void applyDetails(Media media, MediaDTO dto) {
        switch (dto) {
            case AnimeDTO anime when media instanceof Anime work -> applyDetails(work, anime, mediaMapper::replaceDetails);
            case BookDTO book when media instanceof Book work -> applyDetails(work, book, mediaMapper::replaceDetails);
            case ComicsDTO comics when media instanceof Comics work -> applyDetails(work, comics, mediaMapper::replaceDetails);
            case FilmDTO film when media instanceof Film work -> applyDetails(work, film, mediaMapper::replaceDetails);
            case MangaDTO manga when media instanceof Manga work -> applyDetails(work, manga, mediaMapper::replaceDetails);
            case SeriesDTO series when media instanceof Series work -> applyDetails(work, series, mediaMapper::replaceDetails);
            default -> throw new CatalogWriteException(
                Reason.INVALID_INPUT,
                "The media type of an existing catalog work cannot be changed"
            );
        }
    }

    private <M extends Media, D extends MediaDTO> void applyDetails(M media, D dto, BiConsumer<D, M> replaceDetails) {
        Collection<Genre> genres = resolveGenres(dto.getGenres());
        replaceDetails.accept(dto, media);
        media.getGenres().retainAll(genres);
        media.getGenres().addAll(genres);
    }

    private static void validateCoverChange(CatalogWorkRequest request) {
        if (request.coverAction() == null) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "A cover action is required when replacing a catalog work");
        }
        if (request.coverAction() == CoverAction.REPLACE) {
            if (request.coverImage() == null || request.coverImage().length == 0) {
                throw new CatalogWriteException(Reason.INVALID_INPUT, "A replacement cover image is required");
            }
        } else if (request.coverImage() != null) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "A cover image is only allowed with the REPLACE action");
        }
    }

    private void applyCoverChange(Media media, CatalogWorkRequest request) {
        switch (request.coverAction()) {
            case KEEP -> {
                // The cover column is managed separately from the entity metadata.
            }
            case REPLACE -> {
                byte[] cover = request.coverImage();
                if (!media.isHasCover() || !mediaRepository.hasIdenticalCoverImage(media.getId(), cover)) {
                    mediaRepository.replaceCoverImage(media.getId(), optimizeCover(cover));
                    media.setHasCover(true);
                }
            }
            case REMOVE -> {
                mediaRepository.removeCoverImage(media.getId());
                media.setHasCover(false);
            }
        }
    }

    private byte[] optimizeCover(byte[] cover) {
        try {
            return coverImages.optimize(cover);
        } catch (IllegalArgumentException exception) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, exception.getMessage());
        }
    }

    private static void validateNewWork(CatalogWorkRequest request) {
        MediaDTO dto = request.details();
        if (dto.getId() != null) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "A new catalog work cannot specify an identifier");
        }
        if (request.coverAction() != null) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "A cover action is only allowed when replacing a catalog work");
        }
        validateDetails(dto);
    }

    private static void validateDetails(MediaDTO dto) {
        if (dto instanceof FilmDTO film) {
            validateFilmAmount(film.getBoxOffice());
            validateFilmAmount(film.getBudget());
        }
        if (dto.getGenres() != null && dto.getGenres().stream().anyMatch(Objects::isNull)) {
            throw new CatalogWriteException(Reason.INVALID_INPUT, "Catalog genres cannot contain null");
        }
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

    record CatalogWork(Media media, boolean created) {}
}
