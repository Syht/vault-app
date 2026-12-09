package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Anime;
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.Comics;
import com.syht.vaultapp.domain.Film;
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.Series;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import jakarta.persistence.EntityManager;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@IntegrationTest
@AutoConfigureMockMvc
@TestPropertySource(
    properties = { "spring.jpa.properties.hibernate.generate_statistics=true", "spring.datasource.hikari.maximum-pool-size=3" }
)
class LibraryResourceIT {

    private static final String LIBRARY = "/api/library/entries";
    private static final String SUMMARY = "/api/library/summary";
    private static final String ENTRY = LIBRARY + "/{mediaId}";
    private static final String PROGRESS_STATE = ENTRY + "/progress-state";
    private static final String PROGRESS = ENTRY + "/progress";
    private static final String RATING = ENTRY + "/rating";
    private static final String COVER = ENTRY + "/cover";
    private static final String CATALOG_WORK_CREATED = "X-Catalog-Work-Created";
    private static final LocalDate RELEASE_DATE = LocalDate.of(2024, 5, 1);

    private final String testKey = UUID.randomUUID().toString();
    private final MockMvc mockMvc;
    private final ObjectMapper objectMapper;
    private final EntityManager entityManager;
    private final GenreRepository genreRepository;
    private final LibraryEntryRepository libraryEntryRepository;
    private final MediaRepository mediaRepository;
    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactions;

    private User owner;
    private User otherUser;

    @Autowired
    LibraryResourceIT(
        MockMvc mockMvc,
        ObjectMapper objectMapper,
        EntityManager entityManager,
        GenreRepository genreRepository,
        LibraryEntryRepository libraryEntryRepository,
        MediaRepository mediaRepository,
        JdbcTemplate jdbcTemplate,
        PlatformTransactionManager transactionManager
    ) {
        this.mockMvc = mockMvc;
        this.objectMapper = objectMapper;
        this.entityManager = entityManager;
        this.genreRepository = genreRepository;
        this.libraryEntryRepository = libraryEntryRepository;
        this.mediaRepository = mediaRepository;
        this.jdbcTemplate = jdbcTemplate;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    @BeforeEach
    void createUsers() {
        transactions.executeWithoutResult(status -> {
            owner = saveUser("library-owner-" + testKey);
            otherUser = saveUser("library-other-" + testKey);
        });
    }

    @AfterEach
    void removeFixtures() {
        if (owner == null || otherUser == null) {
            return;
        }
        transactions.executeWithoutResult(status -> {
            jdbcTemplate.update("DELETE FROM jhi_user WHERE id IN (?, ?)", owner.getId(), otherUser.getId());
            mediaRepository.deleteAll(mediaRepository.findByTitleContainingIgnoreCase(testKey));
        });
    }

    @Test
    void requiresAuthenticationForEveryLibraryOperation() throws Exception {
        mockMvc.perform(get(LIBRARY)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(SUMMARY)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(ENTRY, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(put(ENTRY, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(LIBRARY).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(ENTRY, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(trackingRequest(PROGRESS_STATE, 1, "{\"progressState\":\"IN_PROGRESS\"}")).andExpect(status().isUnauthorized());
        mockMvc.perform(trackingRequest(PROGRESS, 1, "{\"chapter\":3}")).andExpect(status().isUnauthorized());
        mockMvc.perform(trackingRequest(RATING, 1, "{\"personalRating\":7.5}")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(PROGRESS, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(RATING, 1)).andExpect(status().isUnauthorized());
    }

    @Test
    void summarizesOnlyTheAuthenticatedLibraryAndReflectsChanges() throws Exception {
        var manga = new Manga();
        long mangaId = saveMedia(manga, title("Shared summary manga"), null);
        saveEntry(owner, manga, ProgressState.IN_PROGRESS, 3, "7.5");
        saveFilterFixture(owner, new Manga(), title("Second summary manga"), null, ProgressState.IN_PROGRESS);
        saveFilterFixture(owner, new Anime(), title("Summary anime"), null, ProgressState.TO_CONSUME);
        saveFilterFixture(owner, new Book(), title("Summary book"), null, ProgressState.FINISHED);
        saveFilterFixture(owner, new Comics(), title("Summary comics"), null, ProgressState.DROPPED);
        saveFilterFixture(owner, new Film(), title("Summary film"), null, ProgressState.FINISHED);
        saveFilterFixture(owner, new Series(), title("Summary series"), null, ProgressState.IN_PROGRESS);

        as(otherUser, get(SUMMARY))
            .andExpect(status().isOk())
            .andExpect(
                content()
                    .json(
                        """
                        {
                          "total": 0,
                          "byStatus": {"TO_CONSUME": 0, "IN_PROGRESS": 0, "FINISHED": 0, "DROPPED": 0},
                          "byMediaType": {"ANIME": 0, "MANGA": 0, "BOOK": 0, "COMICS": 0, "FILM": 0, "SERIES": 0}
                        }
                        """,
                        true
                    )
            );
        saveEntry(otherUser, manga, ProgressState.TO_CONSUME, null, null);
        as(owner, get(SUMMARY))
            .andExpect(status().isOk())
            .andExpect(
                content()
                    .json(
                        """
                        {
                          "total": 7,
                          "byStatus": {"TO_CONSUME": 1, "IN_PROGRESS": 3, "FINISHED": 2, "DROPPED": 1},
                          "byMediaType": {"ANIME": 1, "MANGA": 2, "BOOK": 1, "COMICS": 1, "FILM": 1, "SERIES": 1}
                        }
                        """,
                        true
                    )
            );

        as(owner, trackingRequest(PROGRESS_STATE, mangaId, "{\"progressState\":\"FINISHED\"}")).andExpect(status().isOk());
        as(owner, get(SUMMARY))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(7))
            .andExpect(jsonPath("$.byStatus.IN_PROGRESS").value(2))
            .andExpect(jsonPath("$.byStatus.FINISHED").value(3));
        as(owner, delete(ENTRY, mangaId)).andExpect(status().isNoContent());
        as(owner, get(SUMMARY))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(6))
            .andExpect(jsonPath("$.byStatus.FINISHED").value(2))
            .andExpect(jsonPath("$.byMediaType.MANGA").value(1));
        as(otherUser, get(SUMMARY))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.byStatus.TO_CONSUME").value(1))
            .andExpect(jsonPath("$.byMediaType.MANGA").value(1));
    }

    @Test
    void scopesDetailsAndTrackingToTheAuthenticatedUserAndSharesTheOverallRating() throws Exception {
        var manga = new Manga();
        long sharedId = saveMedia(manga, title("Shared manga"), null);
        var otherOnly = new Manga();
        long otherId = saveMedia(otherOnly, title("Private manga"), null);
        saveEntry(owner, manga, ProgressState.IN_PROGRESS, 3, "7.5");
        saveEntry(otherUser, manga, ProgressState.FINISHED, 21, "8.5");
        saveEntry(otherUser, otherOnly, ProgressState.FINISHED, 13, "9");

        as(owner, get(LIBRARY))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].media.id").value(sharedId))
            .andExpect(jsonPath("$[0].progressState").value("IN_PROGRESS"));
        as(owner, get(ENTRY, sharedId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.media.id").value(sharedId))
            .andExpect(jsonPath("$.media.mediaType").value("manga"))
            .andExpect(jsonPath("$.media.genres[0]").value("FANTASY"))
            .andExpect(jsonPath("$.media.inLibrary").value(true))
            .andExpect(content().string(containsString("\"overallRating\":8.00")))
            .andExpect(jsonPath("$.progressState").value("IN_PROGRESS"))
            .andExpect(jsonPath("$.chapter").value(3))
            .andExpect(jsonPath("$.personalRating").value(7.5))
            .andExpect(jsonPath("$.media.personalRating").doesNotHaveJsonPath())
            .andExpect(jsonPath("$.user").doesNotHaveJsonPath())
            .andExpect(jsonPath("$.userId").doesNotHaveJsonPath());
        as(otherUser, get(ENTRY, sharedId))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("\"overallRating\":8.00")))
            .andExpect(jsonPath("$.progressState").value("FINISHED"))
            .andExpect(jsonPath("$.chapter").value(21))
            .andExpect(jsonPath("$.personalRating").value(8.5));
        as(owner, get(ENTRY, otherId)).andExpect(status().isNotFound());
        as(owner, get(ENTRY, Long.MAX_VALUE)).andExpect(status().isNotFound());
        as(owner, delete(ENTRY, otherId)).andExpect(status().isNoContent());
        as(otherUser, get(ENTRY, otherId)).andExpect(status().isOk()).andExpect(jsonPath("$.chapter").value(13));
    }

    @Test
    void combinesNormalizedLiteralTitleAndTypedFiltersWithStablePagination() throws Exception {
        String matchingTitle = title("Café %_ Alpha");
        long first = saveFilterFixture(owner, new Book(), matchingTitle, null, ProgressState.IN_PROGRESS);
        long second = saveFilterFixture(owner, new Book(), matchingTitle, RELEASE_DATE, ProgressState.IN_PROGRESS);
        long third = saveFilterFixture(owner, new Book(), title("Café %_ Beta"), null, ProgressState.IN_PROGRESS);
        saveFilterFixture(owner, new Book(), title("Café %% Wildcard"), null, ProgressState.IN_PROGRESS);
        saveFilterFixture(owner, new Manga(), title("Café %_ Other type"), null, ProgressState.IN_PROGRESS);
        saveFilterFixture(owner, new Book(), title("Café %_ Other state"), null, ProgressState.FINISHED);
        saveFilterFixture(otherUser, new Book(), title("Café %_ Other owner"), null, ProgressState.IN_PROGRESS);

        as(owner, filteredPage(0))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(header().string("Link", containsString("rel=\"next\"")))
            .andExpect(header().string("Link", containsString("mediaType=BOOK")))
            .andExpect(header().string("Link", containsString("progressState=IN_PROGRESS")))
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].media.id").value(first))
            .andExpect(jsonPath("$[1].media.id").value(second));
        as(owner, filteredPage(1))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(header().string("Link", containsString("rel=\"prev\"")))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].media.id").value(third));
        as(owner, filteredPage(2))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(jsonPath("$").isEmpty());
    }

    @ParameterizedTest
    @CsvSource({ "page,-1", "page,2147483647", "size,0", "size,101", "mediaType,UNKNOWN", "progressState,UNKNOWN" })
    void rejectsInvalidListParameters(String name, String value) throws Exception {
        as(owner, get(LIBRARY).param(name, value)).andExpect(status().isBadRequest());
    }

    @Test
    void addsAnExistingWorkWithDefaultTrackingAndPreservesTrackingOnRepeatedAdd() throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("Existing work"), null);
        saveEntry(otherUser, manga, ProgressState.IN_PROGRESS, 12, "9.5");

        as(owner, put(ENTRY, mediaId))
            .andExpect(status().isCreated())
            .andExpect(header().string(HttpHeaders.LOCATION, LIBRARY + "/" + mediaId))
            .andExpect(jsonPath("$.media.id").value(mediaId))
            .andExpect(jsonPath("$.media.inLibrary").value(true))
            .andExpect(jsonPath("$.progressState").value("TO_CONSUME"))
            .andExpect(jsonPath("$.chapter").doesNotExist())
            .andExpect(jsonPath("$.personalRating").doesNotExist());
        transactions.executeWithoutResult(status -> {
            LibraryEntry entry = libraryEntryRepository.findByUserIdAndMediaId(owner.getId(), mediaId).orElseThrow();
            entry.setProgressState(ProgressState.DROPPED);
            entry.updateProgress(null, null, 2, null, null);
            entry.setPersonalRating(new BigDecimal("6.5"));
        });

        as(owner, put(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("DROPPED"))
            .andExpect(jsonPath("$.chapter").value(2))
            .andExpect(jsonPath("$.personalRating").value(6.5));
        as(owner, createRequest(request("manga", title("Existing work"))))
            .andExpect(status().isOk())
            .andExpect(header().string(CATALOG_WORK_CREATED, "false"))
            .andExpect(jsonPath("$.progressState").value("DROPPED"))
            .andExpect(jsonPath("$.chapter").value(2))
            .andExpect(jsonPath("$.personalRating").value(6.5));
        as(owner, put(ENTRY, Long.MAX_VALUE)).andExpect(status().isNotFound());
        assertThat(entryCount(mediaId)).isEqualTo(2);
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource({ "anime,studio", "book,author", "comics,scenarist", "film,director", "manga,mangaka", "series,showrunner" })
    void createsAndReusesEveryCatalogSubtypeWithoutOverwritingSharedDetails(String mediaType, String subtypeField) throws Exception {
        String originalTitle = title("Café work");
        ObjectNode original = request(mediaType, originalTitle).put(subtypeField, "Original credit");
        original.putArray("genres").add("FANTASY");
        var response = as(owner, createRequest(original))
            .andExpect(status().isCreated())
            .andExpect(header().string(CATALOG_WORK_CREATED, "true"))
            .andExpect(jsonPath("$.progressState").value("TO_CONSUME"))
            .andExpect(jsonPath("$.media.mediaType").value(mediaType))
            .andExpect(jsonPath("$.media." + subtypeField).value("Original credit"))
            .andReturn()
            .getResponse();
        long mediaId = mediaId(response);
        assertThat(response.getHeader(HttpHeaders.LOCATION)).isEqualTo(LIBRARY + "/" + mediaId);

        as(otherUser, get(ENTRY, mediaId)).andExpect(status().isNotFound());
        String alternateTitle = "  " + title("CAFE\u0301\tWORK").toUpperCase(Locale.ROOT) + "  ";
        ObjectNode alternative = request(mediaType, alternateTitle).put(subtypeField, "Another credit").put("releaseState", "ONGOING");
        alternative.putArray("genres").add("COMEDY");
        as(otherUser, createRequest(alternative))
            .andExpect(status().isCreated())
            .andExpect(header().string(CATALOG_WORK_CREATED, "false"))
            .andExpect(jsonPath("$.media.id").value(mediaId))
            .andExpect(jsonPath("$.media.title").value(originalTitle))
            .andExpect(jsonPath("$.media." + subtypeField).value("Original credit"))
            .andExpect(jsonPath("$.media.releaseState").value("COMPLETE"))
            .andExpect(jsonPath("$.media.genres[0]").value("FANTASY"));
        as(otherUser, createRequest(alternative))
            .andExpect(status().isOk())
            .andExpect(header().string(CATALOG_WORK_CREATED, "false"))
            .andExpect(jsonPath("$.media.id").value(mediaId));
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
        assertThat(entryCount(mediaId)).isEqualTo(2);
    }

    @Test
    void treatsTheReleaseDateAndMediaTypeAsPartOfTheCatalogIdentity() throws Exception {
        String title = title("Same title");
        ObjectNode book = request("book", title);
        ObjectNode datedBook = book.deepCopy().put("releaseDate", RELEASE_DATE.toString());
        ObjectNode differentDate = book.deepCopy().put("releaseDate", RELEASE_DATE.plusYears(1).toString());
        ObjectNode manga = request("manga", title);

        long undatedId = create(owner, book);
        long datedId = create(owner, datedBook);
        long differentDateId = create(owner, differentDate);
        long mangaId = create(owner, manga);
        assertThat(List.of(undatedId, datedId, differentDateId, mangaId)).doesNotHaveDuplicates();
        assertThat(create(otherUser, datedBook)).isEqualTo(datedId);
        assertThat(create(otherUser, book.deepCopy().putNull("releaseDate"))).isEqualTo(undatedId);
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(4);
    }

    @Test
    void rejectsInvalidCreateRequestsWithoutCreatingCatalogOrLibraryEntries() throws Exception {
        ObjectNode valid = request("book", title("Invalid create"));

        as(owner, createRequest(valid.deepCopy().put("id", 1))).andExpect(status().isBadRequest());
        as(owner, createRequest(valid.deepCopy().put("mediaType", "unknown"))).andExpect(status().isBadRequest());
        as(owner, createRequest(valid.deepCopy().put("title", "\t\u00A0 "))).andExpect(status().isBadRequest());
        as(owner, createRequest(valid.deepCopy().putNull("releaseState"))).andExpect(status().isBadRequest());

        as(owner, get(LIBRARY))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$").isEmpty());
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).isEmpty();
    }

    @Test
    void removesOnlyTheCurrentEntryAndRetainsTheCatalogAfterTheLastRemoval() throws Exception {
        var manga = new Manga();
        String title = title("Kept in the catalog");
        long mediaId = saveMedia(manga, title, null);
        saveEntry(owner, manga, ProgressState.IN_PROGRESS, 4, "7.5");
        saveEntry(otherUser, manga, ProgressState.FINISHED, 12, "8.5");

        as(owner, delete(ENTRY, mediaId)).andExpect(status().isNoContent());
        as(owner, delete(ENTRY, mediaId)).andExpect(status().isNoContent());
        as(owner, get(ENTRY, mediaId)).andExpect(status().isNotFound());
        as(otherUser, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.chapter").value(12))
            .andExpect(jsonPath("$.personalRating").value(8.5))
            .andExpect(content().string(containsString("\"overallRating\":8.50")));
        assertThat(entryCount(mediaId)).isEqualTo(1);

        as(otherUser, delete(ENTRY, mediaId)).andExpect(status().isNoContent());
        as(otherUser, get("/api/catalog/{id}", mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(title))
            .andExpect(jsonPath("$.inLibrary").value(false))
            .andExpect(jsonPath("$.overallRating").doesNotExist());
        assertThat(entryCount(mediaId)).isZero();
    }

    @Test
    void updatesEveryProgressStateWithoutChangingPositionOrRating() throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("State changes"), null);
        saveEntry(owner, manga, ProgressState.TO_CONSUME, 4, "7.5");

        for (ProgressState target : List.of(
            ProgressState.IN_PROGRESS,
            ProgressState.FINISHED,
            ProgressState.IN_PROGRESS,
            ProgressState.DROPPED,
            ProgressState.DROPPED,
            ProgressState.TO_CONSUME
        )) {
            String payload =
                """
                {"progressState":"%s"}
                """.formatted(target);
            as(owner, trackingRequest(PROGRESS_STATE, mediaId, payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.media.id").value(mediaId))
                .andExpect(jsonPath("$.progressState").value(target.toString()))
                .andExpect(jsonPath("$.chapter").value(4))
                .andExpect(jsonPath("$.personalRating").value(7.5));
            as(owner, get(LIBRARY).param("progressState", target.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].progressState").value(target.toString()));
        }
    }

    @ParameterizedTest
    @MethodSource("positionRequests")
    void updatesAndClearsThePositionForEachSupportedMediaType(Media media, String position, String invalidPosition) throws Exception {
        long mediaId = saveMedia(media, title("Tracked position"), null);
        saveEntry(owner, media, ProgressState.DROPPED, null, "8.5");

        String saved = as(owner, trackingRequest(PROGRESS, mediaId, position))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("DROPPED"))
            .andExpect(jsonPath("$.personalRating").value(8.5))
            .andReturn()
            .getResponse()
            .getContentAsString();
        var positionFields = objectMapper.readTree(position).properties();
        var entry = objectMapper.readTree(saved);
        positionFields.forEach(field -> assertThat(entry.get(field.getKey())).isEqualTo(field.getValue()));

        as(owner, trackingRequest(PROGRESS, mediaId, invalidPosition)).andExpect(status().isBadRequest());
        as(owner, get(ENTRY, mediaId)).andExpect(status().isOk()).andExpect(content().json(saved));

        as(owner, delete(PROGRESS, mediaId)).andExpect(status().isNoContent());
        as(owner, delete(PROGRESS, mediaId)).andExpect(status().isNoContent());
        var cleared = as(owner, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("DROPPED"))
            .andExpect(jsonPath("$.personalRating").value(8.5));
        for (var field : positionFields) {
            cleared.andExpect(jsonPath("$." + field.getKey()).doesNotExist());
        }
    }

    static Stream<Arguments> positionRequests() {
        return Stream.of(
            Arguments.of(new Book(), "{\"page\":12}", "{\"chapter\":7}"),
            Arguments.of(new Comics(), "{\"volume\":2}", "{\"page\":12}"),
            Arguments.of(new Manga(), "{\"chapter\":7}", "{\"volume\":2}"),
            Arguments.of(new Anime(), "{\"season\":1,\"episode\":3}", "{\"season\":1}"),
            Arguments.of(new Series(), "{\"season\":2,\"episode\":4}", "{\"episode\":4}")
        );
    }

    @Test
    void rejectsAnyPositionForAFilmAndAllowsRepeatedClearing() throws Exception {
        long mediaId = saveMedia(new Film(), title("Film without position"), null);
        as(owner, put(ENTRY, mediaId)).andExpect(status().isCreated());

        as(owner, trackingRequest(PROGRESS, mediaId, "{\"page\":3}")).andExpect(status().isBadRequest());
        as(owner, trackingRequest(PROGRESS, mediaId, "{\"season\":1,\"episode\":3}")).andExpect(status().isBadRequest());
        as(owner, delete(PROGRESS, mediaId)).andExpect(status().isNoContent());
        as(owner, delete(PROGRESS, mediaId)).andExpect(status().isNoContent());
        as(owner, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("TO_CONSUME"))
            .andExpect(jsonPath("$.page").doesNotExist())
            .andExpect(jsonPath("$.season").doesNotExist())
            .andExpect(jsonPath("$.episode").doesNotExist());
    }

    @ParameterizedTest
    @CsvSource(
        delimiter = '|',
        value = {
            "progress-state | {}",
            "progress-state | {\"progressState\":null}",
            "progress-state | {\"progressState\":\"UNKNOWN\"}",
            "progress | {}",
            "progress | {\"chapter\":null}",
            "progress | {\"chapter\":0}",
            "progress | {\"chapter\":-1}",
            "progress | {\"chapter\":2.5}",
            "progress | {\"chapter\":\"3\"}",
            "progress | {\"chapter\":2147483648}",
            "progress | {\"page\":2,\"chapter\":3}",
            "rating | {}",
            "rating | {\"personalRating\":null}",
            "rating | {\"personalRating\":0.5}",
            "rating | {\"personalRating\":10.5}",
            "rating | {\"personalRating\":7.25}",
            "rating | {\"personalRating\":\"7.5\"}",
        }
    )
    void rejectsInvalidTrackingWithoutChangingTheEntry(String suffix, String payload) throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("Invalid tracking"), null);
        saveEntry(owner, manga, ProgressState.IN_PROGRESS, 4, "7.5");

        as(owner, trackingRequest(ENTRY + "/" + suffix, mediaId, payload))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        as(owner, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("IN_PROGRESS"))
            .andExpect(jsonPath("$.chapter").value(4))
            .andExpect(jsonPath("$.personalRating").value(7.5));
    }

    @Test
    void recalculatesTheCatalogMeanAfterRatingChangesAndClears() throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("Rating changes"), null);
        saveEntry(owner, manga, ProgressState.FINISHED, 4, null);
        saveEntry(otherUser, manga, ProgressState.IN_PROGRESS, 12, "8.5");

        as(owner, trackingRequest(RATING, mediaId, "{\"personalRating\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("FINISHED"))
            .andExpect(jsonPath("$.chapter").value(4))
            .andExpect(jsonPath("$.personalRating").value(1.0))
            .andExpect(jsonPath("$.media.overallRating").value(4.75));
        as(owner, trackingRequest(RATING, mediaId, "{\"personalRating\":10}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.personalRating").value(10.0))
            .andExpect(jsonPath("$.media.overallRating").value(9.25));
        as(otherUser, get("/api/catalog/{id}", mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.overallRating").value(9.25))
            .andExpect(jsonPath("$.personalRating").doesNotHaveJsonPath())
            .andExpect(jsonPath("$.progressState").doesNotHaveJsonPath());

        as(owner, delete(RATING, mediaId)).andExpect(status().isNoContent());
        as(owner, delete(RATING, mediaId)).andExpect(status().isNoContent());
        as(owner, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("FINISHED"))
            .andExpect(jsonPath("$.chapter").value(4))
            .andExpect(jsonPath("$.personalRating").doesNotExist())
            .andExpect(jsonPath("$.media.overallRating").value(8.5));
        as(otherUser, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("IN_PROGRESS"))
            .andExpect(jsonPath("$.chapter").value(12))
            .andExpect(jsonPath("$.personalRating").value(8.5));

        as(otherUser, delete(RATING, mediaId)).andExpect(status().isNoContent());
        as(owner, get("/api/catalog/{id}", mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.overallRating").doesNotHaveJsonPath());
    }

    @Test
    void neverCreatesAnEntryOrUsesAnotherAccountsEntryWhenMutating() throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("Untracked by the caller"), null);
        saveEntry(otherUser, manga, ProgressState.FINISHED, 12, "8.5");

        for (long missingId : new long[] { mediaId, Long.MAX_VALUE }) {
            as(owner, trackingRequest(PROGRESS_STATE, missingId, "{\"progressState\":\"DROPPED\"}")).andExpect(status().isNotFound());
            as(owner, trackingRequest(PROGRESS, missingId, "{\"chapter\":3}")).andExpect(status().isNotFound());
            as(owner, trackingRequest(RATING, missingId, "{\"personalRating\":5}")).andExpect(status().isNotFound());
            as(owner, delete(PROGRESS, missingId)).andExpect(status().isNotFound());
            as(owner, delete(RATING, missingId)).andExpect(status().isNotFound());
        }
        assertThat(entryCount(mediaId)).isEqualTo(1);
        as(otherUser, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("FINISHED"))
            .andExpect(jsonPath("$.chapter").value(12))
            .andExpect(jsonPath("$.personalRating").value(8.5));
    }

    @Test
    @Timeout(30)
    void preservesBothTrackingChangesWhenTwoRequestsWaitOnTheSameEntry() throws Exception {
        var manga = new Manga();
        long mediaId = saveMedia(manga, title("Concurrent tracking"), null);
        saveEntry(owner, manga, ProgressState.FINISHED, 4, "7.5");

        try (var executor = Executors.newFixedThreadPool(2)) {
            var requests = transactions.execute(status -> {
                jdbcTemplate.queryForObject(
                    "SELECT id FROM library_entry WHERE user_id = ? AND media_id = ? FOR UPDATE",
                    Long.class,
                    owner.getId(),
                    mediaId
                );
                var progress = executor.submit(() -> as(owner, trackingRequest(PROGRESS, mediaId, "{\"chapter\":15}")));
                var rating = executor.submit(() -> as(owner, trackingRequest(RATING, mediaId, "{\"personalRating\":9.5}")));
                await()
                    .pollInSameThread()
                    .atMost(Duration.ofSeconds(5))
                    .untilAsserted(() ->
                        assertThat(
                            jdbcTemplate.queryForObject(
                                """
                                SELECT COUNT(DISTINCT waiting.pid)
                                FROM pg_locks waiting
                                JOIN pg_locks target ON target.pid = waiting.pid
                                WHERE NOT waiting.granted AND target.relation = 'library_entry'::regclass
                                  AND target.database = (SELECT oid FROM pg_database WHERE datname = current_database())
                                """,
                                Integer.class
                            )
                        ).isEqualTo(2)
                    );
                return List.of(progress, rating);
            });
            requests.getFirst().get(10, TimeUnit.SECONDS).andExpect(status().isOk()).andExpect(jsonPath("$.chapter").value(15));
            requests.getLast().get(10, TimeUnit.SECONDS).andExpect(status().isOk()).andExpect(jsonPath("$.personalRating").value(9.5));
        }

        as(owner, get(ENTRY, mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.progressState").value("FINISHED"))
            .andExpect(jsonPath("$.chapter").value(15))
            .andExpect(jsonPath("$.personalRating").value(9.5));
    }

    @Test
    void rollsBackCatalogCreationWhenPostgreSqlRejectsTheLibraryInsert() throws Exception {
        String constraint = "ck_test_library_insert_" + testKey.replace("-", "");
        ObjectNode payload = request("book", title("Rolled back catalog work")).put("author", "Rollback test author");
        payload.putArray("genres").add("FANTASY");
        transactions.executeWithoutResult(status ->
            jdbcTemplate.execute(
                "ALTER TABLE library_entry ADD CONSTRAINT " + constraint + " CHECK (user_id <> " + owner.getId() + ") NOT VALID"
            )
        );
        try {
            as(owner, createRequest(payload))
                .andExpect(status().isInternalServerError())
                .andExpect(content().string(not(containsString(constraint))))
                .andExpect(content().string(not(containsString(testKey))));
            assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).isEmpty();
            as(owner, get(LIBRARY)).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        } finally {
            transactions.executeWithoutResult(status -> jdbcTemplate.execute("ALTER TABLE library_entry DROP CONSTRAINT " + constraint));
        }

        assertThat(create(owner, payload)).isPositive();
    }

    @ParameterizedTest
    @ValueSource(booleans = { true, false })
    @Timeout(30)
    void retriesTheRealPostgreSqlUniqueConflictForKnownAndUnknownReleaseDates(boolean hasReleaseDate) throws Exception {
        ObjectNode first = request("book", title("Concurrent work"));
        ObjectNode second = request("book", title("CONCURRENT  WORK").toUpperCase(Locale.ROOT));
        if (hasReleaseDate) {
            first.put("releaseDate", RELEASE_DATE.toString());
            second.put("releaseDate", RELEASE_DATE.toString());
        }
        var responses = raceAtCatalogInsert(first, second);

        assertThat(responses.stream().map(MockHttpServletResponse::getStatus)).containsExactly(201, 201);
        assertThat(responses.stream().map(response -> response.getHeader(CATALOG_WORK_CREATED))).containsExactlyInAnyOrder("true", "false");
        long mediaId = mediaId(responses.getFirst());
        assertThat(mediaId(responses.getLast())).isEqualTo(mediaId);
        assertThat(entryCount(mediaId)).isEqualTo(2);
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @Test
    @Timeout(30)
    void concurrentAddsOfTheSameWorkCreateOneEntryForTheAccount() throws Exception {
        long mediaId = saveMedia(new Book(), title("Concurrent add"), null);
        var responses = race(
            () -> as(owner, put(ENTRY, mediaId)).andReturn().getResponse(),
            () -> as(owner, put(ENTRY, mediaId)).andReturn().getResponse()
        );

        assertThat(responses.stream().map(MockHttpServletResponse::getStatus)).containsExactlyInAnyOrder(200, 201);
        assertThat(mediaId(responses.getFirst())).isEqualTo(mediaId);
        assertThat(mediaId(responses.getLast())).isEqualTo(mediaId);
        assertThat(entryCount(mediaId)).isEqualTo(1);
    }

    @Test
    @Timeout(30)
    void concurrentAddAndCatalogDeletionHaveConsistentOutcomes() throws Exception {
        long mediaId = saveMedia(new Book(), title("Concurrent deletion"), null);
        var responses = race(
            () -> as(owner, put(ENTRY, mediaId)).andReturn().getResponse(),
            () -> as(otherUser, delete("/api/catalog/{id}", mediaId)).andReturn().getResponse()
        );
        int addStatus = responses.getFirst().getStatus();
        int deleteStatus = responses.getLast().getStatus();

        if (addStatus == 201) {
            assertThat(deleteStatus).isEqualTo(409);
            assertThat(mediaRepository.existsById(mediaId)).isTrue();
            assertThat(entryCount(mediaId)).isEqualTo(1);
        } else {
            assertThat(addStatus).isEqualTo(404);
            assertThat(deleteStatus).isEqualTo(204);
            assertThat(mediaRepository.existsById(mediaId)).isFalse();
            assertThat(entryCount(mediaId)).isZero();
        }
    }

    @Test
    void readsMixedSubtypesAndTheirRelatedDataWithAConstantQueryCount() throws Exception {
        for (int index = 0; index < 12; index++) {
            Media media = index % 2 == 0 ? new Manga() : new Book();
            saveMedia(media, title("Query count %02d".formatted(index)), null);
            saveEntry(owner, media, ProgressState.FINISHED, null, "8");
        }

        var statistics = entityManager.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        assertThat(statistics.isStatisticsEnabled()).isTrue();
        long before = statistics.getPrepareStatementCount();
        as(owner, get(LIBRARY).param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "12"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].media.overallRating").value(8.0));
        long smallPageQueries = statistics.getPrepareStatementCount() - before;

        before = statistics.getPrepareStatementCount();
        as(owner, get(LIBRARY))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "12"))
            .andExpect(jsonPath("$.length()").value(10))
            .andExpect(jsonPath("$[0].media.mediaType").value("manga"))
            .andExpect(jsonPath("$[1].media.mediaType").value("book"))
            .andExpect(jsonPath("$[9].media.genres[0]").value("FANTASY"))
            .andExpect(jsonPath("$[9].media.overallRating").value(8.0));
        long defaultPageQueries = statistics.getPrepareStatementCount() - before;

        assertThat(smallPageQueries).isPositive();
        assertThat(defaultPageQueries).isEqualTo(smallPageQueries);
    }

    private MockHttpServletRequestBuilder filteredPage(int page) {
        return get(LIBRARY)
            .queryParam("title", "  " + title("CAFE\u0301\t %_").toUpperCase(Locale.ROOT) + "  ")
            .queryParam("mediaType", "BOOK")
            .queryParam("progressState", "IN_PROGRESS")
            .queryParam("size", "2")
            .queryParam("page", String.valueOf(page));
    }

    private User saveUser(String login) {
        var user = new User();
        user.setLogin(login);
        user.setActivated(true);
        user.setPassword("0".repeat(60));
        user.setCreatedBy("library-resource-test");
        entityManager.persist(user);
        return user;
    }

    private long saveMedia(Media media, String title, LocalDate releaseDate) {
        return transactions.execute(status -> {
            media.setTitle(title);
            media.setReleaseState(ReleaseState.COMPLETE);
            media.setReleaseDate(releaseDate);
            media.getGenres().add(genreRepository.findByName(MediaGenre.FANTASY).orElseThrow());
            entityManager.persist(media);
            return media.getId();
        });
    }

    private long saveFilterFixture(User user, Media media, String title, LocalDate releaseDate, ProgressState progressState) {
        long mediaId = saveMedia(media, title, releaseDate);
        saveEntry(user, media, progressState, null, null);
        return mediaId;
    }

    private void saveEntry(User user, Media media, ProgressState progressState, Integer chapter, String rating) {
        transactions.executeWithoutResult(status -> {
            var entry = new LibraryEntry(user, media, progressState);
            entry.updateProgress(null, null, chapter, null, null);
            if (rating != null) {
                entry.setPersonalRating(new BigDecimal(rating));
            }
            entityManager.persist(entry);
        });
    }

    private int entryCount(long mediaId) {
        return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM library_entry WHERE media_id = ?", Integer.class, mediaId);
    }

    private String title(String suffix) {
        return "Library " + testKey + " " + suffix;
    }

    @Test
    void personalCoverLifecycleKeepsSharedCoverAndOtherAccountsIndependent() throws Exception {
        byte[] shared = png(Color.BLUE);
        byte[] personal = png(Color.RED);
        byte[] replacement = png(Color.GREEN);
        String workTitle = title("Personal cover");
        ObjectNode work = request("book", workTitle);
        long id = create(owner, work.deepCopy().put("coverImage", Base64.getEncoder().encodeToString(shared)));
        byte[] sharedCover = mediaRepository.findCoverImage(id).orElseThrow();

        mockMvc.perform(get(COVER, id)).andExpect(status().isUnauthorized());
        mockMvc.perform(put(COVER, id).contentType(MediaType.IMAGE_PNG).content(personal)).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(COVER, id)).andExpect(status().isUnauthorized());
        as(otherUser, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(personal)).andExpect(status().isNotFound());
        as(otherUser, delete(COVER, id)).andExpect(status().isNotFound());
        as(owner, get(COVER, id)).andExpect(status().isNotFound());
        as(owner, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(personal)).andExpect(status().isNoContent());

        var personalResponse = as(owner, get(COVER, id))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.IMAGE_JPEG))
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
            .andExpect(header().stringValues(HttpHeaders.VARY, org.hamcrest.Matchers.hasItem(HttpHeaders.AUTHORIZATION)))
            .andReturn()
            .getResponse();
        String etag = personalResponse.getHeader(HttpHeaders.ETAG);
        assertThat(etag).isNotBlank();
        assertThat(personalResponse.getContentAsByteArray()).isNotEqualTo(sharedCover);
        as(owner, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotModified());
        as(otherUser, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotFound());
        mockMvc.perform(get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isUnauthorized());

        as(otherUser, put(ENTRY, id)).andExpect(status().isCreated());
        as(otherUser, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(personal)).andExpect(status().isNoContent());
        as(otherUser, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ETAG, not(etag)));

        as(owner, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(new byte[] { 1, 2, 3 })).andExpect(status().isBadRequest());
        as(owner, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(new byte[10 * 1024 * 1024 + 1])).andExpect(
            status().isBadRequest()
        );
        as(owner, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotModified());
        as(owner, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(replacement)).andExpect(status().isNoContent());
        as(owner, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ETAG, not(etag)));

        as(owner, get(ENTRY, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.media.hasCover").value(true))
            .andExpect(jsonPath("$.media.hasPersonalCover").value(true))
            .andExpect(jsonPath("$.media.personalCoverImage").doesNotHaveJsonPath());
        as(owner, delete(COVER, id)).andExpect(status().isNoContent());
        as(owner, delete(COVER, id)).andExpect(status().isNoContent());
        as(owner, get(ENTRY, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.media.hasCover").value(true))
            .andExpect(jsonPath("$.media.hasPersonalCover").value(false));
        as(owner, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotFound());
        as(owner, put(COVER, id).contentType(MediaType.IMAGE_PNG).content(replacement)).andExpect(status().isNoContent());
        as(owner, delete(ENTRY, id)).andExpect(status().isNoContent());
        as(owner, get(COVER, id)).andExpect(status().isNotFound());
        as(owner, put(ENTRY, id)).andExpect(status().isCreated()).andExpect(jsonPath("$.media.hasPersonalCover").value(false));
        as(otherUser, get(COVER, id)).andExpect(content().bytes(personalResponse.getContentAsByteArray()));
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).containsExactly(sharedCover);
    }

    @Test
    void creationStoresPersonalCoverOnlyForNewEntryWithoutOverwritingSharedData() throws Exception {
        String red = Base64.getEncoder().encodeToString(png(Color.RED));
        String blue = Base64.getEncoder().encodeToString(png(Color.BLUE));
        ObjectNode work = request("book", title("New personal creation")).put("author", "Original author");
        long id = create(owner, work.deepCopy().put("personalCoverImage", red));
        as(owner, get(ENTRY, id))
            .andExpect(jsonPath("$.media.hasCover").value(false))
            .andExpect(jsonPath("$.media.hasPersonalCover").value(true));
        byte[] original = as(owner, get(COVER, id)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        as(otherUser, get("/api/catalog/{mediaId}", id)).andExpect(jsonPath("$.hasPersonalCover").value(false));
        as(otherUser, createRequest(work.deepCopy().put("author", "Another author").put("personalCoverImage", blue)))
            .andExpect(status().isCreated())
            .andExpect(header().string(CATALOG_WORK_CREATED, "false"))
            .andExpect(jsonPath("$.media.id").value(id))
            .andExpect(jsonPath("$.media.author").value("Original author"))
            .andExpect(jsonPath("$.media.hasPersonalCover").value(true));
        as(owner, createRequest(work.deepCopy().put("personalCoverImage", blue)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.media.hasPersonalCover").value(true));
        as(owner, get(COVER, id)).andExpect(content().bytes(original));
        as(owner, createRequest(work.deepCopy().put("coverImage", blue))).andExpect(status().isOk());
        assertThat(mediaRepository.findCoverImage(id)).isEmpty();

        as(owner, createRequest(work.deepCopy().put("coverImage", blue).put("personalCoverImage", red))).andExpect(status().isBadRequest());
        String invalidTitle = title("Invalid personal image");
        as(owner, createRequest(request("book", invalidTitle).put("personalCoverImage", "AQID"))).andExpect(status().isBadRequest());
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(invalidTitle)).isEmpty();
    }

    private static byte[] png(Color color) throws Exception {
        var image = new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        try {
            graphics.setColor(color);
            graphics.fillRect(0, 0, image.getWidth(), image.getHeight());
        } finally {
            graphics.dispose();
        }
        try (var bytes = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", bytes);
            return bytes.toByteArray();
        }
    }

    private ObjectNode request(String mediaType, String title) {
        return objectMapper.createObjectNode().put("mediaType", mediaType).put("title", title).put("releaseState", "COMPLETE");
    }

    private MockHttpServletRequestBuilder createRequest(ObjectNode payload) {
        return post(LIBRARY).contentType(MediaType.APPLICATION_JSON).content(payload.toString());
    }

    private static MockHttpServletRequestBuilder trackingRequest(String path, long mediaId, String payload) {
        return put(path, mediaId).contentType(MediaType.APPLICATION_JSON).content(payload);
    }

    private long create(User user, ObjectNode payload) throws Exception {
        return mediaId(as(user, createRequest(payload)).andExpect(status().isCreated()).andReturn().getResponse());
    }

    private long mediaId(MockHttpServletResponse response) throws Exception {
        long id = objectMapper.readTree(response.getContentAsString()).path("media").path("id").asLong();
        assertThat(id).isPositive();
        return id;
    }

    private ResultActions as(User user, MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(
            request.with(
                jwt().jwt(token -> token.subject(user.getLogin())).authorities(new SimpleGrantedAuthority(AuthoritiesConstants.USER))
            )
        );
    }

    private List<MockHttpServletResponse> raceAtCatalogInsert(ObjectNode first, ObjectNode second) throws Exception {
        try (var executor = Executors.newFixedThreadPool(2)) {
            var requests = transactions.execute(status -> {
                // Lookups can finish while both inserts wait to enter PostgreSQL with the same catalog identity.
                jdbcTemplate.execute("LOCK TABLE media IN SHARE MODE");
                var firstResult = executor.submit(() -> as(owner, createRequest(first)).andReturn().getResponse());
                var secondResult = executor.submit(() -> as(otherUser, createRequest(second)).andReturn().getResponse());
                await()
                    .pollInSameThread()
                    .atMost(Duration.ofSeconds(5))
                    .untilAsserted(() ->
                        assertThat(
                            jdbcTemplate.queryForObject(
                                """
                                SELECT COUNT(*) FROM pg_locks
                                WHERE locktype = 'relation' AND relation = 'media'::regclass
                                  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
                                  AND mode = 'RowExclusiveLock' AND NOT granted
                                """,
                                Integer.class
                            )
                        ).isEqualTo(2)
                    );
                return List.of(firstResult, secondResult);
            });
            return List.of(requests.getFirst().get(10, TimeUnit.SECONDS), requests.getLast().get(10, TimeUnit.SECONDS));
        }
    }

    private static List<MockHttpServletResponse> race(Callable<MockHttpServletResponse> first, Callable<MockHttpServletResponse> second)
        throws Exception {
        var ready = new CountDownLatch(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var firstResult = executor.submit(() -> awaitPeerAndRun(ready, first));
            var secondResult = executor.submit(() -> awaitPeerAndRun(ready, second));
            return List.of(firstResult.get(10, TimeUnit.SECONDS), secondResult.get(10, TimeUnit.SECONDS));
        }
    }

    private static MockHttpServletResponse awaitPeerAndRun(CountDownLatch ready, Callable<MockHttpServletResponse> request)
        throws Exception {
        ready.countDown();
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
        return request.call();
    }
}
