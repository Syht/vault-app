package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.repository.MediaRepository;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@IntegrationTest
@TestPropertySource(properties = "spring.datasource.hikari.maximum-pool-size=2")
@Transactional
class MediaCatalogPersistenceIT {

    private static final LocalDate RELEASE_DATE = LocalDate.of(2020, 5, 1);

    private final MediaRepository mediaRepository;
    private final EntityManager entityManager;
    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactions;

    @Autowired
    MediaCatalogPersistenceIT(
        MediaRepository mediaRepository,
        EntityManager entityManager,
        JdbcTemplate jdbcTemplate,
        PlatformTransactionManager transactionManager
    ) {
        this.mediaRepository = mediaRepository;
        this.entityManager = entityManager;
        this.jdbcTemplate = jdbcTemplate;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    @ParameterizedTest
    @EnumSource(MediaEqualityCharacterizationTest.MediaType.class)
    void persistsTheExplicitDiscriminatorForEveryConcreteType(MediaEqualityCharacterizationTest.MediaType fixtureType) {
        Media source = fixtureType.create("Discriminator and normalized title " + fixtureType.name());
        source.setReleaseState(ReleaseState.HIATUS);
        MediaType expectedType = MediaType.valueOf(fixtureType.name());
        assertThat(source.getMediaType()).isEqualTo(expectedType);
        mediaRepository.saveAndFlush(source);
        Long id = source.getId();
        entityManager.clear();

        Media reloaded = mediaRepository.findById(id).orElseThrow();
        assertThat(reloaded).isExactlyInstanceOf(source.getClass());
        assertThat(reloaded.getMediaType()).isEqualTo(expectedType);
        assertThat(reloaded.getReleaseState()).isEqualTo(ReleaseState.HIATUS);
        assertThat(reloaded.getNormalizedTitle()).isEqualTo(Media.normalizeTitle(source.getTitle()));
        assertThat(jdbcTemplate.queryForObject("SELECT media_type FROM media WHERE id = ?", String.class, id)).isEqualTo(
            expectedType.name()
        );
    }

    @Test
    void acceptsTheSameTitleWithDifferentMediaTypesOrReleaseDates() {
        String title = "Separate catalog identities";
        var book = new Book();
        book.setTitle(title);
        book.setReleaseState(ReleaseState.UPCOMING);

        mediaRepository.save(manga(title, null));
        mediaRepository.save(manga(title, RELEASE_DATE));
        mediaRepository.save(manga(title, RELEASE_DATE.plusYears(1)));
        mediaRepository.saveAndFlush(book);
        entityManager.clear();

        assertThat(mediaRepository.findByTitleContainingIgnoreCase(title)).hasSize(4);
    }

    @Test
    void persistsANormalizedKeyLongerThanTheMaximumLengthDisplayTitle() {
        String title = "\u0130".repeat(255);
        Manga media = mediaRepository.saveAndFlush(manga(title, null));
        Long id = media.getId();
        entityManager.clear();

        Media reloaded = mediaRepository.findById(id).orElseThrow();
        assertThat(reloaded.getTitle()).isEqualTo(title);
        assertThat(reloaded.getNormalizedTitle()).isEqualTo("i\u0307".repeat(255));
    }

    @ParameterizedTest
    @EnumSource(ReleaseDateCase.class)
    void rejectsDuplicateCatalogKeysUsingTheIndexForTheReleaseDate(ReleaseDateCase release) {
        mediaRepository.saveAndFlush(manga("\u00C9dition originale", release.date));

        assertThatThrownBy(() -> mediaRepository.saveAndFlush(manga("\tE\u0301DITION\u00A0  ORIGINALE\n", release.date)))
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining(release.constraint);
    }

    @ParameterizedTest
    @EnumSource(ReleaseDateCase.class)
    void rejectsRetitlingAnExistingMediaToADuplicateKey(ReleaseDateCase release) {
        mediaRepository.saveAndFlush(manga("Catalog update target", release.date));
        Manga editable = mediaRepository.saveAndFlush(manga("Catalog update source", release.date));
        editable.setTitle("CATALOG   UPDATE TARGET ");

        assertThatThrownBy(mediaRepository::flush)
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining(release.constraint);
    }

    @ParameterizedTest
    @EnumSource(ReleaseDateCase.class)
    void rejectsAReleaseDateChangeThatWouldDuplicateAnExistingMedia(ReleaseDateCase release) {
        mediaRepository.saveAndFlush(manga("Catalog date update", release.date));
        LocalDate distinctDate = release.date == null ? RELEASE_DATE : null;
        Manga editable = mediaRepository.saveAndFlush(manga("Catalog date update", distinctDate));
        editable.setReleaseDate(release.date);

        assertThatThrownBy(mediaRepository::flush)
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining(release.constraint);
    }

    @ParameterizedTest
    @EnumSource(ReleaseDateCase.class)
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @Timeout(30)
    void permitsOnlyOneCommitForConcurrentInsertionsOfTheSameKey(ReleaseDateCase release) throws Exception {
        String testKey = UUID.randomUUID().toString();
        CountDownLatch writersReady = new CountDownLatch(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var firstWriter = executor.submit(() -> tryInsert("Concurrent title " + testKey, release, writersReady));
            var secondWriter = executor.submit(() -> tryInsert("  CONCURRENT\u00A0   TITLE " + testKey, release, writersReady));

            assertThat(
                new boolean[] { firstWriter.get(10, TimeUnit.SECONDS), secondWriter.get(10, TimeUnit.SECONDS) }
            ).containsExactlyInAnyOrder(true, false);
            assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
        } finally {
            mediaRepository.deleteAll(mediaRepository.findByTitleContainingIgnoreCase(testKey));
        }
    }

    private boolean tryInsert(String title, ReleaseDateCase release, CountDownLatch writersReady) {
        try {
            transactions.executeWithoutResult(status -> {
                jdbcTemplate.queryForObject("SELECT 1", Integer.class);
                writersReady.countDown();
                awaitWriters(writersReady);
                mediaRepository.saveAndFlush(manga(title, release.date));
            });
            return true;
        } catch (DataIntegrityViolationException duplicate) {
            assertThat(duplicate).hasMessageContaining(release.constraint);
            return false;
        }
    }

    private static void awaitWriters(CountDownLatch writersReady) {
        try {
            assertThat(writersReady.await(5, TimeUnit.SECONDS)).as("Both database transactions started").isTrue();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for concurrent catalog inserts", interrupted);
        }
    }

    private static Manga manga(String title, LocalDate releaseDate) {
        var manga = new Manga();
        manga.setTitle(title);
        manga.setReleaseState(ReleaseState.COMPLETE);
        manga.setReleaseDate(releaseDate);
        return manga;
    }

    private enum ReleaseDateCase {
        KNOWN(RELEASE_DATE, "ux_media_known_release"),
        UNKNOWN(null, "ux_media_unknown_release");

        private final LocalDate date;
        private final String constraint;

        ReleaseDateCase(LocalDate date, String constraint) {
            this.date = date;
            this.constraint = constraint;
        }
    }
}
