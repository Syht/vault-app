package com.syht.vaultapp.repository;

import com.syht.vaultapp.api.model.AdaptedFrom;
import com.syht.vaultapp.api.model.Demographic;
import com.syht.vaultapp.api.model.EpisodeFormat;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.Series;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

/**
 * Spring Data JPA repository for the {@link Media} entity.
 */
@Repository
public interface MediaRepository extends JpaRepository<Media, Long> {
    // ---------------------------------------------
    // Common methods for Media entity and its children
    // ---------------------------------------------

    List<Media> findByTitleContainingIgnoreCase(String title);

    List<Media> findByReleaseState(ReleaseState releaseState);

    List<Media> findByReleaseDateBetween(LocalDate startDate, LocalDate endDate);

    @Query(
        """
        SELECT media.id FROM Media media
        WHERE (:mediaType IS NULL OR media.mediaType = :mediaType)
          AND (:normalizedTitle = '' OR LOCATE(:normalizedTitle, media.normalizedTitle) > 0)
          AND (:releaseState IS NULL OR media.releaseState = :releaseState)
          AND (:genre IS NULL OR EXISTS (SELECT 1 FROM media.genres genre WHERE genre.name = :genre))
        """
    )
    Page<Long> findCatalogIds(
        @Param("mediaType") MediaType mediaType,
        @Param("normalizedTitle") String normalizedTitle,
        @Param("releaseState") ReleaseState releaseState,
        @Param("genre") MediaGenre genre,
        Pageable pageable
    );

    // Load the collection only after pagination so each work occupies exactly one row in the page.
    @Query(
        """
        SELECT DISTINCT media FROM Media media
        LEFT JOIN FETCH media.genres
        WHERE media.id IN :mediaIds
        """
    )
    List<Media> findCatalogMediaWithGenres(@Param("mediaIds") Collection<Long> mediaIds);

    @Query(value = "SELECT cover_image FROM media WHERE id = :id AND octet_length(cover_image) > 0", nativeQuery = true)
    Optional<byte[]> findCoverImage(@Param("id") Long id);

    @Query(value = "SELECT coalesce(cover_image = :cover, false) FROM media WHERE id = :id", nativeQuery = true)
    boolean hasIdenticalCoverImage(@Param("id") Long id, @Param("cover") byte[] cover);

    @Modifying
    @Query(value = "UPDATE media SET cover_image = :cover WHERE id = :id", nativeQuery = true)
    void replaceCoverImage(@Param("id") Long id, @Param("cover") byte[] cover);

    @Modifying
    @Query(value = "UPDATE media SET cover_image = NULL WHERE id = :id", nativeQuery = true)
    void removeCoverImage(@Param("id") Long id);

    @Query(value = "SELECT id FROM media WHERE id = :id FOR NO KEY UPDATE", nativeQuery = true)
    Optional<Long> lockCatalogId(@Param("id") Long id);

    @Query(
        value = """
        SELECT id FROM media
        WHERE normalized_title = :normalizedTitle AND media_type = :mediaType
          AND ((CAST(:releaseDate AS DATE) IS NULL AND release_date IS NULL) OR release_date = CAST(:releaseDate AS DATE))
        FOR NO KEY UPDATE
        """,
        nativeQuery = true
    )
    Optional<Long> lockCatalogIdentity(
        @Param("normalizedTitle") String normalizedTitle,
        @Param("mediaType") String mediaType,
        @Param("releaseDate") LocalDate releaseDate
    );

    boolean existsByNormalizedTitleAndMediaTypeAndReleaseDateAndIdNot(
        String normalizedTitle,
        MediaType mediaType,
        LocalDate releaseDate,
        Long id
    );

    // ---------------------------------------------
    // Manga specific queries
    // ---------------------------------------------

    @Query("SELECT m FROM Manga m WHERE m.id = ?1")
    Optional<Manga> findMangaById(Long id);

    @Query("SELECT m FROM Manga m")
    Page<Manga> findAllManga(Pageable pageable);

    @Query("SELECT COUNT(m) FROM Manga m WHERE TYPE(m) = Manga")
    long countManga();

    List<Manga> findByMangakaContainingIgnoreCase(String mangaka);

    List<Manga> findByIllustratorContainingIgnoreCase(String illustrator);

    List<Manga> findByChaptersCountGreaterThanEqual(Integer chaptersCount);

    List<Manga> findByDemographic(Demographic demographic);

    // ---------------------------------------------
    // Series specific queries
    // ---------------------------------------------

    @Query("SELECT s FROM Series s WHERE s.id = ?1")
    Optional<Series> findSeriesById(Long id);

    @Query("SELECT s FROM Series s")
    Page<Series> findAllSeries(Pageable pageable);

    @Query("SELECT COUNT(s) FROM Series s WHERE TYPE(s) = Series")
    long countSeries();

    List<Series> findByShowrunnerContainingIgnoreCase(String showrunner);

    List<Series> findByNetworkContainingIgnoreCase(String network);

    List<Series> findBySeasonsCountGreaterThanEqual(Integer seasonsCount);

    List<Series> findByEpisodeFormat(EpisodeFormat episodeFormat);

    // ---------------------------------------------
    // Film specific queries
    // ---------------------------------------------

    @Query("SELECT f FROM Film f WHERE f.id = ?1")
    Optional<Film> findFilmById(Long id);

    @Query("SELECT f FROM Film f")
    Page<Film> findAllFilms(Pageable pageable);

    @Query("SELECT COUNT(f) FROM Film f WHERE TYPE(f) = Film")
    long countFilm();

    List<Film> findByDirectorContainingIgnoreCase(String director);

    List<Film> findBySagaContainingIgnoreCase(String saga);

    List<Film> findByDurationGreaterThanEqual(Integer duration);

    List<Film> findByBoxOfficeGreaterThanEqual(Float boxOffice);

    List<Film> findByBudgetGreaterThanEqual(Float budget);

    // ---------------------------------------------
    // Comics specific queries
    // ---------------------------------------------

    @Query("SELECT c FROM Comics c WHERE c.id = ?1")
    Optional<Comics> findComicsById(Long id);

    @Query("SELECT c FROM Comics c")
    Page<Comics> findAllComics(Pageable pageable);

    @Query("SELECT COUNT(c) FROM Comics c WHERE TYPE(c) = Comics")
    long countComics();

    List<Comics> findByScenaristContainingIgnoreCase(String scenarist);

    List<Comics> findByIllustratorContainingIgnoreCaseAndIdNotNull(String illustrator);

    List<Comics> findByVolumeCountGreaterThanEqual(Integer volumeCount);

    List<Comics> findByPublisherContainingIgnoreCase(String publisher);

    // ---------------------------------------------
    // Book specific queries
    // ---------------------------------------------

    @Query("SELECT b FROM Book b WHERE b.id = ?1")
    Optional<Book> findBookById(Long id);

    @Query("SELECT b FROM Book b")
    Page<Book> findAllBooks(Pageable pageable);

    @Query("SELECT COUNT(b) FROM Book b WHERE TYPE(b) = Book")
    long countBook();

    List<Book> findByAuthorContainingIgnoreCase(String author);

    List<Book> findByEditionContainingIgnoreCase(String edition);

    List<Book> findByPageCountGreaterThanEqual(Integer pageCount);

    // ---------------------------------------------
    // Anime specific queries
    // ---------------------------------------------

    @Query("SELECT a FROM Anime a WHERE a.id = ?1")
    Optional<Anime> findAnimeById(Long id);

    @Query("SELECT a FROM Anime a")
    Page<Anime> findAllAnime(Pageable pageable);

    @Query("SELECT COUNT(a) FROM Anime a WHERE TYPE(a) = Anime")
    long countAnime();

    List<Anime> findByStudioContainingIgnoreCase(String studio);

    List<Anime> findByEpisodesCountGreaterThanEqual(Integer episodesCount);

    List<Anime> findByAdaptedFrom(AdaptedFrom adaptedFrom);
}
