package com.syht.vaultapp.service.mapper;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.repository.GenreRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.mapstruct.Context;
import org.mapstruct.InheritConfiguration;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;
import org.mapstruct.Named;

@Mapper(componentModel = "spring", config = MediaMappingConfig.class)
public interface MediaMapper {
    default MediaDTO toDto(Media media) {
        return switch (media) {
            case null -> null;
            case Anime anime -> toDto(anime);
            case Book book -> toDto(book);
            case Comics comics -> toDto(comics);
            case Film film -> toDto(film);
            case Manga manga -> toDto(manga);
            case Series series -> toDto(series);
            default -> throw new IllegalArgumentException("Unsupported catalog media type");
        };
    }

    AnimeDTO toDto(Anime anime);

    @InheritConfiguration(name = "toEntity")
    Anime toEntity(AnimeDTO animeDTO, @Context GenreRepository genreRepository);

    SeriesDTO toDto(Series series);

    @InheritConfiguration(name = "toEntity")
    Series toEntity(SeriesDTO seriesDTO, @Context GenreRepository genreRepository);

    BookDTO toDto(Book book);

    @InheritConfiguration(name = "toEntity")
    Book toEntity(BookDTO bookDTO, @Context GenreRepository genreRepository);

    ComicsDTO toDto(Comics comics);

    @InheritConfiguration(name = "toEntity")
    Comics toEntity(ComicsDTO comicsDTO, @Context GenreRepository genreRepository);

    MangaDTO toDto(Manga manga);

    @InheritConfiguration(name = "toEntity")
    Manga toEntity(MangaDTO mangaDTO, @Context GenreRepository genreRepository);

    FilmDTO toDto(Film film);

    @InheritConfiguration(name = "toEntity")
    Film toEntity(FilmDTO filmDTO, @Context GenreRepository genreRepository);

    @InheritConfiguration(name = "replaceDetails")
    void replaceDetails(AnimeDTO dto, @MappingTarget Anime media);

    @InheritConfiguration(name = "replaceDetails")
    void replaceDetails(SeriesDTO dto, @MappingTarget Series media);

    @InheritConfiguration(name = "replaceDetails")
    void replaceDetails(BookDTO dto, @MappingTarget Book media);

    @InheritConfiguration(name = "replaceDetails")
    void replaceDetails(ComicsDTO dto, @MappingTarget Comics media);

    @InheritConfiguration(name = "replaceDetails")
    void replaceDetails(MangaDTO dto, @MappingTarget Manga media);

    @InheritConfiguration(name = "replaceDetails")
    @Mapping(target = "boxOffice", qualifiedByName = "filmAmount")
    @Mapping(target = "budget", qualifiedByName = "filmAmount")
    void replaceDetails(FilmDTO dto, @MappingTarget Film media);

    @Named("filmAmount")
    default BigDecimal toFilmAmount(Float amount) {
        return amount == null ? null : BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP);
    }

    @Named("mediaTypeDiscriminator")
    default String toMediaTypeDiscriminator(MediaType mediaType) {
        return mediaType == null ? null : mediaType.name().toLowerCase(Locale.ROOT);
    }

    default <T, U> List<U> mapList(List<T> objects, Function<T, U> mapper) {
        return objects.stream().map(mapper).collect(Collectors.toCollection(ArrayList::new));
    }

    default Genre toGenre(MediaGenre mediaGenre, @Context GenreRepository genreRepository) {
        return genreRepository.findByName(mediaGenre).orElseGet(() -> Genre.builder().name(mediaGenre).build());
    }

    default MediaGenre toMediaGenre(Genre genre) {
        return genre == null ? null : genre.getName();
    }
}
