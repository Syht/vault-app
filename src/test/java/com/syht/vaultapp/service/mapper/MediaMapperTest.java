package com.syht.vaultapp.service.mapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.json.JsonMapper;
import com.syht.vaultapp.api.model.*;
import com.syht.vaultapp.domain.*;
import com.syht.vaultapp.repository.GenreRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mapstruct.factory.Mappers;

class MediaMapperTest {

    private final MediaMapper mapper = Mappers.getMapper(MediaMapper.class);
    private final GenreRepository repository = mock(GenreRepository.class);

    record Mapping(
        Supplier<Media> entity,
        Function<Media, MediaDTO> dto,
        BiFunction<MediaDTO, GenreRepository, Media> reverse,
        java.util.function.Consumer<Media> setSubtype,
        String subtype
    ) {}

    static Stream<Mapping> mappings() {
        MediaMapper m = Mappers.getMapper(MediaMapper.class);
        return Stream.of(
            new Mapping(
                Anime::new,
                e -> m.toDto((Anime) e),
                (d, r) -> m.toEntity((AnimeDTO) d, r),
                e -> ((Anime) e).setStudio("value"),
                "studio"
            ),
            new Mapping(
                Book::new,
                e -> m.toDto((Book) e),
                (d, r) -> m.toEntity((BookDTO) d, r),
                e -> ((Book) e).setAuthor("value"),
                "author"
            ),
            new Mapping(
                Comics::new,
                e -> m.toDto((Comics) e),
                (d, r) -> m.toEntity((ComicsDTO) d, r),
                e -> ((Comics) e).setPublisher("value"),
                "publisher"
            ),
            new Mapping(
                Film::new,
                e -> m.toDto((Film) e),
                (d, r) -> m.toEntity((FilmDTO) d, r),
                e -> ((Film) e).setDirector("value"),
                "director"
            ),
            new Mapping(
                Manga::new,
                e -> m.toDto((Manga) e),
                (d, r) -> m.toEntity((MangaDTO) d, r),
                e -> ((Manga) e).setMangaka("value"),
                "mangaka"
            ),
            new Mapping(
                Series::new,
                e -> m.toDto((Series) e),
                (d, r) -> m.toEntity((SeriesDTO) d, r),
                e -> ((Series) e).setShowrunner("value"),
                "showrunner"
            )
        );
    }

    @ParameterizedTest
    @MethodSource("mappings")
    void mapsBothDirectionsAndPreservesCollectionAndImageIsolation(Mapping mapping) {
        Genre existing = new Genre(10L, MediaGenre.FANTASY);
        when(repository.findByName(MediaGenre.FANTASY)).thenReturn(Optional.of(existing));
        when(repository.findByName(MediaGenre.HORROR)).thenReturn(Optional.empty());
        Media source = mapping.entity().get();
        long id = 4_294_967_296L;
        source.setId(id);
        source.setTitle("Title");
        source.setReleaseState(ReleaseState.COMPLETE);
        source.setCreationDate(Instant.parse("2020-01-01T00:00:00Z"));
        source.setCoverImage(new byte[] { 1, 2 });
        source.setThumbnail(new byte[] { 3, 4 });
        source.setGenres(new LinkedHashSet<>(List.of(existing, new Genre(null, MediaGenre.HORROR))));
        mapping.setSubtype().accept(source);

        MediaDTO dto = mapping.dto().apply(source);
        assertThat(dto.getId()).isEqualTo(id);
        assertThat(dto.getTitle()).isEqualTo("Title");
        assertThat(dto.getReleaseState()).isEqualTo(ReleaseState.COMPLETE);
        assertThat(dto).extracting(mapping.subtype()).isEqualTo("value");
        assertThat(dto.getGenres()).containsExactlyInAnyOrder(MediaGenre.FANTASY, MediaGenre.HORROR);
        assertThat(dto.getCoverImage()).containsExactly(1, 2).isNotSameAs(source.getCoverImage());
        assertThat(dto.getThumbnail()).containsExactly(3, 4).isNotSameAs(source.getThumbnail());

        Media result = mapping.reverse().apply(dto, repository);
        assertThat(result.getId()).isEqualTo(id);
        assertThat(result.getTitle()).isEqualTo("Title");
        assertThat(result.getNormalizedTitle()).isEqualTo("title");
        assertThat(result.getReleaseState()).isEqualTo(ReleaseState.COMPLETE);
        assertThat(result).extracting(mapping.subtype()).isEqualTo("value");
        assertThat(result.getCreationDate()).isNull();
        assertThat(result.getGenres()).anySatisfy(genre -> assertThat(genre).isSameAs(existing));
        assertThat(result.getGenres()).extracting(Genre::getName).containsExactlyInAnyOrder(MediaGenre.FANTASY, MediaGenre.HORROR);
        assertThat(result.getGenres().stream().filter(g -> g.getName() == MediaGenre.HORROR).findFirst().orElseThrow().getId()).isNull();
        assertThat(result.getCoverImage()).containsExactly(1, 2).isNotSameAs(dto.getCoverImage());
        assertThat(result.getThumbnail()).containsExactly(3, 4).isNotSameAs(dto.getThumbnail());
        result.getGenres().clear();
        assertThat(dto.getGenres()).hasSize(2);
        dto.getGenres().clear();
        assertThat(source.getGenres()).hasSize(2);
    }

    @ParameterizedTest
    @MethodSource("mappings")
    void mapsNullObjectsAndNullGenreCollections(Mapping mapping) {
        assertThat(mapping.dto().apply(null)).isNull();
        assertThat(mapping.reverse().apply(null, repository)).isNull();
        Media source = mapping.entity().get();
        source.setGenres(null);
        MediaDTO dto = mapping.dto().apply(source);
        assertThat(dto.getGenres()).isNull();
        assertThat(mapping.reverse().apply(dto, repository).getGenres()).isNull();
        verifyNoInteractions(repository);
    }

    @Test
    void listMappingPreservesOrderNullElementsAndMutableResults() {
        var source = new ArrayList<String>();
        source.add("first");
        source.add(null);
        source.add("last");
        var result = mapper.mapList(source, Function.identity());
        assertThat(result).containsExactly("first", null, "last");
        result.add("extra");
        assertThat(source).hasSize(3);
        assertThat(mapper.mapList(List.<String>of(), Function.identity()).add("extra")).isTrue();
        assertThatThrownBy(() -> mapper.mapList(null, Function.identity())).isInstanceOf(NullPointerException.class);
    }

    @ParameterizedTest
    @MethodSource("mappings")
    void serializedDtoKeepsItsDiscriminator(Mapping mapping) throws Exception {
        MediaDTO dto = mapping.dto().apply(mapping.entity().get());
        String expected = dto.getClass().getSimpleName().replace("DTO", "").toLowerCase(java.util.Locale.ROOT);
        var json = JsonMapper.builder().findAndAddModules().build();
        var serialized = json.readTree(json.writeValueAsString(dto));
        assertThat(serialized.get("mediaType").asText()).isEqualTo(expected);
        assertThat(serialized.has("normalizedTitle")).isFalse();
        assertThat(serialized.has("progressState")).isFalse();
        assertThat(serialized.has("personalRating")).isFalse();
    }
}
