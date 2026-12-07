package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.MediaEqualityCharacterizationTest.MediaType;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.service.mapper.MediaMapper;
import jakarta.persistence.EntityManager;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import org.hibernate.Hibernate;
import org.hibernate.SessionFactory;
import org.hibernate.proxy.HibernateProxy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@IntegrationTest
@TestPropertySource(
    properties = { "spring.jpa.properties.hibernate.generate_statistics=true", "spring.jpa.properties.hibernate.jpa.compliance.proxy=true" }
)
@Transactional
class MediaPersistenceCharacterizationIT {

    private final EntityManager entityManager;
    private final GenreRepository genreRepository;
    private final MediaMapper mediaMapper;

    @Autowired
    MediaPersistenceCharacterizationIT(EntityManager entityManager, GenreRepository genreRepository, MediaMapper mediaMapper) {
        this.entityManager = entityManager;
        this.genreRepository = genreRepository;
        this.mediaMapper = mediaMapper;
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void comparesAnyProxyOfTheSameMediaWithoutInitializingIt(MediaType type) {
        Media media = type.create("Hibernate equality contract");
        media.setReleaseState(ReleaseState.COMPLETE);
        media.getGenres().add(genreRepository.findByName(MediaGenre.FANTASY).orElseThrow());
        var beforePersist = new LinkedHashSet<Media>();
        beforePersist.add(media);
        int transientHash = media.hashCode();
        entityManager.persist(media);
        entityManager.flush();
        assertThat(beforePersist.contains(media)).isTrue();
        assertThat(media.hashCode()).isEqualTo(transientHash);
        Long id = media.getId();
        Class<? extends Media> concreteType = media.getClass();
        entityManager.clear();

        Media detached = entityManager.find(concreteType, id);
        var lazyGenres = detached.getGenres();
        entityManager.clear();

        Media concreteProxy = entityManager.getReference(concreteType, id);
        assertUninitializedProxy(concreteProxy);
        assertNoSql(() -> assertSameIdentity(detached, concreteProxy));
        assertUninitializedProxy(concreteProxy);
        entityManager.clear();

        Media rootProxy = entityManager.getReference(Media.class, id);
        assertUninitializedProxy(rootProxy);
        assertNoSql(() -> {
            assertSameIdentity(detached, rootProxy);
            assertSameIdentity(concreteProxy, rootProxy);
        });
        assertUninitializedProxy(concreteProxy);
        assertUninitializedProxy(rootProxy);

        entityManager.clear();
        assertNoSql(() -> assertSameIdentity(concreteProxy, rootProxy));
        assertUninitializedProxy(concreteProxy);
        assertUninitializedProxy(rootProxy);
        assertThat(Hibernate.isInitialized(lazyGenres)).isFalse();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void comparesEntitiesAndDetachedProxiesFromDistinctPersistenceContextsWithoutSql() {
        var factory = entityManager.getEntityManagerFactory();
        Manga entity;
        Long id;
        try (var first = factory.createEntityManager()) {
            id = first
                .createQuery("select m.id from Manga m join m.genres g where g.name = :genre order by m.id", Long.class)
                .setParameter("genre", MediaGenre.FANTASY)
                .setMaxResults(1)
                .getSingleResult();
            entity = first.find(Manga.class, id);
            assertThat(first.contains(entity)).isTrue();
        }
        var lazyGenres = entity.getGenres();

        // Test profiles only supply one pooled connection. Use distinct sessions sequentially.
        Manga detachedConcrete;
        Media detachedRoot;
        try (var second = factory.createEntityManager()) {
            Manga separatelyLoaded = second.find(Manga.class, id);
            var separatelyLoadedGenres = separatelyLoaded.getGenres();
            assertThat(separatelyLoaded).isNotSameAs(entity);
            assertThat(second.contains(separatelyLoaded)).isTrue();
            assertNoSql(() -> assertSameIdentity(entity, separatelyLoaded));
            assertThat(Hibernate.isInitialized(separatelyLoadedGenres)).isFalse();

            second.clear();
            detachedConcrete = second.getReference(Manga.class, id);
            assertThat(second.contains(entity)).isFalse();
            assertThat(second.contains(detachedConcrete)).isTrue();
            assertUninitializedProxy(detachedConcrete);
            assertNoSql(() -> assertSameIdentity(entity, detachedConcrete));

            second.clear();
            detachedRoot = second.getReference(Media.class, id);
        }

        assertNoSql(() -> {
            assertSameIdentity(entity, detachedConcrete);
            assertSameIdentity(entity, detachedRoot);
            assertSameIdentity(detachedConcrete, detachedRoot);
        });
        assertUninitializedProxy(detachedConcrete);
        assertUninitializedProxy(detachedRoot);
        assertThat(Hibernate.isInitialized(lazyGenres)).isFalse();
    }

    @Test
    void comparesAttachedAndDetachedGenreProxiesWithoutSql() {
        Genre genre = genreRepository.findByName(MediaGenre.FANTASY).orElseThrow();
        Long id = genre.getId();
        entityManager.clear();

        Genre detachedProxy = entityManager.getReference(Genre.class, id);
        assertUninitializedProxy(detachedProxy);
        assertNoSql(() -> assertSameIdentity(genre, detachedProxy));
        entityManager.clear();

        Genre attachedProxy = entityManager.getReference(Genre.class, id);
        assertUninitializedProxy(attachedProxy);
        assertNoSql(() -> {
            assertSameIdentity(genre, attachedProxy);
            assertSameIdentity(detachedProxy, attachedProxy);
        });
        entityManager.clear();

        assertNoSql(() -> assertSameIdentity(detachedProxy, attachedProxy));
        assertUninitializedProxy(detachedProxy);
        assertUninitializedProxy(attachedProxy);
    }

    @Test
    void diagnosticsDoNotInitializeGenresOnAnEntityOrAnAttachedProxy() {
        var media = new Manga();
        media.setTitle("Hibernate diagnostics characterization");
        media.setReleaseState(ReleaseState.COMPLETE);
        media.getGenres().add(genreRepository.findByName(MediaGenre.FANTASY).orElseThrow());
        entityManager.persist(media);
        entityManager.flush();
        Long id = media.getId();
        entityManager.clear();

        Manga entity = entityManager.find(Manga.class, id);
        var lazyGenres = entity.getGenres();
        assertThat(Hibernate.isInitialized(lazyGenres)).isFalse();

        String expected = "Manga(super=Media(id=" + id + "))";
        assertThat(entity.toString()).isEqualTo(expected);
        assertThat(Hibernate.isInitialized(lazyGenres)).isFalse();

        entityManager.detach(entity);
        assertThat(entity.toString()).isEqualTo(expected);
        assertThat(Hibernate.isInitialized(lazyGenres)).isFalse();

        Manga proxy = entityManager.getReference(Manga.class, id);
        assertThat(proxy).isInstanceOf(HibernateProxy.class);
        assertThat(Hibernate.isInitialized(proxy)).isFalse();

        assertThat(proxy.toString()).isEqualTo(expected);
        // Dispatch to the entity may initialize the proxy. Its lazy association must stay untouched.
        assertThat(Hibernate.isInitialized(proxy)).isTrue();
        assertThat(Hibernate.isInitialized(proxy.getGenres())).isFalse();
    }

    @Test
    void mapperCascadeAndMixedUpdatesKeepGenreMembershipAndUniqueLinks() {
        MediaGenre existingName = MediaGenre.FANTASY;
        MediaGenre absentAtCreation = MediaGenre.HORROR;
        MediaGenre absentAtUpdate = MediaGenre.HISTORICAL;
        Long existingId = genreRepository.findByName(existingName).orElseThrow().getId();
        removeSeededGenre(absentAtCreation);
        removeSeededGenre(absentAtUpdate);

        var dto = MangaDTO.builder()
            .title("Genre persistence contract")
            .releaseState(ReleaseState.COMPLETE)
            .genres(new LinkedHashSet<>(List.of(existingName, absentAtCreation)))
            .build();
        Manga media = mediaMapper.toEntity(dto, genreRepository);
        var mappedGenres = media.getGenres();
        assertThat(mappedGenres).isInstanceOf(LinkedHashSet.class);
        Genre created = mappedGenres.stream().filter(genre -> genre.getName() == absentAtCreation).findFirst().orElseThrow();
        assertThat(created.getId()).isNull();
        assertThat(mappedGenres.contains(created)).isTrue();
        assertThat(mappedGenres.remove(created)).isTrue();
        assertThat(mappedGenres.add(created)).isTrue();

        int transientHash = created.hashCode();
        entityManager.persist(media);
        entityManager.flush();
        Long mediaId = media.getId();
        Long createdId = created.getId();
        assertThat(createdId).isNotNull();
        assertThat(created.hashCode()).isEqualTo(transientHash);
        assertThat(mappedGenres.contains(created)).isTrue();
        assertThat(mappedGenres.remove(created)).isTrue();
        assertThat(mappedGenres.add(created)).isTrue();

        entityManager.clear();
        Manga reloaded = entityManager.find(Manga.class, mediaId);
        assertThat(mediaMapper.toDto(reloaded).getGenres()).containsExactlyInAnyOrder(existingName, absentAtCreation);
        assertGenreLinks(mediaId, existingId, createdId);
        assertThat(reloaded.getGenres().contains(genreRepository.findByName(absentAtCreation).orElseThrow())).isTrue();

        dto.setId(mediaId.intValue());
        dto.setTitle("Same genres update");
        entityManager.merge(mediaMapper.toEntity(dto, genreRepository));
        entityManager.flush();
        entityManager.clear();

        Manga afterUpdate = entityManager.find(Manga.class, mediaId);
        assertThat(afterUpdate.getTitle()).isEqualTo("Same genres update");
        assertThat(mediaMapper.toDto(afterUpdate).getGenres()).containsExactlyInAnyOrder(existingName, absentAtCreation);
        assertGenreLinks(mediaId, existingId, createdId);

        dto.setTitle("Mixed genres update");
        dto.setGenres(new LinkedHashSet<>(List.of(existingName, absentAtCreation, absentAtUpdate)));
        Manga mixedUpdate = mediaMapper.toEntity(dto, genreRepository);
        assertThat(mixedUpdate.getGenres()).anySatisfy(genre -> {
            assertThat(genre.getName()).isEqualTo(absentAtUpdate);
            assertThat(genre.getId()).isNull();
        });
        entityManager.merge(mixedUpdate);
        entityManager.flush();
        entityManager.clear();

        Manga afterMixedUpdate = entityManager.find(Manga.class, mediaId);
        assertThat(afterMixedUpdate.getTitle()).isEqualTo("Mixed genres update");
        assertThat(mediaMapper.toDto(afterMixedUpdate).getGenres()).containsExactlyInAnyOrder(
            existingName,
            absentAtCreation,
            absentAtUpdate
        );
        Long addedId = genreRepository.findByName(absentAtUpdate).orElseThrow().getId();
        assertGenreLinks(mediaId, existingId, createdId, addedId);
    }

    private void removeSeededGenre(MediaGenre name) {
        // All enum values are seeded. Make one name absent only within this rolled-back transaction.
        Genre seeded = genreRepository.findByName(name).orElseThrow();
        entityManager.createNativeQuery("DELETE FROM media_genre WHERE genre_id = :id").setParameter("id", seeded.getId()).executeUpdate();
        entityManager.remove(seeded);
        entityManager.flush();
        assertThat(genreRepository.findByName(name)).isEmpty();
    }

    private void assertGenreLinks(Long mediaId, Long... genreIds) {
        List<?> links = entityManager
            .createNativeQuery("SELECT genre_id FROM media_genre WHERE media_id = :id", Long.class)
            .setParameter("id", mediaId)
            .getResultList();
        assertThat(links.stream().map(Number.class::cast).map(Number::longValue)).containsExactlyInAnyOrder(genreIds);
    }

    private void assertNoSql(Runnable checks) {
        var statistics = entityManager.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        assertThat(statistics.isStatisticsEnabled()).isTrue();
        long queriesBefore = statistics.getPrepareStatementCount();

        checks.run();

        assertThat(statistics.getPrepareStatementCount()).isEqualTo(queriesBefore);
    }

    private static void assertUninitializedProxy(Object proxy) {
        assertThat(proxy).isInstanceOf(HibernateProxy.class);
        assertThat(Hibernate.isInitialized(proxy)).isFalse();
    }

    private static <T> void assertSameIdentity(T entity, T peer) {
        assertThat(entity.equals(peer)).isTrue();
        assertThat(peer.equals(entity)).isTrue();
        assertThat(peer.hashCode()).isEqualTo(entity.hashCode());
        var storedEntity = new HashSet<T>();
        storedEntity.add(entity);
        var storedPeer = new HashMap<T, String>();
        storedPeer.put(peer, "value");
        assertThat(storedEntity.contains(peer)).isTrue();
        assertThat(storedPeer.get(entity)).isEqualTo("value");
    }
}
