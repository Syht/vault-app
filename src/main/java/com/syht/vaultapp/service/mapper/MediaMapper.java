package com.syht.vaultapp.service.mapper;

import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.repository.GenreRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.mapstruct.Context;
import org.mapstruct.Mapper;

@Mapper(componentModel = "spring", config = MediaMappingConfig.class)
public interface MediaMapper {
    AnimeDTO toDto(Anime anime);

    Anime toEntity(AnimeDTO animeDTO, @Context GenreRepository genreRepository);

    SeriesDTO toDto(Series series);

    Series toEntity(SeriesDTO seriesDTO, @Context GenreRepository genreRepository);

    BookDTO toDto(Book book);

    Book toEntity(BookDTO bookDTO, @Context GenreRepository genreRepository);

    ComicsDTO toDto(Comics comics);

    Comics toEntity(ComicsDTO comicsDTO, @Context GenreRepository genreRepository);

    MangaDTO toDto(Manga manga);

    Manga toEntity(MangaDTO mangaDTO, @Context GenreRepository genreRepository);

    FilmDTO toDto(Film film);

    Film toEntity(FilmDTO filmDTO, @Context GenreRepository genreRepository);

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
