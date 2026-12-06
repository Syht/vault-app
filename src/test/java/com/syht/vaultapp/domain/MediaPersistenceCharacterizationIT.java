package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.domain.MediaEqualityCharacterizationTest.MediaType;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.service.mapper.MediaMapper;
import jakarta.persistence.EntityManager;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import org.hibernate.Hibernate;
import org.hibernate.LazyInitializationException;
import org.hibernate.proxy.HibernateProxy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@IntegrationTest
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
    void comparesInitializedDetachedEntityAgainstConcreteAndBaseProxies(MediaType type) {
        Media media = type.create("Hibernate equality characterization");
        entityManager.persist(media);
        entityManager.flush();
        Long id = media.getId();
        Class<? extends Media> concreteType = media.getClass();
        entityManager.clear();

        Media detached = entityManager.find(concreteType, id);
        Hibernate.initialize(detached.getGenres());
        entityManager.clear();

        Media concreteProxy = entityManager.getReference(concreteType, id);
        assertThat(concreteProxy).isInstanceOf(HibernateProxy.class);
        assertThat(Hibernate.isInitialized(concreteProxy)).isFalse();
        assertThat(detached.equals(concreteProxy)).isTrue();
        assertThat(concreteProxy.equals(detached)).isTrue();
        assertThat(detached.hashCode()).isEqualTo(concreteProxy.hashCode());
        assertThat(Hibernate.isInitialized(concreteProxy)).isTrue();
        entityManager.clear();

        Media baseProxy = entityManager.getReference(Media.class, id);
        assertThat(baseProxy).isInstanceOf(HibernateProxy.class);
        assertThat(Hibernate.isInitialized(baseProxy)).isFalse();

        // Characterization for R5.2: the proxy direction determines the equals result.
        assertThat(detached.equals(baseProxy)).isFalse();
        assertThat(Hibernate.isInitialized(baseProxy)).isFalse();
        assertThat(baseProxy.equals(detached)).isTrue();
        assertThat(Hibernate.isInitialized(baseProxy)).isTrue();
        assertThat(baseProxy.hashCode()).isEqualTo(detached.hashCode());

        var storedEntity = new HashSet<Media>();
        storedEntity.add(detached);
        var storedProxy = new HashMap<Media, String>();
        storedProxy.put(baseProxy, "value");
        assertThat(storedEntity.contains(baseProxy)).isTrue();
        assertThat(storedProxy.containsKey(detached)).isFalse();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void comparesAcrossPersistenceContextsAndCharacterizesDetachedUninitializedProxies() {
        var factory = entityManager.getEntityManagerFactory();
        Manga entity;
        Manga detachedConcrete;
        Media detachedBase;
        Long id;
        try (var first = factory.createEntityManager()) {
            id = first
                .createQuery("select m.id from Manga m join m.genres g where g.name = :genre order by m.id", Long.class)
                .setParameter("genre", MediaGenre.FANTASY)
                .setMaxResults(1)
                .getSingleResult();
            entity = first.find(Manga.class, id);
            Hibernate.initialize(entity.getGenres());
            assertThat(first.contains(entity)).isTrue();
        }

        // Test profiles only supply one pooled connection. Use distinct sessions sequentially.
        try (var second = factory.createEntityManager()) {
            Manga attached = second.getReference(Manga.class, id);
            assertThat(second.contains(entity)).isFalse();
            assertThat(second.contains(attached)).isTrue();
            assertThat(Hibernate.isInitialized(attached)).isFalse();
            assertThat(entity.equals(attached)).isTrue();
            assertThat(attached.equals(entity)).isTrue();

            second.clear();
            detachedConcrete = second.getReference(Manga.class, id);
            second.detach(detachedConcrete);
            detachedBase = second.getReference(Media.class, id);
        }

        // Characterization for R5.2: equals is not safe for all detached Hibernate proxies.
        assertThat(Hibernate.isInitialized(detachedConcrete)).isFalse();
        assertThat(Hibernate.isInitialized(detachedBase)).isFalse();
        assertThatThrownBy(() -> entity.equals(detachedConcrete)).isInstanceOf(LazyInitializationException.class);
        assertThatThrownBy(() -> detachedConcrete.equals(entity)).isInstanceOf(LazyInitializationException.class);
        assertThat(entity.equals(detachedBase)).isFalse();
        assertThatThrownBy(() -> detachedBase.equals(entity)).isInstanceOf(LazyInitializationException.class);
    }

    @Test
    void diagnosticsDoNotInitializeGenresOnAnEntityOrAnAttachedProxy() {
        var media = new Manga();
        media.setTitle("Hibernate diagnostics characterization");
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
    void mapperCascadePreservesGenreRowsDespiteTheTransientHashChange() {
        MediaGenre existingName = MediaGenre.FANTASY;
        MediaGenre absentName = MediaGenre.HORROR;
        Genre existing = genreRepository.findByName(existingName).orElseThrow();
        Long existingId = existing.getId();

        // All enum values are seeded. Make one name absent only within this rolled-back transaction.
        Genre seeded = genreRepository.findByName(absentName).orElseThrow();
        entityManager.createNativeQuery("DELETE FROM media_genre WHERE genre_id = :id").setParameter("id", seeded.getId()).executeUpdate();
        entityManager.remove(seeded);
        entityManager.flush();
        assertThat(genreRepository.findByName(absentName)).isEmpty();

        var dto = MangaDTO.builder()
            .title("Genre persistence characterization")
            .genres(new LinkedHashSet<>(List.of(existingName, absentName)))
            .build();
        Manga media = mediaMapper.toEntity(dto, genreRepository);
        assertThat(media.getGenres()).isInstanceOf(LinkedHashSet.class);
        var mappedGenres = media.getGenres();
        Genre created = mappedGenres.stream().filter(genre -> genre.getName() == absentName).findFirst().orElseThrow();
        assertThat(created.getId()).isNull();
        assertThat(mappedGenres.contains(created)).isTrue();
        assertThat(mappedGenres.remove(created)).isTrue();
        assertThat(mappedGenres.add(created)).isTrue();

        entityManager.persist(media);
        entityManager.flush();
        Long mediaId = media.getId();
        Long createdId = created.getId();
        assertThat(createdId).isNotNull();

        // Characterization for R5.2: cascade assigns an ID to an element already in LinkedHashSet.
        assertThat(mappedGenres.contains(created)).isFalse();
        assertThat(mappedGenres.remove(created)).isFalse();
        assertThat(mappedGenres).hasSize(2);

        entityManager.clear();
        Manga reloaded = entityManager.find(Manga.class, mediaId);
        assertThat(mediaMapper.toDto(reloaded).getGenres()).containsExactlyInAnyOrder(existingName, absentName);
        assertThat(reloaded.getGenres().stream().map(Genre::getId)).containsExactlyInAnyOrder(existingId, createdId);
        assertThat(reloaded.getGenres().contains(genreRepository.findByName(absentName).orElseThrow())).isTrue();

        dto.setId(mediaId.intValue());
        dto.setTitle("Genre persistence characterization updated");
        Manga updated = mediaMapper.toEntity(dto, genreRepository);
        entityManager.merge(updated);
        entityManager.flush();
        entityManager.clear();

        Manga afterUpdate = entityManager.find(Manga.class, mediaId);
        assertThat(afterUpdate.getTitle()).isEqualTo("Genre persistence characterization updated");
        assertThat(mediaMapper.toDto(afterUpdate).getGenres()).containsExactlyInAnyOrder(existingName, absentName);
        assertThat(afterUpdate.getGenres().stream().map(Genre::getId)).containsExactlyInAnyOrder(existingId, createdId);
    }
}
