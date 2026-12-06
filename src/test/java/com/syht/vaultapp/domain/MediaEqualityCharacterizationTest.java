package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.syht.vaultapp.api.model.MediaGenre;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class MediaEqualityCharacterizationTest {

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void comparesSameTypeByValueIncludingArraysAndSubtypeFields(MediaType type) {
        Media first = type.create("Same title");
        Media second = type.create("Same title");
        first.setCoverImage(new byte[] { 1, 2 });
        second.setCoverImage(new byte[] { 1, 2 });
        first.getGenres().add(Genre.builder().name(MediaGenre.FANTASY).build());
        second.getGenres().add(Genre.builder().name(MediaGenre.FANTASY).build());

        // Characterization for R5.2: even distinct transient entities can be considered equal.
        assertThat(first.equals(second)).isTrue();
        assertThat(second.equals(first)).isTrue();
        assertThat(first.hashCode()).isEqualTo(second.hashCode());

        second.getCoverImage()[1] = 3;
        assertThat(first.equals(second)).isFalse();
        second.getCoverImage()[1] = 2;

        type.changeSubtypeField.accept(second);
        assertThat(first.equals(second)).isFalse();
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void differentSubtypesAreNeverEqualEvenWhenBaseValuesMatch(MediaType type) {
        Media first = type.create("Same title");
        Media second = Arrays.stream(MediaType.values()).filter(other -> other != type).findFirst().orElseThrow().create("Same title");
        first.setId(42L);
        second.setId(42L);

        assertThat(first.equals(second)).isFalse();
        assertThat(second.equals(first)).isFalse();
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void changingTheIdentifierOrAValueInvalidatesHashLookups(MediaType type) {
        Media media = type.create("Original title");
        var set = new HashSet<Media>();
        var map = new HashMap<Media, String>();
        set.add(media);
        map.put(media, "value");

        assertThat(set.contains(media)).isTrue();
        assertThat(map.get(media)).isEqualTo("value");
        int transientHash = media.hashCode();
        media.setId(42L);

        // Characterization for R5.2: fields used by equality currently destabilize hash collections.
        assertThat(media.hashCode()).isNotEqualTo(transientHash);
        assertThat(set.contains(media)).isFalse();
        assertThat(set.remove(media)).isFalse();
        assertThat(map.containsKey(media)).isFalse();
        assertThat(map.get(media)).isNull();

        set.clear();
        map.clear();
        set.add(media);
        map.put(media, "value");
        int persistentHash = media.hashCode();
        media.setTitle("Edited title");

        assertThat(media.hashCode()).isNotEqualTo(persistentHash);
        assertThat(set.contains(media)).isFalse();
        assertThat(map.containsKey(media)).isFalse();
        assertThat(set).hasSize(1);
        assertThat(map).hasSize(1);
    }

    @Test
    void genreEqualityUsesBothIdentifierAndName() {
        Genre first = Genre.builder().name(MediaGenre.FANTASY).build();
        Genre second = new Genre(null, MediaGenre.FANTASY);

        assertThat(first.equals(second)).isTrue();
        assertThat(first.hashCode()).isEqualTo(second.hashCode());
        second.setId(42L);
        assertThat(first.equals(second)).isFalse();
        first.setId(42L);
        assertThat(first.equals(second)).isTrue();
        second.setName(MediaGenre.HORROR);
        assertThat(first.equals(second)).isFalse();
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
