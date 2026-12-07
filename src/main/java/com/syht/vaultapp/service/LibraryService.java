package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.LibraryEntryDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.SecurityUtils;
import com.syht.vaultapp.service.CatalogWriteService.CatalogWork;
import com.syht.vaultapp.service.mapper.LibraryEntryMapper;
import com.syht.vaultapp.service.mapper.MediaMapper;
import com.syht.vaultapp.shared.TitleNormalizer;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.springframework.dao.DataAccessException;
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
    private final MediaRepository mediaRepository;
    private final UserRepository userRepository;
    private final CatalogReadService catalogReadService;
    private final CatalogWriteService catalogWriteService;
    private final LibraryEntryMapper libraryEntryMapper;
    private final MediaMapper mediaMapper;
    private final TransactionTemplate transactions;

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
        return libraryEntryRepository.findByUserIdAndMediaId(currentUser().getId(), mediaId).map(entry -> toDto(entry, entry.getMedia()));
    }

    @Transactional
    public Optional<Addition> add(Long mediaId) {
        User user = lockCurrentUser();
        // A catalog deletion and all additions for this work use the same parent row lock.
        return mediaRepository.lockCatalogId(mediaId).flatMap(mediaRepository::findById).map(media -> add(user, media));
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public CatalogAddition createOrAdd(MediaDTO request) {
        try {
            return createOrAddInTransaction(request);
        } catch (CatalogWriteException exception) {
            if (exception.getReason() != CatalogWriteException.Reason.DUPLICATE) {
                throw exception;
            }
            // A concurrent catalog write won the unique index check. PostgreSQL requires a fresh transaction after the failure.
            return createOrAddInTransaction(request);
        }
    }

    private CatalogAddition createOrAddInTransaction(MediaDTO request) {
        return transactions.execute(status -> {
            User user = lockCurrentUser();
            CatalogWork work = catalogWriteService.findOrCreateForLibrary(request);
            return new CatalogAddition(add(user, work.media()), work.created());
        });
    }

    @Transactional
    public void remove(Long mediaId) {
        try {
            libraryEntryRepository.removeLibraryEntry(currentUser().getId(), mediaId);
        } catch (DataAccessException exception) {
            throw new LibraryWriteException("Unable to remove the work from the library", exception);
        }
    }

    private Addition add(User user, Media media) {
        Optional<LibraryEntry> existing = libraryEntryRepository.findByUserIdAndMediaId(user.getId(), media.getId());
        if (existing.isPresent()) {
            return new Addition(toDto(existing.orElseThrow(), media), false);
        }

        LibraryEntry entry = new LibraryEntry(user, media, ProgressState.TO_CONSUME);
        try {
            libraryEntryRepository.saveAndFlush(entry);
        } catch (DataAccessException exception) {
            throw new LibraryWriteException("Unable to add the work to the library", exception);
        }
        return new Addition(toDto(entry, media), true);
    }

    private LibraryEntryDTO toDto(LibraryEntry entry, Media media) {
        MediaDTO catalog = catalogReadService.toCatalogDto(Hibernate.unproxy(media, Media.class), mediaMapper::toDto);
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
