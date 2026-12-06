package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.syht.vaultapp.api.model.MediaGenre;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class MediaEqualityCharacterizationTest {

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void transientMediaOnlyEqualsItself(MediaType type) {
        Media first = type.create("Same title");
        Media second = type.create("Same title");

        assertThat(first.equals(first)).isTrue();
        assertThat(first.equals(null)).isFalse();
        assertThat(first.equals(first.getTitle())).isFalse();
        assertThat(first.equals(second)).isFalse();
        assertThat(second.equals(first)).isFalse();

        second.setId(42L);
        assertThat(first.equals(second)).isFalse();
        assertThat(second.equals(first)).isFalse();
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void comparesAnyMediaSubtypeByItsNonNullId(MediaType type) {
        Media media = type.create("Original");
        media.setId(42L);
        media.setCoverImage(new byte[] { 1, 2 });
        media.getGenres().add(Genre.builder().name(MediaGenre.FANTASY).build());
        type.changeSubtypeField.accept(media);

        for (MediaType otherType : MediaType.values()) {
            Media sameId = otherType.create("Different");
            sameId.setId(42L);
            assertThat(media.equals(sameId)).isTrue();
            assertThat(sameId.equals(media)).isTrue();
            assertThat(sameId.hashCode()).isEqualTo(media.hashCode());

            sameId.setId(43L);
            assertThat(media.equals(sameId)).isFalse();
            assertThat(sameId.equals(media)).isFalse();
            assertThat(sameId.hashCode()).isEqualTo(media.hashCode());
        }

        Genre differentFamily = new Genre(42L, MediaGenre.FANTASY);
        assertThat(media.equals(differentFamily)).isFalse();
        assertThat(differentFamily.equals(media)).isFalse();
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void keepsHashCollectionMembershipWhenIdAndValuesChange(MediaType type) {
        Media media = type.create("Original title");
        var set = new HashSet<Media>();
        var orderedSet = new LinkedHashSet<Media>();
        var map = new HashMap<Media, String>();
        set.add(media);
        orderedSet.add(media);
        map.put(media, "value");
        int transientHash = media.hashCode();

        media.setId(42L);
        media.setTitle("Edited title");
        media.setCoverImage(new byte[] { 5, 6 });
        media.getGenres().add(Genre.builder().name(MediaGenre.FANTASY).build());
        type.changeSubtypeField.accept(media);

        Media equivalent = new Manga();
        equivalent.setId(media.getId());
        assertThat(media.hashCode()).isEqualTo(transientHash);
        assertThat(set.contains(media)).isTrue();
        assertThat(orderedSet.contains(media)).isTrue();
        assertThat(map.get(media)).isEqualTo("value");
        assertThat(set.remove(equivalent)).isTrue();
        assertThat(orderedSet.remove(equivalent)).isTrue();
        assertThat(map.remove(equivalent)).isEqualTo("value");
    }

    @Test
    void genreEqualityUsesOnlyItsNonNullIdAndKeepsHashMembership() {
        Genre first = Genre.builder().name(MediaGenre.FANTASY).build();
        Genre second = new Genre(null, MediaGenre.FANTASY);
        var set = new LinkedHashSet<Genre>();
        var map = new HashMap<Genre, String>();
        set.add(first);
        set.add(second);
        map.put(first, "value");
        int transientHash = first.hashCode();

        assertThat(first.equals(first)).isTrue();
        assertThat(first.equals(null)).isFalse();
        assertThat(first.equals(second)).isFalse();
        assertThat(second.equals(first)).isFalse();
        assertThat(set).hasSize(2);

        first.setId(42L);
        assertThat(first.equals(second)).isFalse();
        assertThat(second.equals(first)).isFalse();
        second.setId(43L);
        assertThat(first.equals(second)).isFalse();
        assertThat(second.hashCode()).isEqualTo(transientHash);

        Genre sameId = new Genre(42L, MediaGenre.HORROR);
        first.setName(MediaGenre.HISTORICAL);
        assertThat(first.equals(sameId)).isTrue();
        assertThat(sameId.equals(first)).isTrue();
        assertThat(first.hashCode()).isEqualTo(transientHash);
        assertThat(sameId.hashCode()).isEqualTo(first.hashCode());
        assertThat(set.contains(first)).isTrue();
        assertThat(set.remove(sameId)).isTrue();
        assertThat(map.remove(sameId)).isEqualTo("value");
        assertThat(set).containsExactly(second);
    }

    enum MediaType {
        ANIME(Anime::new, media -> ((Anime) media).setStudio("Studio")),
        BOOK(Book::new, media -> ((Book) media).setAuthor("Author")),
        COMICS(Comics::new, media -> ((Comics) media).setPublisher("Publisher")),
        FILM(Film::new, media -> ((Film) media).setDirector("Director")),
        MANGA(Manga::new, media -> ((Manga) media).setMangaka("Mangaka")),
        SERIES(Series::new, media -> ((Series) media).setShowrunner("Showrunner"));

        private final Supplier<Media> factory;
        private final Consumer<Media> changeSubtypeField;

        MediaType(Supplier<Media> factory, Consumer<Media> changeSubtypeField) {
            this.factory = factory;
            this.changeSubtypeField = changeSubtypeField;
        }

        Media create(String title) {
            Media media = factory.get();
            media.setTitle(title);
            return media;
        }
    }
}
