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
import com.syht.vaultapp.domain.Book;
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
    private static final String ENTRY = LIBRARY + "/{mediaId}";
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
        mockMvc.perform(get(ENTRY, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(put(ENTRY, 1)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(LIBRARY).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(ENTRY, 1)).andExpect(status().isUnauthorized());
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
        as(otherUser, get("/api/manga/{id}", mediaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(title))
            .andExpect(jsonPath("$.inLibrary").value(false))
            .andExpect(jsonPath("$.overallRating").doesNotExist());
        assertThat(entryCount(mediaId)).isZero();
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
            () -> as(otherUser, delete("/api/book/{id}", mediaId)).andReturn().getResponse()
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

    private ObjectNode request(String mediaType, String title) {
        return objectMapper.createObjectNode().put("mediaType", mediaType).put("title", title).put("releaseState", "COMPLETE");
    }

    private MockHttpServletRequestBuilder createRequest(ObjectNode payload) {
        return post(LIBRARY).contentType(MediaType.APPLICATION_JSON).content(payload.toString());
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
