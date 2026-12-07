package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNullPointerException;

import com.syht.vaultapp.api.model.ProgressState;
import java.math.BigDecimal;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class LibraryEntryTest {

    private static final Position NONE = new Position(null, null, null, null, null);
    private static final Position PAGE = new Position(12, null, null, null, null);
    private static final Position VOLUME = new Position(null, 3, null, null, null);
    private static final Position CHAPTER = new Position(null, null, 7, null, null);
    private static final Position EPISODE = new Position(null, null, null, 2, 4);

    @Test
    void requiresAnOwnerMediaAndInitialState() {
        var user = new User();
        var media = new Film();
        var entry = new LibraryEntry(user, media, ProgressState.TO_CONSUME);

        assertThat(entry.getUser()).isSameAs(user);
        assertThat(entry.getMedia()).isSameAs(media);
        assertThat(entry.getProgressState()).isEqualTo(ProgressState.TO_CONSUME);
        assertThat(entry.getPersonalRating()).isNull();
        assertThat(Position.from(entry)).isEqualTo(NONE);
        assertThatNullPointerException().isThrownBy(() -> new LibraryEntry(null, media, ProgressState.TO_CONSUME));
        assertThatNullPointerException().isThrownBy(() -> new LibraryEntry(user, null, ProgressState.TO_CONSUME));
        assertThatNullPointerException().isThrownBy(() -> new LibraryEntry(user, media, null));
    }

    @ParameterizedTest
    @MethodSource("mediaPositions")
    void onlyAcceptsThePositionForTheMediaType(Media media, Position allowedPosition) {
        var entry = new LibraryEntry(new User(), media, ProgressState.IN_PROGRESS);
        allowedPosition.applyTo(entry);
        assertThat(Position.from(entry)).isEqualTo(allowedPosition);

        Stream.of(PAGE, VOLUME, CHAPTER, EPISODE)
            .filter(position -> !position.equals(allowedPosition))
            .forEach(wrongPosition -> assertThatIllegalArgumentException().isThrownBy(() -> wrongPosition.applyTo(entry)));
        assertThat(Position.from(entry)).isEqualTo(allowedPosition);

        NONE.applyTo(entry);
        assertThat(Position.from(entry)).isEqualTo(NONE);
        assertThat(entry.getProgressState()).isEqualTo(ProgressState.IN_PROGRESS);
    }

    static Stream<Arguments> mediaPositions() {
        return Stream.of(
            Arguments.of(new Book(), PAGE),
            Arguments.of(new Comics(), VOLUME),
            Arguments.of(new Manga(), CHAPTER),
            Arguments.of(new Anime(), EPISODE),
            Arguments.of(new Series(), EPISODE),
            Arguments.of(new Film(), NONE)
        );
    }

    @Test
    void rejectsNonPositiveAndIncompletePositionsAtomically() {
        var entry = new LibraryEntry(new User(), new Series(), ProgressState.IN_PROGRESS);
        EPISODE.applyTo(entry);

        assertThatIllegalArgumentException().isThrownBy(() -> entry.updateProgress(null, null, null, 2, null));
        assertThatIllegalArgumentException().isThrownBy(() -> entry.updateProgress(null, null, null, null, 4));
        assertThatIllegalArgumentException().isThrownBy(() -> entry.updateProgress(null, null, null, 0, 4));
        assertThatIllegalArgumentException().isThrownBy(() -> entry.updateProgress(null, null, null, 2, -1));
        assertThatIllegalArgumentException().isThrownBy(() -> entry.updateProgress(3, null, null, 2, 4));
        assertThat(Position.from(entry)).isEqualTo(EPISODE);

        var book = new LibraryEntry(new User(), new Book(), ProgressState.IN_PROGRESS);
        var comics = new LibraryEntry(new User(), new Comics(), ProgressState.IN_PROGRESS);
        var manga = new LibraryEntry(new User(), new Manga(), ProgressState.IN_PROGRESS);
        assertThatIllegalArgumentException().isThrownBy(() -> book.updateProgress(0, null, null, null, null));
        assertThatIllegalArgumentException().isThrownBy(() -> comics.updateProgress(null, -1, null, null, null));
        assertThatIllegalArgumentException().isThrownBy(() -> manga.updateProgress(null, null, 0, null, null));
    }

    @ParameterizedTest
    @EnumSource(ProgressState.class)
    void allowsEveryStateTransitionAndKeepsPositionAndRating(ProgressState initialState) {
        var entry = new LibraryEntry(new User(), new Manga(), initialState);
        assertThat(entry.getProgressState()).isEqualTo(initialState);
        CHAPTER.applyTo(entry);
        entry.setPersonalRating(new BigDecimal("8.5"));

        for (ProgressState targetState : ProgressState.values()) {
            entry.setProgressState(initialState);
            entry.setProgressState(targetState);
            assertThat(entry.getProgressState()).isEqualTo(targetState);
            assertThat(Position.from(entry)).isEqualTo(CHAPTER);
            assertThat(entry.getPersonalRating()).isEqualByComparingTo("8.5");
            assertThatNullPointerException().isThrownBy(() -> entry.setProgressState(null));
            assertThat(entry.getProgressState()).isEqualTo(targetState);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = { "1", "1.50", "6", "9.5", "10.00" })
    void acceptsAndClearsRatingsAtHalfPointIntervals(String rating) {
        var entry = new LibraryEntry(new User(), new Film(), ProgressState.FINISHED);

        entry.setPersonalRating(new BigDecimal(rating));
        assertThat(entry.getPersonalRating()).isEqualByComparingTo(rating);
        entry.setPersonalRating(null);
        assertThat(entry.getPersonalRating()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = { "-1", "0.5", "1.01", "7.25", "9.999", "10.01", "10.5" })
    void rejectsInvalidRatingsWithoutChangingThePreviousRating(String rating) {
        var entry = new LibraryEntry(new User(), new Film(), ProgressState.FINISHED);
        entry.setPersonalRating(new BigDecimal("7.5"));

        assertThatIllegalArgumentException().isThrownBy(() -> entry.setPersonalRating(new BigDecimal(rating)));
        assertThat(entry.getPersonalRating()).isEqualByComparingTo("7.5");
    }

    private record Position(Integer page, Integer volume, Integer chapter, Integer season, Integer episode) {
        static Position from(LibraryEntry entry) {
            return new Position(entry.getPage(), entry.getVolume(), entry.getChapter(), entry.getSeason(), entry.getEpisode());
        }

        void applyTo(LibraryEntry entry) {
            entry.updateProgress(page, volume, chapter, season, episode);
        }
    }
}
