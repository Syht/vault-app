package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.spy;

import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.domain.MediaEqualityCharacterizationTest.MediaType;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.AbstractSet;
import java.util.Iterator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class MediaDiagnosticsTest {

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void mediaToStringOnlyIncludesItsTypeAndIdentifier(MediaType type) {
        Media fixture = type.create("fixture-title");
        fixture.setId(42L);
        fixture.setDescription("fixture-description");
        fixture.setCreationDate(Instant.EPOCH);
        fixture.setReleaseDate(LocalDate.of(2020, 1, 1));
        fixture.setRating(BigDecimal.ONE);
        fixture.setCoverImage(new byte[] { 1, 2, 3 });
        fixture.setThumbnail(new byte[] { 4, 5, 6 });
        fixture.setGenres(new UnreadableGenreSet());
        Media media = spy(fixture);
        doThrow(new AssertionError("Diagnostics must not read the genres getter")).when(media).getGenres();

        assertThat(media.toString()).isEqualTo(fixture.getClass().getSimpleName() + "(super=Media(id=42))");
    }

    @Test
    void genreToStringOnlyIncludesItsIdentifierAndName() {
        var genre = new Genre(42L, MediaGenre.FANTASY);

        assertThat(genre.toString()).isEqualTo("Genre(id=42, name=FANTASY)");
    }

    private static final class UnreadableGenreSet extends AbstractSet<Genre> {

        @Override
        public Iterator<Genre> iterator() {
            throw new AssertionError("Diagnostics must not iterate over genres");
        }

        @Override
        public int size() {
            throw new AssertionError("Diagnostics must not inspect genres");
        }
    }
}
