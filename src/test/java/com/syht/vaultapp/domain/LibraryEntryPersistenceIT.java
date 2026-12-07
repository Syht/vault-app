package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.service.CatalogRatingService;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.util.HashSet;
import org.hibernate.Hibernate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@IntegrationTest
@Transactional
class LibraryEntryPersistenceIT {

    private final EntityManager entityManager;
    private final GenreRepository genreRepository;
    private final LibraryEntryRepository libraryEntryRepository;
    private final MediaRepository mediaRepository;
    private final UserRepository userRepository;
    private final CatalogRatingService catalogRatingService;
    private final JdbcTemplate jdbcTemplate;

    @Autowired
    LibraryEntryPersistenceIT(
        EntityManager entityManager,
        GenreRepository genreRepository,
        LibraryEntryRepository libraryEntryRepository,
        MediaRepository mediaRepository,
        UserRepository userRepository,
        CatalogRatingService catalogRatingService,
        JdbcTemplate jdbcTemplate
    ) {
        this.entityManager = entityManager;
        this.genreRepository = genreRepository;
        this.libraryEntryRepository = libraryEntryRepository;
        this.mediaRepository = mediaRepository;
        this.userRepository = userRepository;
        this.catalogRatingService = catalogRatingService;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Test
    void keepsTwoAccountsIndependentAndRecalculatesTheRatingAfterUpdatesAndDeletion() {
        Manga media = saveMedia("Library entry lifecycle");
        Long mediaId = media.getId();
        Long genreId = genreRepository.findByName(MediaGenre.FANTASY).orElseThrow().getId();
        assertThat(catalogRatingService.findOverallRating(mediaId)).isEmpty();
        User firstUser = saveUser("library-lifecycle-first");
        User secondUser = saveUser("library-lifecycle-second");

        var firstEntry = new LibraryEntry(firstUser, media, ProgressState.IN_PROGRESS);
        firstEntry.updateProgress(null, null, 7, null, null);
        firstEntry.setPersonalRating(new BigDecimal("7.5"));
        var secondEntry = new LibraryEntry(secondUser, media, ProgressState.TO_CONSUME);
        libraryEntryRepository.save(firstEntry);
        libraryEntryRepository.saveAndFlush(secondEntry);
        entityManager.clear();

        firstEntry = libraryEntryRepository.findByUserIdAndMediaId(firstUser.getId(), mediaId).orElseThrow();
        secondEntry = libraryEntryRepository.findByUserIdAndMediaId(secondUser.getId(), mediaId).orElseThrow();
        assertThat(firstEntry.getId()).isNotEqualTo(secondEntry.getId());
        assertThat(firstEntry.getProgressState()).isEqualTo(ProgressState.IN_PROGRESS);
        assertThat(firstEntry.getChapter()).isEqualTo(7);
        assertThat(secondEntry.getProgressState()).isEqualTo(ProgressState.TO_CONSUME);
        assertThat(secondEntry.getChapter()).isNull();
        assertThat(secondEntry.getPersonalRating()).isNull();
        assertThat(catalogRatingService.findOverallRating(mediaId)).contains(new BigDecimal("7.50"));

        secondEntry.setProgressState(ProgressState.DROPPED);
        secondEntry.updateProgress(null, null, 2, null, null);
        secondEntry.setPersonalRating(new BigDecimal("8"));
        libraryEntryRepository.flush();
        entityManager.refresh(secondEntry);
        assertThat(secondEntry.getProgressState()).isEqualTo(ProgressState.DROPPED);
        assertThat(secondEntry.getChapter()).isEqualTo(2);
        assertThat(catalogRatingService.findOverallRating(mediaId)).contains(new BigDecimal("7.75"));
        firstEntry.setPersonalRating(new BigDecimal("10"));
        libraryEntryRepository.flush();
        assertThat(catalogRatingService.findOverallRating(mediaId)).contains(new BigDecimal("9.00"));
        firstEntry.setPersonalRating(null);
        libraryEntryRepository.flush();
        assertThat(catalogRatingService.findOverallRating(mediaId)).contains(new BigDecimal("8.00"));

        libraryEntryRepository.delete(secondEntry);
        libraryEntryRepository.flush();
        entityManager.clear();
        assertThat(libraryEntryRepository.findByUserIdAndMediaId(secondUser.getId(), mediaId)).isEmpty();
        assertThat(libraryEntryRepository.findByUserIdAndMediaId(firstUser.getId(), mediaId)).hasValueSatisfying(remaining -> {
            assertThat(remaining.getProgressState()).isEqualTo(ProgressState.IN_PROGRESS);
            assertThat(remaining.getChapter()).isEqualTo(7);
            assertThat(remaining.getPersonalRating()).isNull();
        });
        assertThat(catalogRatingService.findOverallRating(mediaId)).isEmpty();
        assertThat(mediaRepository.findMangaById(mediaId)).hasValueSatisfying(remaining -> {
            assertThat(remaining.getTitle()).isEqualTo("Library entry lifecycle");
            assertThat(remaining.getGenres()).extracting(Genre::getId).containsExactly(genreId);
        });
        libraryEntryRepository.delete(libraryEntryRepository.findByUserIdAndMediaId(firstUser.getId(), mediaId).orElseThrow());
        libraryEntryRepository.flush();
        entityManager.clear();
        assertThat(mediaRepository.findMangaById(mediaId)).isPresent();
        mediaRepository.deleteById(mediaId);
        mediaRepository.flush();
        entityManager.clear();
        assertThat(mediaRepository.findMangaById(mediaId)).isEmpty();
        assertThat(genreRepository.findById(genreId)).isPresent();
    }

    @Test
    void roundsTheAverageHalfUpAndOnlyUsesRatingsForTheRequestedMedia() {
        Manga media = saveMedia("Rounded rating");
        Manga otherMedia = saveMedia("Unrelated rating");
        User firstUser = saveUser("library-rounding-first");

        saveRatedEntry(firstUser, media, "7.5");
        saveRatedEntry(saveUser("library-rounding-second"), media, "8");
        saveRatedEntry(saveUser("library-rounding-third"), media, "8");
        saveRatedEntry(saveUser("library-rounding-fourth"), media, "9");
        saveRatedEntry(firstUser, otherMedia, "1");
        libraryEntryRepository.flush();

        assertThat(catalogRatingService.findOverallRating(media.getId())).contains(new BigDecimal("8.13"));
        assertThat(catalogRatingService.findOverallRating(otherMedia.getId())).contains(new BigDecimal("1.00"));
    }

    @Test
    void rejectsASecondEntryForTheSameUserAndMedia() {
        User user = saveUser("library-duplicate");
        Manga media = saveMedia("Duplicate library entry");
        libraryEntryRepository.saveAndFlush(new LibraryEntry(user, media, ProgressState.TO_CONSUME));

        assertThatThrownBy(() -> libraryEntryRepository.saveAndFlush(new LibraryEntry(user, media, ProgressState.FINISHED)))
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining("ux_library_entry_user_media");
    }

    @Test
    void refusesToDeleteMediaReferencedByALibraryEntry() {
        Manga media = saveMedia("Referenced library media");
        User user = saveUser("library-media-owner");
        libraryEntryRepository.saveAndFlush(new LibraryEntry(user, media, ProgressState.FINISHED));
        entityManager.clear();

        assertThatThrownBy(() -> {
            mediaRepository.deleteById(media.getId());
            mediaRepository.flush();
        })
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining("fk_library_entry_media");
    }

    @ParameterizedTest
    @CsvSource(
        delimiter = '|',
        value = {
            "personal_rating = 7.25 | ck_library_rating",
            "chapter = 0 | ck_library_position",
            "season = 2 | ck_library_position",
            "page = 1, chapter = 2 | ck_library_position",
            "progress_state = 'READING' | ck_library_progress_state",
        }
    )
    void rejectsInvalidLibraryDataAtTheDatabaseBoundary(String assignment, String constraint) {
        User user = saveUser("library-invalid-sql");
        Manga media = saveMedia("Library database checks");
        LibraryEntry entry = libraryEntryRepository.saveAndFlush(new LibraryEntry(user, media, ProgressState.TO_CONSUME));
        String sql = "UPDATE library_entry SET " + assignment + " WHERE id = ?";

        assertThatThrownBy(() -> jdbcTemplate.update(sql, entry.getId()))
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining(constraint);
    }

    @Test
    void keepsIdentityAndDiagnosticsIndependentOfLazyAssociations() {
        User user = saveUser("library-identity");
        Manga media = saveMedia("Library diagnostics");
        var entry = new LibraryEntry(user, media, ProgressState.TO_CONSUME);
        var entries = new HashSet<LibraryEntry>();
        entries.add(entry);
        assertThat(entry).isNotEqualTo(new LibraryEntry(user, media, ProgressState.TO_CONSUME));
        libraryEntryRepository.saveAndFlush(entry);
        entityManager.clear();

        LibraryEntry proxy = entityManager.getReference(LibraryEntry.class, entry.getId());
        assertThat(Hibernate.isInitialized(proxy)).isFalse();
        assertThat(entries.contains(proxy)).isTrue();
        assertThat(entry.equals(proxy)).isTrue();
        assertThat(proxy.equals(entry)).isTrue();
        assertThat(proxy.hashCode()).isEqualTo(entry.hashCode());
        assertThat(Hibernate.isInitialized(proxy)).isFalse();

        assertThat(proxy.toString()).isEqualTo("LibraryEntry(id=" + entry.getId() + ")");
        assertThat(Hibernate.isInitialized(proxy.getUser())).isFalse();
        assertThat(Hibernate.isInitialized(proxy.getMedia())).isFalse();
    }

    private Manga saveMedia(String title) {
        var media = new Manga();
        media.setTitle(title);
        media.setReleaseState(ReleaseState.COMPLETE);
        media.getGenres().add(genreRepository.findByName(MediaGenre.FANTASY).orElseThrow());
        return mediaRepository.save(media);
    }

    private User saveUser(String login) {
        var user = new User();
        user.setLogin(login);
        user.setCreatedBy("library-persistence-test");
        return userRepository.save(user);
    }

    private void saveRatedEntry(User user, Media media, String rating) {
        var entry = new LibraryEntry(user, media, ProgressState.FINISHED);
        entry.setPersonalRating(new BigDecimal(rating));
        libraryEntryRepository.save(entry);
    }
}
