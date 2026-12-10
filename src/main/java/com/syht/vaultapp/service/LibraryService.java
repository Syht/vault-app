package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.LibraryEntryDTO;
import com.syht.vaultapp.api.model.LibraryProgressRequest;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.request.CatalogWorkRequest;
import com.syht.vaultapp.api.request.ExternalMediaKey;
import com.syht.vaultapp.api.request.LibraryWorkRequest;
import com.syht.vaultapp.api.response.LibrarySummaryResponse;
import com.syht.vaultapp.domain.ExternalMediaReference;
import com.syht.vaultapp.domain.ExternalMediaReference.Attribution;
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.ExternalMediaReferenceRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.SecurityUtils;
import com.syht.vaultapp.service.CatalogCoverService.Cover;
import com.syht.vaultapp.service.CatalogWriteService.CatalogWork;
import com.syht.vaultapp.service.LibraryWriteException.Reason;
import com.syht.vaultapp.service.external.ExternalMediaException;
import com.syht.vaultapp.service.mapper.LibraryEntryMapper;
import com.syht.vaultapp.shared.TitleNormalizer;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
public class LibraryService {

    private final LibraryEntryRepository libraryEntryRepository;
    private final ExternalMediaReferenceRepository externalReferences;
    private final MediaRepository mediaRepository;
    private final UserRepository userRepository;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;
    private final LibraryEntryMapper libraryEntryMapper;
    private final TransactionTemplate transactions;
    private final CoverImageProcessor coverImages;

    @Transactional(readOnly = true)
    public LibrarySummaryResponse summarize() {
        Map<String, Long> byStatus = new HashMap<>();
        Map<String, Long> byMediaType = new HashMap<>();
        for (ProgressState state : ProgressState.values()) {
            byStatus.put(state.name(), 0L);
        }
        for (MediaType type : MediaType.values()) {
            byMediaType.put(type.name(), 0L);
        }
        long total = 0;
        for (var group : libraryEntryRepository.summarizeByUserId(currentUser().getId())) {
            long count = group.getEntryCount();
            total += count;
            byStatus.merge(group.getProgressState().name(), count, Long::sum);
            byMediaType.merge(group.getMediaType().name(), count, Long::sum);
        }
        return new LibrarySummaryResponse(total, byStatus, byMediaType);
    }

    @Transactional(readOnly = true)
    public Page<LibraryEntryDTO> findAll(int page, int size, String title, MediaType mediaType, ProgressState progressState) {
        User user = currentUser();
        String normalizedTitle = title == null ? "" : TitleNormalizer.normalize(title);
        Page<LibraryEntry> entries = libraryEntryRepository.findLibraryEntries(
            user.getId(),
            normalizedTitle,
            mediaType,
            progressState,
            PageRequest.of(page, size)
        );
        Map<Long, MediaDTO> catalog = catalogReadService.toCatalogDtos(entries.stream().map(entry -> entry.getMedia().getId()).toList());
        List<LibraryEntryDTO> content = entries
            .stream()
            .filter(entry -> catalog.containsKey(entry.getMedia().getId()))
            .map(entry -> libraryEntryMapper.toDto(entry, catalog.get(entry.getMedia().getId())))
            .toList();
        return new PageImpl<>(content, entries.getPageable(), entries.getTotalElements());
    }

    @Transactional(readOnly = true)
    public Optional<LibraryEntryDTO> findByMediaId(Long mediaId) {
        return libraryEntryRepository.findByUserIdAndMediaId(currentUser().getId(), mediaId).map(this::toDto);
    }

    @Transactional
    public Optional<Addition> add(Long mediaId) {
        User user = lockCurrentUser();
        // A catalog deletion and all additions for this work use the same parent row lock.
        return mediaRepository.lockCatalogId(mediaId).flatMap(mediaRepository::findById).map(media -> add(user, media));
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public CatalogAddition createOrAdd(LibraryWorkRequest request) {
        if (request.work().coverImage() != null && request.personalCoverImage() != null) {
            throw new LibraryWriteException(Reason.INVALID_INPUT, "Choose either a personal or a shared cover", null);
        }
        byte[] personalCover = request.personalCoverImage() == null ? null : optimizePersonalCover(request.personalCoverImage());
        try {
            return createOrAddInTransaction(request.work(), personalCover);
        } catch (CatalogWriteException exception) {
            if (exception.getReason() != CatalogWriteException.Reason.DUPLICATE) {
                throw exception;
            }
            // A concurrent catalog write won the unique index check. PostgreSQL requires a fresh transaction after the failure.
            return createOrAddInTransaction(request.work(), personalCover);
        }
    }

    private CatalogAddition createOrAddInTransaction(CatalogWorkRequest request, byte[] personalCover) {
        return transactions.execute(status -> {
            User user = lockCurrentUser();
            CatalogWork work = catalogWriteService.findOrCreateForLibrary(request);
            return new CatalogAddition(add(user, work.media(), personalCover), work.created());
        });
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Addition addExternal(
        CatalogWorkRequest request,
        MediaType type,
        ExternalMediaKey key,
        String sourceUrl,
        Instant verifiedAt,
        Map<String, Attribution> provenance,
        ExternalEdition edition,
        byte[] personalCoverImage
    ) {
        byte[] personalCover = personalCoverImage == null ? null : optimizePersonalCover(personalCoverImage);
        // Retry only after rollback, because PostgreSQL aborts a transaction after a uniqueness violation.
        return addExternalWithRetry(request, type, key, sourceUrl, verifiedAt, provenance, edition, personalCover, true, true);
    }

    private Addition addExternalWithRetry(
        CatalogWorkRequest request,
        MediaType type,
        ExternalMediaKey key,
        String sourceUrl,
        Instant verifiedAt,
        Map<String, Attribution> provenance,
        ExternalEdition edition,
        byte[] personalCover,
        boolean retryCatalogIdentity,
        boolean retryExternalIdentity
    ) {
        try {
            return transactions.execute(status -> {
                User user = lockCurrentUser();
                Optional<Media> referenced = externalReferences
                    .findMediaId(key.provider(), key.namespace(), key.externalId())
                    .flatMap(mediaRepository::lockCatalogId)
                    .flatMap(mediaRepository::findById);
                if (referenced.isPresent()) {
                    Media media = referenced.orElseThrow();
                    // This check needs no lock on another work, so competing imports cannot lock the two works in opposite order.
                    if (
                        media.getMediaType() != type ||
                        mediaRepository.existsByNormalizedTitleAndMediaTypeAndReleaseDateAndIdNot(
                            TitleNormalizer.normalize(request.details().getTitle()),
                            type,
                            request.details().getReleaseDate(),
                            media.getId()
                        )
                    ) {
                        throw new ExternalMediaException(ExternalMediaException.Reason.REFERENCE_CONFLICT);
                    }
                    saveExternalEdition(media, edition, verifiedAt, false);
                    return add(user, media, personalCover);
                }
                CatalogWork work = catalogWriteService.findOrCreateForLibrary(request);
                externalReferences.saveAndFlush(
                    new ExternalMediaReference(
                        work.media(),
                        key.provider(),
                        key.namespace(),
                        key.externalId(),
                        key.granularity(),
                        sourceUrl,
                        verifiedAt,
                        work.created() ? provenance : Map.of()
                    )
                );
                saveExternalEdition(work.media(), edition, verifiedAt, work.created());
                return add(user, work.media(), personalCover);
            });
        } catch (CatalogWriteException exception) {
            if (!retryCatalogIdentity || exception.getReason() != CatalogWriteException.Reason.DUPLICATE) {
                throw exception;
            }
            return addExternalWithRetry(
                request,
                type,
                key,
                sourceUrl,
                verifiedAt,
                provenance,
                edition,
                personalCover,
                false,
                retryExternalIdentity
            );
        } catch (DataIntegrityViolationException exception) {
            if (isExternalIdentityCollision(exception)) {
                if (retryExternalIdentity) {
                    return addExternalWithRetry(
                        request,
                        type,
                        key,
                        sourceUrl,
                        verifiedAt,
                        provenance,
                        edition,
                        personalCover,
                        retryCatalogIdentity,
                        false
                    );
                }
                throw new ExternalMediaException(ExternalMediaException.Reason.REFERENCE_CONFLICT);
            }
            throw new LibraryWriteException("Unable to save the external reference", exception);
        }
    }

    private void saveExternalEdition(Media media, ExternalEdition edition, Instant verifiedAt, boolean imported) {
        if (edition == null) {
            return;
        }
        ExternalMediaKey key = edition.key();
        Optional<Long> referenced = externalReferences.findMediaId(key.provider(), key.namespace(), key.externalId());
        if (referenced.isPresent()) {
            if (!referenced.orElseThrow().equals(media.getId())) {
                throw new ExternalMediaException(ExternalMediaException.Reason.REFERENCE_CONFLICT);
            }
            return;
        }
        externalReferences.saveAndFlush(
            new ExternalMediaReference(
                media,
                key.provider(),
                key.namespace(),
                key.externalId(),
                key.granularity(),
                edition.sourceUrl(),
                verifiedAt,
                imported ? edition.provenance() : Map.of()
            )
        );
    }

    public record ExternalEdition(ExternalMediaKey key, String sourceUrl, Map<String, Attribution> provenance) {}

    private static boolean isExternalIdentityCollision(DataIntegrityViolationException exception) {
        for (Throwable cause = exception.getCause(); cause != null; cause = cause.getCause()) {
            if (
                cause instanceof ConstraintViolationException violation &&
                "23505".equals(violation.getSQLState()) &&
                "ux_external_media_identity".equals(violation.getConstraintName())
            ) {
                return true;
            }
        }
        return false;
    }

    @Transactional(readOnly = true)
    public Optional<Cover> findPersonalCover(Long mediaId) {
        return libraryEntryRepository
            .findPersonalCover(currentUser().getId(), mediaId)
            .map(cover ->
                new Cover(
                    cover.getBytes(),
                    "image/jpeg",
                    CatalogCoverService.entityTag(cover.getBytes(), "personal:" + cover.getEntryId() + ":")
                )
            );
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public boolean replacePersonalCover(Long mediaId, byte[] input) {
        byte[] cover = optimizePersonalCover(input);
        return transactions.execute(status -> libraryEntryRepository.replacePersonalCover(currentUser().getId(), mediaId, cover) > 0);
    }

    private byte[] optimizePersonalCover(byte[] input) {
        try {
            return coverImages.optimize(input);
        } catch (IllegalArgumentException exception) {
            throw new LibraryWriteException(Reason.INVALID_INPUT, exception.getMessage(), exception);
        }
    }

    @Transactional
    public boolean clearPersonalCover(Long mediaId) {
        return libraryEntryRepository.clearPersonalCover(currentUser().getId(), mediaId) > 0;
    }

    @Transactional
    public void remove(Long mediaId) {
        try {
            libraryEntryRepository.removeLibraryEntry(currentUser().getId(), mediaId);
        } catch (DataAccessException exception) {
            throw new LibraryWriteException("Unable to remove the work from the library", exception);
        }
    }

    @Transactional
    public Optional<LibraryEntryDTO> updateProgressState(Long mediaId, ProgressState progressState) {
        return updateTracking(mediaId, entry -> entry.setProgressState(progressState)).map(this::toDto);
    }

    @Transactional
    public Optional<LibraryEntryDTO> updateProgress(Long mediaId, LibraryProgressRequest progress) {
        return updateTracking(mediaId, entry -> {
            Integer page = progress.getPage();
            Integer volume = progress.getVolume();
            Integer chapter = progress.getChapter();
            Integer season = progress.getSeason();
            Integer episode = progress.getEpisode();
            if (page == null && volume == null && chapter == null && season == null && episode == null) {
                throw new IllegalArgumentException("A progress position is required");
            }
            entry.updateProgress(page, volume, chapter, season, episode);
        }).map(this::toDto);
    }

    @Transactional
    public boolean clearProgress(Long mediaId) {
        return updateTracking(mediaId, entry -> entry.updateProgress(null, null, null, null, null)).isPresent();
    }

    @Transactional
    public Optional<LibraryEntryDTO> updateRating(Long mediaId, BigDecimal personalRating) {
        return updateTracking(mediaId, entry -> entry.setPersonalRating(personalRating)).map(this::toDto);
    }

    @Transactional
    public boolean clearRating(Long mediaId) {
        return updateTracking(mediaId, entry -> entry.setPersonalRating(null)).isPresent();
    }

    private Optional<LibraryEntry> updateTracking(Long mediaId, Consumer<LibraryEntry> update) {
        return libraryEntryRepository
            .lockByUserIdAndMediaId(currentUser().getId(), mediaId)
            .map(entry -> {
                try {
                    update.accept(entry);
                } catch (IllegalArgumentException exception) {
                    throw new LibraryWriteException(Reason.INVALID_INPUT, exception.getMessage(), exception);
                }
                try {
                    // Flush before the native catalog rating query so it sees the updated personal rating.
                    libraryEntryRepository.flush();
                } catch (DataAccessException exception) {
                    throw new LibraryWriteException("Unable to update tracking in the library", exception);
                }
                return entry;
            });
    }

    private Addition add(User user, Media media) {
        return add(user, media, null);
    }

    private Addition add(User user, Media media, byte[] personalCover) {
        Optional<LibraryEntry> existing = libraryEntryRepository.findByUserIdAndMediaId(user.getId(), media.getId());
        if (existing.isPresent()) {
            return new Addition(toDto(existing.orElseThrow()), false);
        }

        LibraryEntry entry = new LibraryEntry(user, media, ProgressState.TO_CONSUME);
        try {
            libraryEntryRepository.saveAndFlush(entry);
            if (personalCover != null) {
                libraryEntryRepository.replacePersonalCover(user.getId(), media.getId(), personalCover);
            }
        } catch (DataAccessException exception) {
            throw new LibraryWriteException("Unable to add the work to the library", exception);
        }
        return new Addition(toDto(entry), true);
    }

    private LibraryEntryDTO toDto(LibraryEntry entry) {
        MediaDTO catalog = catalogReadService.toCatalogDto(Hibernate.unproxy(entry.getMedia(), Media.class));
        return libraryEntryMapper.toDto(entry, catalog);
    }

    private User currentUser() {
        return SecurityUtils.getCurrentUserLogin().flatMap(userRepository::findOneByLogin).orElseThrow(LibraryService::missingAccount);
    }

    private User lockCurrentUser() {
        return SecurityUtils.getCurrentUserLogin().flatMap(userRepository::lockByLogin).orElseThrow(LibraryService::missingAccount);
    }

    private static BadCredentialsException missingAccount() {
        return new BadCredentialsException("The authenticated account does not exist");
    }

    public record Addition(LibraryEntryDTO entry, boolean created) {}

    public record CatalogAddition(Addition addition, boolean catalogWorkCreated) {}
}
