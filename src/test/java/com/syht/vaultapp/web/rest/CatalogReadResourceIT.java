package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDate;
import java.util.stream.Stream;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@IntegrationTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
@Transactional
class CatalogReadResourceIT {

    private static final String READER = "catalog-reader";
    private static final String OTHER_READER = "catalog-other-reader";

    private final MockMvc mockMvc;
    private final EntityManager entityManager;
    private final GenreRepository genreRepository;

    private User reader;

    @Autowired
    CatalogReadResourceIT(MockMvc mockMvc, EntityManager entityManager, GenreRepository genreRepository) {
        this.mockMvc = mockMvc;
        this.entityManager = entityManager;
        this.genreRepository = genreRepository;
    }

    @BeforeEach
    void createReader() {
        reader = saveUser(READER);
    }

    @ParameterizedTest
    @MethodSource("mediaTypes")
    void listsAndReadsEverySubtype(String route, Media media, String subtypeField) throws Exception {
        String title = "Catalog subtype validation";
        long id = saveMedia(media, title, ReleaseState.COMPLETE, null, MediaGenre.FANTASY, MediaGenre.ACTION);
        saveMedia(route.equals("book") ? new Film() : new Book(), title, ReleaseState.COMPLETE, null, MediaGenre.FANTASY);
        flushAndClear();

        getAs(READER, get("/api/{route}", route).param("title", title))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(id))
            .andExpect(jsonPath("$[0].mediaType").value(route))
            .andExpect(jsonPath("$[0].inLibrary").value(false))
            .andExpect(jsonPath("$[0].overallRating").doesNotHaveJsonPath());

        getAs(READER, get("/api/{route}/{id}", route, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.title").value(title))
            .andExpect(jsonPath("$.mediaType").value(route))
            .andExpect(jsonPath("$.releaseState").value("COMPLETE"))
            .andExpect(jsonPath("$.genres", containsInAnyOrder("FANTASY", "ACTION")))
            .andExpect(jsonPath("$." + subtypeField).value("Subtype value"))
            .andExpect(jsonPath("$.inLibrary").value(false))
            .andExpect(jsonPath("$.overallRating").doesNotHaveJsonPath());
    }

    @Test
    void appliesAllFiltersBeforePagingAndUsesAStableTitleOrder() throws Exception {
        String prefix = "Catalog filter";
        long last = saveMedia(new Manga(), prefix + " Zebra", ReleaseState.COMPLETE, null, MediaGenre.SCI_FI);
        long first = saveMedia(
            new Manga(),
            prefix + "  ALPHA",
            ReleaseState.COMPLETE,
            LocalDate.of(2022, 1, 1),
            MediaGenre.SCI_FI,
            MediaGenre.ACTION
        );
        long second = saveMedia(new Manga(), prefix + " alpha", ReleaseState.COMPLETE, LocalDate.of(2021, 1, 1), MediaGenre.SCI_FI);
        saveMedia(new Manga(), prefix + " Aardvark", ReleaseState.ONGOING, null, MediaGenre.SCI_FI);
        saveMedia(new Manga(), prefix + " Bison", ReleaseState.COMPLETE, null, MediaGenre.ACTION);
        saveMedia(new Manga(), "Different title", ReleaseState.COMPLETE, null, MediaGenre.SCI_FI);
        flushAndClear();

        getAs(READER, filteredMangaPage(prefix, 0))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(header().string("Link", containsString("rel=\"next\"")))
            .andExpect(header().string("Link", containsString("title=Catalog%20filter")))
            .andExpect(header().string("Link", containsString("releaseState=COMPLETE")))
            .andExpect(header().string("Link", containsString("genre=SCI-FI")))
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(first))
            .andExpect(jsonPath("$[1].id").value(second));

        getAs(READER, filteredMangaPage(prefix, 1))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(header().string("Link", containsString("rel=\"prev\"")))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(last));

        getAs(READER, filteredMangaPage(prefix, 3))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(jsonPath("$.length()").value(0));

        getAs(READER, filteredMangaPage("No matching catalog title", 0))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(header().doesNotExist("Link"))
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void matchesNormalizedSubstringsAndTreatsLikeWildcardsLiterally() throws Exception {
        long matching = saveMedia(new Manga(), "An Édition 100%_local in print", ReleaseState.COMPLETE, null);
        saveMedia(new Manga(), "An Édition 100replacementXlocal in print", ReleaseState.COMPLETE, null);
        flushAndClear();

        getAs(READER, get("/api/manga").param("title", "\u00a0E\u0301DITION\u3000100%_LOCAL\t"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$[0].id").value(matching));
    }

    @Test
    void buildsPaginationLinksForRawEqualsInTheTitleFilter() throws Exception {
        long matching = saveMedia(new Manga(), "Catalog equation A=B", ReleaseState.COMPLETE, null);
        saveMedia(new Manga(), "Catalog equation AB", ReleaseState.COMPLETE, null);
        flushAndClear();

        getAs(READER, get(URI.create("/api/manga?title=A=B&size=1")))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(header().string("Link", containsString("title=A%3DB")))
            .andExpect(jsonPath("$[0].id").value(matching));
    }

    @Test
    void onlyExposesCurrentAccountMembershipAndTheSharedRating() throws Exception {
        User otherReader = saveUser(OTHER_READER);
        var shared = new Manga();
        var otherOnly = new Manga();
        long sharedId = saveMedia(shared, "Catalog visibility Alpha", ReleaseState.COMPLETE, null);
        long otherOnlyId = saveMedia(otherOnly, "Catalog visibility Beta", ReleaseState.COMPLETE, null);
        saveEntry(reader, shared, "7.5");
        saveEntry(otherReader, shared, "8");
        saveEntry(saveUser("catalog-third-reader"), shared, "8");
        saveEntry(saveUser("catalog-fourth-reader"), shared, "9");
        saveEntry(saveUser("catalog-unrated-reader"), shared, null);
        saveEntry(otherReader, otherOnly, null);
        flushAndClear();

        for (String login : new String[] { READER, OTHER_READER }) {
            boolean ownsSecond = login.equals(OTHER_READER);
            getAs(login, get("/api/manga").param("title", "Catalog visibility"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(sharedId))
                .andExpect(jsonPath("$[0].overallRating").value(8.13))
                .andExpect(jsonPath("$[0].inLibrary").value(true))
                .andExpect(jsonPath("$[1].id").value(otherOnlyId))
                .andExpect(jsonPath("$[1].overallRating").doesNotHaveJsonPath())
                .andExpect(jsonPath("$[1].inLibrary").value(ownsSecond))
                .andExpect(jsonPath("$[*].personalRating").isEmpty())
                .andExpect(jsonPath("$[*].progressState").isEmpty())
                .andExpect(jsonPath("$[*].chapter").isEmpty());

            getAs(login, get("/api/manga/{id}", sharedId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.overallRating").value(8.13))
                .andExpect(jsonPath("$.inLibrary").value(true))
                .andExpect(jsonPath("$.personalRating").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.progressState").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.chapter").doesNotHaveJsonPath());

            getAs(login, get("/api/manga/{id}", otherOnlyId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.overallRating").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.inLibrary").value(ownsSecond));
        }
    }

    @Test
    void rejectsAnonymousRequestsAndDoesNotReturnAnotherSubtypeById() throws Exception {
        long bookId = saveMedia(new Book(), "Catalog wrong subtype", ReleaseState.COMPLETE, null);
        flushAndClear();

        mockMvc.perform(get("/api/book")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/book/{id}", bookId)).andExpect(status().isUnauthorized());
        getAs(READER, get("/api/manga/{id}", bookId)).andExpect(status().isNotFound());
        getAs(READER, get("/api/manga/{id}", Long.MAX_VALUE)).andExpect(status().isNotFound());
    }

    @ParameterizedTest
    @CsvSource({ "page,-1", "page,2147483647", "size,0", "size,101", "releaseState,UNKNOWN", "genre,UNKNOWN" })
    void rejectsInvalidListParameters(String name, String value) throws Exception {
        getAs(READER, get("/api/manga").param(name, value)).andExpect(status().isBadRequest());
    }

    @Test
    void doesNotReadGenresOrLibraryDataOneMediaAtATime() throws Exception {
        for (int index = 0; index < 9; index++) {
            var manga = new Manga();
            saveMedia(manga, "Catalog query budget " + index, ReleaseState.COMPLETE, null, MediaGenre.FANTASY);
            saveEntry(reader, manga, "8");
        }
        flushAndClear();

        long smallPageStatements = readCountedPage(1);
        entityManager.clear();
        long largePageStatements = readCountedPage(8);

        assertThat(smallPageStatements).isPositive();
        assertThat(largePageStatements).isEqualTo(smallPageStatements);
    }

    private static Stream<Arguments> mediaTypes() {
        var anime = new Anime();
        anime.setStudio("Subtype value");
        var book = new Book();
        book.setAuthor("Subtype value");
        var comics = new Comics();
        comics.setScenarist("Subtype value");
        var film = new Film();
        film.setDirector("Subtype value");
        var manga = new Manga();
        manga.setMangaka("Subtype value");
        var series = new Series();
        series.setShowrunner("Subtype value");
        return Stream.of(
            Arguments.of("anime", anime, "studio"),
            Arguments.of("book", book, "author"),
            Arguments.of("comics", comics, "scenarist"),
            Arguments.of("film", film, "director"),
            Arguments.of("manga", manga, "mangaka"),
            Arguments.of("series", series, "showrunner")
        );
    }

    private static MockHttpServletRequestBuilder filteredMangaPage(String prefix, int page) {
        return get("/api/manga")
            .queryParam("title", prefix)
            .queryParam("releaseState", "COMPLETE")
            .queryParam("genre", "SCI-FI")
            .queryParam("size", "2")
            .queryParam("page", String.valueOf(page));
    }

    private long readCountedPage(int size) throws Exception {
        var statistics = entityManager.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        assertThat(statistics.isStatisticsEnabled()).isTrue();
        long before = statistics.getPrepareStatementCount();
        getAs(READER, get("/api/manga").param("title", "Catalog query budget").param("size", String.valueOf(size)))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "9"))
            .andExpect(jsonPath("$.length()").value(size))
            .andExpect(jsonPath("$[0].genres[0]").value("FANTASY"))
            .andExpect(content().string(containsString("\"overallRating\":8.00")))
            .andExpect(jsonPath("$[0].inLibrary").value(true));
        return statistics.getPrepareStatementCount() - before;
    }

    private ResultActions getAs(String login, MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(
            request.with(jwt().jwt(token -> token.subject(login)).authorities(new SimpleGrantedAuthority(AuthoritiesConstants.USER)))
        );
    }

    private User saveUser(String login) {
        var user = new User();
        user.setLogin(login);
        user.setActivated(true);
        user.setPassword("0".repeat(60));
        user.setCreatedBy("catalog-read-test");
        entityManager.persist(user);
        return user;
    }

    private long saveMedia(Media media, String title, ReleaseState releaseState, LocalDate releaseDate, MediaGenre... genres) {
        media.setTitle(title);
        media.setReleaseState(releaseState);
        media.setReleaseDate(releaseDate);
        for (MediaGenre genre : genres) {
            media.getGenres().add(genreRepository.findByName(genre).orElseGet(() -> genreRepository.save(new Genre(null, genre))));
        }
        entityManager.persist(media);
        return media.getId();
    }

    private void saveEntry(User user, Manga media, String rating) {
        var entry = new LibraryEntry(user, media, ProgressState.IN_PROGRESS);
        entry.updateProgress(null, null, 3, null, null);
        if (rating != null) {
            entry.setPersonalRating(new BigDecimal(rating));
        }
        entityManager.persist(entry);
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }
}
