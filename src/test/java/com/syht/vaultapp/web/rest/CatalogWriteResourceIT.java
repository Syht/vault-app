package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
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
import com.syht.vaultapp.domain.LibraryEntry;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import jakarta.persistence.EntityManager;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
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
    properties = {
        "spring.datasource.hikari.maximum-pool-size=2",
        "spring.jpa.properties.hibernate.session_factory.statement_inspector=com.syht.vaultapp.web.rest.CatalogWriteResourceIT$SqlCapture",
        "springdoc.api-docs.enabled=true",
    }
)
class CatalogWriteResourceIT {

    private static final String CATALOG = "/api/catalog";
    private static final String WORK = CATALOG + "/{id}";
    private static final String COVER = WORK + "/cover";
    private static final String READER = "user";
    private static final String OTHER_READER = "admin";
    private static final String RELEASE_DATE = "2020-05-01";

    private final String testKey = UUID.randomUUID().toString();
    private final MockMvc mockMvc;
    private final ObjectMapper objectMapper;
    private final MediaRepository mediaRepository;
    private final GenreRepository genreRepository;
    private final LibraryEntryRepository libraryEntryRepository;
    private final UserRepository userRepository;
    private final EntityManager entityManager;
    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactions;

    @Autowired
    CatalogWriteResourceIT(
        MockMvc mockMvc,
        ObjectMapper objectMapper,
        MediaRepository mediaRepository,
        GenreRepository genreRepository,
        LibraryEntryRepository libraryEntryRepository,
        UserRepository userRepository,
        EntityManager entityManager,
        JdbcTemplate jdbcTemplate,
        PlatformTransactionManager transactionManager
    ) {
        this.mockMvc = mockMvc;
        this.objectMapper = objectMapper;
        this.mediaRepository = mediaRepository;
        this.genreRepository = genreRepository;
        this.libraryEntryRepository = libraryEntryRepository;
        this.userRepository = userRepository;
        this.entityManager = entityManager;
        this.jdbcTemplate = jdbcTemplate;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    @AfterEach
    void removeTestCatalogEntries() {
        transactions.executeWithoutResult(status -> {
            List<Media> media = mediaRepository.findByTitleContainingIgnoreCase(testKey);
            if (!media.isEmpty()) {
                entityManager
                    .createQuery("delete from LibraryEntry where media.id in :mediaIds")
                    .setParameter("mediaIds", media.stream().map(Media::getId).toList())
                    .executeUpdate();
                mediaRepository.deleteAll(media);
            }
        });
    }

    @ParameterizedTest
    @CsvSource({ "SCI_FI,9", "SLICE_OF_LIFE,23", "MARTIAL_ARTS,24", "POST_APOCALYPTIC,29" })
    void loadsTestGenresWithTheDatabaseEnumNamesAndExistingIds(MediaGenre genre, long id) {
        assertThat(genreRepository.findByName(genre).orElseThrow().getId()).isEqualTo(id);
    }

    @ParameterizedTest
    @CsvSource({ "anime,studio", "book,author", "comics,scenarist", "film,director", "manga,mangaka", "series,showrunner" })
    void createsReadsReplacesAndDeletesEverySubtype(String mediaType, String subtypeField) throws Exception {
        String title = title("Original");
        ObjectNode original = request(mediaType, title).put(subtypeField, "Original credit").put("coverImage", pngCover());
        original.putArray("genres").add("FANTASY").add("SCI-FI").add("SLICE OF LIFE").add("MARTIAL ARTS").add("POST-APOCALYPTIC");
        long id = create(original);
        byte[] optimized = mediaRepository.findCoverImage(id).orElseThrow();
        assertThat(optimized).startsWith((byte) 0xff, (byte) 0xd8);
        assertThat(optimized).isNotEqualTo(Base64.getDecoder().decode(original.get("coverImage").textValue()));

        as(READER, get(WORK, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.title").value(title))
            .andExpect(jsonPath("$.mediaType").value(mediaType))
            .andExpect(jsonPath("$.genres", containsInAnyOrder("FANTASY", "SCI-FI", "SLICE OF LIFE", "MARTIAL ARTS", "POST-APOCALYPTIC")))
            .andExpect(jsonPath("$." + subtypeField).value("Original credit"));

        String updatedTitle = title("Replacement");
        ObjectNode replacement = request(mediaType, updatedTitle)
            .put(subtypeField, "Updated credit")
            .put("releaseState", "ONGOING")
            .put("coverAction", "KEEP");
        replacement.putArray("genres").add("COMEDY");
        replace(READER, id, replacement)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.mediaType").value(mediaType))
            .andExpect(jsonPath("$." + subtypeField).value("Updated credit"))
            .andExpect(jsonPath("$.inLibrary").value(false));
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).containsExactly(optimized);
        as(READER, get(WORK, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(updatedTitle))
            .andExpect(jsonPath("$.releaseState").value("ONGOING"))
            .andExpect(jsonPath("$.genres", containsInAnyOrder("COMEDY")))
            .andExpect(jsonPath("$." + subtypeField).value("Updated credit"));
        as(READER, get(CATALOG).param("title", updatedTitle).param("genre", "COMEDY"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$[0].id").value(id));
        as(READER, get(CATALOG).param("title", title)).andExpect(jsonPath("$.length()").value(0));

        as(READER, delete(WORK, id)).andExpect(status().isNoContent());
        as(READER, get(WORK, id)).andExpect(status().isNotFound());
        assertThat(mediaRepository.findById(id)).isEmpty();
    }

    @Test
    void replacesOptionalMetadataWithoutChangingIdentityOrPersonalTracking() throws Exception {
        ObjectNode original = request("manga", title("Tracked"))
            .put("description", "Synopsis")
            .put("releaseDate", RELEASE_DATE)
            .put("endDate", "2024-12-01")
            .put("coverImage", pngCover())
            .put("mangaka", "Creator")
            .put("illustrator", "Artist")
            .put("chaptersCount", 100)
            .put("volumeCount", 10)
            .put("demographic", "SHONEN");
        original.putArray("genres").add("FANTASY");
        long id = create(original);
        var creationDate = mediaRepository.findById(id).orElseThrow().getCreationDate();
        assertThat(creationDate).isNotNull();
        long firstEntryId = addLibraryEntry(READER, id, ProgressState.IN_PROGRESS, 14, "7.5");
        long secondEntryId = addLibraryEntry(OTHER_READER, id, ProgressState.FINISHED, 100, "9");

        ObjectNode replacement = request("manga", title("Retitled")).put("id", id).put("inLibrary", false).put("overallRating", 1);
        replacement.putNull("description");
        replacement.putNull("illustrator");
        replace(READER, id, replacement)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.inLibrary").value(true))
            .andExpect(jsonPath("$.overallRating").value(8.25))
            .andExpect(jsonPath("$.personalRating").doesNotHaveJsonPath());

        as(OTHER_READER, get(WORK, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(title("Retitled")))
            .andExpect(jsonPath("$.mediaType").value("manga"))
            .andExpect(jsonPath("$.description").doesNotExist())
            .andExpect(jsonPath("$.releaseDate").doesNotExist())
            .andExpect(jsonPath("$.endDate").doesNotExist())
            .andExpect(jsonPath("$.coverImage").doesNotExist())
            .andExpect(jsonPath("$.mangaka").doesNotExist())
            .andExpect(jsonPath("$.illustrator").doesNotExist())
            .andExpect(jsonPath("$.chaptersCount").doesNotExist())
            .andExpect(jsonPath("$.volumeCount").doesNotExist())
            .andExpect(jsonPath("$.demographic").doesNotExist())
            .andExpect(jsonPath("$.genres").isEmpty())
            .andExpect(jsonPath("$.inLibrary").value(true))
            .andExpect(jsonPath("$.overallRating").value(8.25))
            .andExpect(jsonPath("$.personalRating").doesNotHaveJsonPath())
            .andExpect(jsonPath("$.chapter").doesNotHaveJsonPath());
        assertThat(mediaRepository.findById(id).orElseThrow().getCreationDate()).isEqualTo(creationDate);
        assertLibraryEntry(firstEntryId, id, READER, ProgressState.IN_PROGRESS, 14, "7.5");
        assertLibraryEntry(secondEntryId, id, OTHER_READER, ProgressState.FINISHED, 100, "9");
    }

    @Test
    void preservesAnUnchangedLegacyCoverAndOptimizesAReplacement() throws Exception {
        long id = create(request("film", title("Legacy cover")));
        String legacyCover = pngCover();
        byte[] legacyBytes = Base64.getDecoder().decode(legacyCover);
        transactions.executeWithoutResult(status -> jdbcTemplate.update("UPDATE media SET cover_image = ? WHERE id = ?", legacyBytes, id));
        as(READER, get(COVER, id))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.IMAGE_PNG))
            .andExpect(content().bytes(legacyBytes));

        ObjectNode unchanged = request("film", title("Edited work")).put("coverAction", "KEEP");
        replace(READER, id, unchanged)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasCover").value(true))
            .andExpect(jsonPath("$.coverImage").doesNotHaveJsonPath());
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).containsExactly(legacyBytes);
        replace(READER, id, unchanged.deepCopy().put("coverAction", "REPLACE").put("coverImage", legacyCover)).andExpect(status().isOk());
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).containsExactly(legacyBytes);

        ObjectNode replacement = request("film", title("New cover")).put("coverAction", "REPLACE").put("coverImage", pngCover(80, 120));
        replace(READER, id, replacement).andExpect(status().isOk());
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).startsWith((byte) 0xff, (byte) 0xd8);
    }

    @Test
    void servesAndRevalidatesTheBinaryCoverOnlyAfterAuthentication() throws Exception {
        long id = create(request("film", title("Binary cover")).put("coverImage", pngCover()));
        byte[] stored = mediaRepository.findCoverImage(id).orElseThrow();
        String tag = as(READER, get(COVER, id))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.IMAGE_JPEG))
            .andExpect(content().bytes(stored))
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("private")))
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-cache")))
            .andExpect(header().stringValues(HttpHeaders.VARY, hasItem(HttpHeaders.AUTHORIZATION)))
            .andReturn()
            .getResponse()
            .getHeader(HttpHeaders.ETAG);
        assertThat(tag).matches("\"[0-9a-f]{64}\"");

        mockMvc.perform(get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, tag)).andExpect(status().isUnauthorized());
        mockMvc
            .perform(get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, tag).header(HttpHeaders.AUTHORIZATION, "Bearer invalid"))
            .andExpect(status().isUnauthorized());
        as(READER, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, "\"different\", W/" + tag))
            .andExpect(status().isNotModified())
            .andExpect(header().string(HttpHeaders.ETAG, tag))
            .andExpect(header().stringValues(HttpHeaders.VARY, hasItem(HttpHeaders.AUTHORIZATION)))
            .andExpect(content().bytes(new byte[0]));
        as(READER, get(COVER, Long.MAX_VALUE).header(HttpHeaders.IF_NONE_MATCH, "*")).andExpect(status().isNotFound());

        ObjectNode details = request("film", title("Edited cover"));
        replace(READER, id, details.deepCopy().put("coverAction", "KEEP")).andExpect(status().isOk());
        as(READER, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, tag)).andExpect(status().isNotModified());

        ObjectNode replacement = details.deepCopy().put("coverAction", "REPLACE").put("coverImage", pngCover(80, 120));
        replace(READER, id, replacement).andExpect(status().isOk()).andExpect(jsonPath("$.hasCover").value(true));
        as(READER, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, tag))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ETAG, not(tag)));

        replace(READER, id, details.put("coverAction", "REMOVE")).andExpect(status().isOk()).andExpect(jsonPath("$.hasCover").value(false));
        as(READER, get(COVER, id).header(HttpHeaders.IF_NONE_MATCH, tag)).andExpect(status().isNotFound());
        assertThat(mediaRepository.findCoverImage(id)).isEmpty();
    }

    @Test
    void rejectsMissingOrInconsistentCoverActions() throws Exception {
        long id = create(request("book", title("Explicit action")).put("coverImage", pngCover()));
        ObjectNode details = request("book", title("Edited action"));
        as(READER, json(put(WORK, id), details)).andExpect(status().isBadRequest());
        replace(READER, id, details.deepCopy().put("coverAction", 2)).andExpect(status().isBadRequest());
        replace(READER, id, details.deepCopy().put("coverAction", "2")).andExpect(status().isBadRequest());
        replace(READER, id, details.deepCopy().put("coverAction", "REPLACE")).andExpect(status().isBadRequest());
        replace(READER, id, details.deepCopy().put("coverAction", "REMOVE").put("coverImage", pngCover())).andExpect(
            status().isBadRequest()
        );
        replace(READER, id, details.deepCopy().put("coverAction", "KEEP").put("coverImage", pngCover())).andExpect(status().isBadRequest());
        as(READER, get(WORK, id))
            .andExpect(jsonPath("$.title").value(title("Explicit action")))
            .andExpect(jsonPath("$.hasCover").value(true));
    }

    @Test
    void documentsFlatWriteBodiesAndMetadataOnlyResponses() throws Exception {
        mockMvc
            .perform(get("/v3/api-docs").with(jwt().authorities(new SimpleGrantedAuthority(AuthoritiesConstants.ADMIN))))
            .andExpect(status().isOk())
            .andExpect(
                jsonPath("$.paths['/api/catalog'].post.requestBody.content['application/json'].schema['$ref']").value(
                    "#/components/schemas/MediaCreateRequest"
                )
            )
            .andExpect(
                jsonPath("$.paths['/api/library/entries'].post.requestBody.content['application/json'].schema['$ref']").value(
                    "#/components/schemas/LibraryWorkCreateRequest"
                )
            )
            .andExpect(
                jsonPath("$.paths['/api/catalog/{mediaId}'].put.requestBody.content['application/json'].schema['$ref']").value(
                    "#/components/schemas/MediaReplaceRequest"
                )
            )
            .andExpect(jsonPath("$.components.schemas.MediaCreateRequest.allOf[0]['$ref']").value("#/components/schemas/MediaDTO"))
            .andExpect(jsonPath("$.components.schemas.MediaCreateRequest.allOf[1].properties.coverImage.format").value("byte"))
            .andExpect(
                jsonPath("$.components.schemas.MediaReplaceRequest.allOf[0]['$ref']").value("#/components/schemas/MediaCreateRequest")
            )
            .andExpect(jsonPath("$.components.schemas.MediaReplaceRequest.required", containsInAnyOrder("coverAction")))
            .andExpect(
                jsonPath(
                    "$.components.schemas.MediaReplaceRequest.allOf[1].properties.coverAction.enum",
                    containsInAnyOrder("KEEP", "REPLACE", "REMOVE")
                )
            )
            .andExpect(jsonPath("$.components.schemas.MediaDTO.properties.hasCover.type").value("boolean"))
            .andExpect(jsonPath("$.components.schemas.MediaDTO.properties.coverImage").doesNotHaveJsonPath());
    }

    @Test
    void readsCatalogAndLibraryMetadataWithoutSelectingBinaryCovers() throws Exception {
        String title = title("Covered library entry");
        long id = create(request("manga", title).put("coverImage", pngCover()));
        addLibraryEntry(READER, id, ProgressState.IN_PROGRESS, 3, "8");
        as(
            READER,
            put("/api/library/entries/{mediaId}/cover", id).contentType(MediaType.IMAGE_PNG).content(Base64.getDecoder().decode(pngCover()))
        ).andExpect(status().isNoContent());
        List<String> sql = new ArrayList<>();
        SqlCapture.statements.set(sql);
        try {
            as(READER, get(CATALOG).param("title", title))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].hasCover").value(true))
                .andExpect(jsonPath("$[0].coverImage").doesNotHaveJsonPath());
            as(READER, get(WORK, id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasCover").value(true))
                .andExpect(jsonPath("$.coverImage").doesNotHaveJsonPath());
            as(READER, get("/api/library/entries").param("title", title).param("progressState", "IN_PROGRESS"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].media.hasCover").value(true))
                .andExpect(jsonPath("$[0].media.coverImage").doesNotHaveJsonPath());
            as(READER, get("/api/library/entries/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.media.hasCover").value(true))
                .andExpect(jsonPath("$.media.coverImage").doesNotHaveJsonPath());
            as(READER, get("/api/library/summary")).andExpect(status().isOk());
            replace(READER, id, request("manga", title).put("coverAction", "KEEP")).andExpect(status().isOk());
        } finally {
            SqlCapture.statements.remove();
        }
        assertThat(sql).anySatisfy(statement -> assertThat(statement).contains("octet_length(", "cover_image"));
        assertThat(sql).anySatisfy(statement -> assertThat(statement).contains("octet_length(entry.personal_cover_image)"));
        assertThat(sql).allSatisfy(statement ->
            assertThat(statement.replaceAll("octet_length\\([^)]*cover_image\\)", "")).doesNotContain("cover_image")
        );
    }

    public static final class SqlCapture implements StatementInspector {

        private static final ThreadLocal<List<String>> statements = new ThreadLocal<>();

        @Override
        public String inspect(String sql) {
            List<String> captured = statements.get();
            if (captured != null) {
                captured.add(sql);
            }
            return sql;
        }
    }

    @Test
    void rejectsAnInvalidCoverWithoutReplacingTheStoredCover() throws Exception {
        ObjectNode valid = request("film", title("Cover")).put("coverImage", pngCover());
        long id = create(valid);
        byte[] stored = mediaRepository.findCoverImage(id).orElseThrow();
        ObjectNode invalid = request("film", title("Invalid cover")).put("coverImage", "AQID");
        send(READER, post(CATALOG), invalid)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("A JPEG or PNG cover is required"));
        replace(READER, id, invalid.put("coverAction", "REPLACE"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("A JPEG or PNG cover is required"));
        assertThat(mediaRepository.findCoverImage(id).orElseThrow()).containsExactly(stored);
    }

    static String pngCover() throws Exception {
        return pngCover(64, 96);
    }

    private static String pngCover(int width, int height) throws Exception {
        var output = new ByteArrayOutputStream();
        assertThat(ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", output)).isTrue();
        return Base64.getEncoder().encodeToString(output.toByteArray());
    }

    @ParameterizedTest
    @ValueSource(booleans = { true, false })
    void clearsGenresForExplicitNullOrEmptyArray(boolean sendNull) throws Exception {
        ObjectNode original = request("book", title("Genres"));
        original.putArray("genres").add("FANTASY");
        long id = create(original);
        ObjectNode replacement = request("book", title("Genres"));
        if (sendNull) {
            replacement.putNull("genres");
        } else {
            replacement.putArray("genres");
        }

        replace(READER, id, replacement).andExpect(status().isOk());
        as(READER, get(WORK, id)).andExpect(status().isOk()).andExpect(jsonPath("$.genres").isEmpty());
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = RELEASE_DATE)
    void returnsConflictForDuplicateNormalizedTitlesOnCreateAndUpdate(String date) throws Exception {
        String originalTitle = title("Édition originale");
        String normalizedMatch = "\t" + title("E\u0301DITION\u00A0  ORIGINALE") + " ";
        String distinctDate = date == null ? RELEASE_DATE : null;
        long originalId = create(request("manga", originalTitle).put("releaseDate", date));
        long editableId = create(request("manga", originalTitle).put("releaseDate", distinctDate));
        create(request("book", originalTitle).put("releaseDate", date));
        create(request("manga", originalTitle).put("releaseDate", "2021-05-01"));

        assertConflict(send(READER, post(CATALOG), request("manga", normalizedMatch).put("releaseDate", date)), "error.catalog.duplicate");
        assertConflict(
            replace(READER, editableId, request("manga", normalizedMatch).put("releaseDate", date).put("coverAction", "REMOVE")),
            "error.catalog.duplicate"
        );
        as(READER, get(WORK, editableId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(originalTitle))
            .andExpect(jsonPath("$.releaseDate").value(distinctDate));
        as(READER, get(WORK, originalId)).andExpect(status().isOk());
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(4);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = RELEASE_DATE)
    @Timeout(30)
    void returnsOneCreatedAndOneConflictForConcurrentDuplicateRequests(String date) throws Exception {
        CountDownLatch writersReady = new CountDownLatch(2);
        String title = title("Concurrent");
        try (var executor = Executors.newFixedThreadPool(2)) {
            ObjectNode original = request("film", title).put("releaseDate", date);
            ObjectNode duplicate = request("film", " " + title.toUpperCase(Locale.ROOT)).put("releaseDate", date);
            var first = executor.submit(() -> createConcurrently(original, writersReady));
            var second = executor.submit(() -> createConcurrently(duplicate, writersReady));

            assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS))).containsExactlyInAnyOrder(201, 409);
        }
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @Test
    @Timeout(30)
    void concurrentFirstUseOfAGenreCreatesOneSharedRow() throws Exception {
        // The test fixtures seed every genre. Temporarily reserve an unused row to test first use.
        long seedGenreId = transactions.execute(status ->
            jdbcTemplate.queryForObject(
                """
                update genre set name = ? where name = 'STEAMPUNK'
                and not exists (select 1 from media_genre where genre_id = genre.id)
                returning id
                """,
                Long.class,
                testKey
            )
        );
        try {
            CountDownLatch writersReady = new CountDownLatch(2);
            ObjectNode firstPayload = request("film", title("First genre use"));
            firstPayload.putArray("genres").add("STEAMPUNK");
            ObjectNode secondPayload = request("book", title("Second genre use"));
            secondPayload.putArray("genres").add("STEAMPUNK");
            try (var executor = Executors.newFixedThreadPool(2)) {
                var first = executor.submit(() -> createConcurrently(firstPayload, writersReady));
                var second = executor.submit(() -> createConcurrently(secondPayload, writersReady));
                assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS))).containsExactly(201, 201);
            }
            long genreId = genreRepository.findByName(MediaGenre.STEAMPUNK).orElseThrow().getId();
            assertThat(genreId).isNotEqualTo(seedGenreId);
            assertThat(
                jdbcTemplate.queryForObject("select count(*) from media_genre where genre_id = ?", Integer.class, genreId)
            ).isEqualTo(2);
        } finally {
            removeTestCatalogEntries();
            transactions.executeWithoutResult(status -> {
                jdbcTemplate.update("delete from genre where name = 'STEAMPUNK'");
                jdbcTemplate.update("update genre set name = 'STEAMPUNK' where id = ?", seedGenreId);
            });
        }
    }

    @Test
    void preservesAnExistingWorkWhenItsTypeCannotBeReplaced() throws Exception {
        ObjectNode original = request("manga", title("Original work")).put("mangaka", "Original creator");
        long id = create(original);
        ObjectNode replacement = request("book", title("Replacement work")).put("author", "Proposed creator");

        replace(READER, id, replacement).andExpect(status().isBadRequest());
        replace(READER, Long.MAX_VALUE, replacement).andExpect(status().isNotFound());
        as(READER, get(WORK, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mediaType").value("manga"))
            .andExpect(jsonPath("$.title").value(original.get("title").asText()))
            .andExpect(jsonPath("$.mangaka").value("Original creator"))
            .andExpect(jsonPath("$.author").doesNotHaveJsonPath());
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @Test
    void protectsReferencedMediaAndSharedGenres() throws Exception {
        ObjectNode tracked = request("manga", title("Tracked manga"));
        tracked.putArray("genres").add("FANTASY");
        ObjectNode book = request("book", title("Shared genre"));
        book.putArray("genres").add("FANTASY");
        long mangaId = create(tracked);
        long bookId = create(book);
        long genreId = genreRepository.findByName(MediaGenre.FANTASY).orElseThrow().getId();
        long entryId = addLibraryEntry(OTHER_READER, mangaId, ProgressState.IN_PROGRESS, 2, "8");

        as(READER, delete(WORK, Long.MAX_VALUE)).andExpect(status().isNotFound());
        assertConflict(as(READER, delete(WORK, mangaId)), "error.catalog.referenced");
        as(READER, get(WORK, mangaId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value(tracked.get("title").asText()))
            .andExpect(jsonPath("$.genres[0]").value("FANTASY"))
            .andExpect(jsonPath("$.inLibrary").value(false));

        libraryEntryRepository.deleteById(entryId);
        as(READER, get(WORK, mangaId)).andExpect(status().isOk());
        as(READER, delete(WORK, mangaId)).andExpect(status().isNoContent());
        as(READER, get(WORK, bookId)).andExpect(status().isOk()).andExpect(jsonPath("$.genres[0]").value("FANTASY"));
        assertThat(genreRepository.findByName(MediaGenre.FANTASY)).get().extracting(genre -> genre.getId()).isEqualTo(genreId);
        assertThat(jdbcTemplate.queryForObject("select count(*) from media_genre where media_id = ?", Integer.class, mangaId)).isZero();
    }

    @Test
    @Timeout(30)
    void translatesTheDeleteForeignKeyConflictWhenAReferenceCommitsDuringDeletion() throws Exception {
        long id = create(request("manga", title("Concurrent reference")));
        try (var executor = Executors.newSingleThreadExecutor()) {
            var deletingRequest = transactions.execute(status -> {
                addLibraryEntry(OTHER_READER, id, ProgressState.IN_PROGRESS, 3, "8");
                entityManager.flush();
                int referencingSession = jdbcTemplate.queryForObject("select pg_backend_pid()", Integer.class);

                var deletion = executor.submit(() -> {
                    assertConflict(as(READER, delete(WORK, id)), "error.catalog.referenced");
                    return null;
                });
                // The library row is invisible to the precheck until this transaction commits.
                await()
                    .pollInSameThread()
                    .atMost(Duration.ofSeconds(10))
                    .until(() -> {
                        jdbcTemplate.execute("select pg_stat_clear_snapshot()");
                        return jdbcTemplate.queryForObject(
                            """
                            select exists (select 1 from pg_stat_activity
                            where ? = any(pg_blocking_pids(pid)) and query like 'delete from media where %')
                            """,
                            Boolean.class,
                            referencingSession
                        );
                    });
                return deletion;
            });
            deletingRequest.get(10, TimeUnit.SECONDS);
        }
        as(OTHER_READER, get(WORK, id)).andExpect(status().isOk()).andExpect(jsonPath("$.inLibrary").value(true));
    }

    @Test
    void rejectsAnonymousRequestsAndInvalidWriteData() throws Exception {
        ObjectNode payload = request("manga", title("Validation"));
        long id = create(payload);
        mockMvc.perform(json(post(CATALOG), payload)).andExpect(status().isUnauthorized());
        mockMvc.perform(json(put(WORK, id), payload)).andExpect(status().isUnauthorized());
        mockMvc.perform(delete(WORK, id)).andExpect(status().isUnauthorized());

        send(READER, post(CATALOG), payload.deepCopy().put("id", id)).andExpect(status().isBadRequest());
        replace(READER, id, payload.deepCopy().put("id", id + 1)).andExpect(status().isBadRequest());
        send(READER, post(CATALOG), payload.deepCopy().put("title", "\t\u00A0 ")).andExpect(status().isBadRequest());
        replace(READER, id, payload.deepCopy().put("title", "a".repeat(256))).andExpect(status().isBadRequest());
        replace(READER, id, payload.deepCopy().putNull("releaseState")).andExpect(status().isBadRequest());
        ObjectNode nullGenre = payload.deepCopy();
        nullGenre.putArray("genres").addNull();
        replace(READER, id, nullGenre).andExpect(status().isBadRequest());
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @Test
    void rejectsMissingNullAndUnknownDiscriminators() throws Exception {
        ObjectNode payload = request("manga", title("Discriminator validation"));
        long id = create(payload);
        ObjectNode missing = payload.deepCopy();
        missing.remove("mediaType");
        for (ObjectNode invalid : List.of(missing, payload.deepCopy().putNull("mediaType"), payload.deepCopy().put("mediaType", "game"))) {
            send(READER, post(CATALOG), invalid).andExpect(status().isBadRequest());
            replace(READER, id, invalid).andExpect(status().isBadRequest());
        }
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    @Test
    void rejectsUnsupportedStorageValuesWithoutPersistingPartialChanges() throws Exception {
        ObjectNode valid = request("film", title("Storage validation")).put("director", "Original director").put("budget", 42);
        long id = create(valid);
        ObjectNode oversized = valid.deepCopy().put("director", "Director ".repeat(40));
        replace(READER, id, oversized)
            .andExpect(status().isBadRequest())
            .andExpect(content().string(not(containsString("character varying"))));
        replace(READER, id, valid.deepCopy().put("budget", new BigDecimal("1e15"))).andExpect(status().isBadRequest());
        send(READER, post(CATALOG), request("film", title("Invalid budget")).put("budget", new BigDecimal("1e400"))).andExpect(
            status().isBadRequest()
        );

        as(READER, get(WORK, id))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.director").value("Original director"))
            .andExpect(jsonPath("$.budget").value(42.0));
        assertThat(mediaRepository.findByTitleContainingIgnoreCase(testKey)).hasSize(1);
    }

    private void assertConflict(ResultActions result, String messageKey) throws Exception {
        result
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.status").value(409))
            .andExpect(jsonPath("$.message").value(messageKey))
            .andExpect(content().string(not(containsString(testKey))))
            .andExpect(content().string(not(containsString("ux_media_"))))
            .andExpect(content().string(not(containsString("library_entry"))));
    }

    private int createConcurrently(ObjectNode payload, CountDownLatch writersReady) throws Exception {
        writersReady.countDown();
        assertThat(writersReady.await(5, TimeUnit.SECONDS)).isTrue();
        var response = send(READER, post(CATALOG), payload).andReturn().getResponse();
        if (response.getStatus() == 409) {
            var problem = objectMapper.readTree(response.getContentAsString());
            assertThat(problem.path("status").asInt()).isEqualTo(409);
            assertThat(problem.path("message").asText()).isEqualTo("error.catalog.duplicate");
            assertThat(response.getContentAsString()).doesNotContain("ux_media_", testKey);
        }
        return response.getStatus();
    }

    private long create(ObjectNode payload) throws Exception {
        var response = send(READER, post(CATALOG), payload)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.mediaType").value(payload.get("mediaType").asText()))
            .andExpect(jsonPath("$.inLibrary").value(false))
            .andExpect(jsonPath("$.overallRating").doesNotHaveJsonPath())
            .andReturn()
            .getResponse();
        long id = objectMapper.readTree(response.getContentAsString()).path("id").asLong();
        assertThat(id).isPositive();
        assertThat(response.getHeader(HttpHeaders.LOCATION)).isEqualTo(CATALOG + "/" + id);
        return id;
    }

    private long addLibraryEntry(String login, long mediaId, ProgressState state, int chapter, String rating) {
        return transactions.execute(status -> {
            var entry = new LibraryEntry(
                userRepository.findOneByLogin(login).orElseThrow(),
                mediaRepository.getReferenceById(mediaId),
                state
            );
            entry.updateProgress(null, null, chapter, null, null);
            entry.setPersonalRating(new BigDecimal(rating));
            return libraryEntryRepository.save(entry).getId();
        });
    }

    private void assertLibraryEntry(long entryId, long mediaId, String login, ProgressState state, int chapter, String rating) {
        transactions.executeWithoutResult(status -> {
            LibraryEntry entry = libraryEntryRepository.findById(entryId).orElseThrow();
            assertThat(entry.getMedia().getId()).isEqualTo(mediaId);
            assertThat(entry.getUser().getLogin()).isEqualTo(login);
            assertThat(entry.getProgressState()).isEqualTo(state);
            assertThat(entry.getChapter()).isEqualTo(chapter);
            assertThat(entry.getPersonalRating()).isEqualByComparingTo(rating);
        });
    }

    private String title(String suffix) {
        return "Catalog write " + testKey + " " + suffix;
    }

    private ObjectNode request(String mediaType, String title) {
        return objectMapper.createObjectNode().put("mediaType", mediaType).put("title", title).put("releaseState", "COMPLETE");
    }

    private ResultActions send(String login, MockHttpServletRequestBuilder request, ObjectNode payload) throws Exception {
        return as(login, json(request, payload));
    }

    private ResultActions replace(String login, long id, ObjectNode payload) throws Exception {
        ObjectNode body = payload.has("coverAction") ? payload : payload.deepCopy().put("coverAction", "KEEP");
        return send(login, put(WORK, id), body);
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, ObjectNode payload) {
        return request.contentType(MediaType.APPLICATION_JSON).content(payload.toString());
    }

    private ResultActions as(String login, MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(
            request.with(jwt().jwt(token -> token.subject(login)).authorities(new SimpleGrantedAuthority(AuthoritiesConstants.USER)))
        );
    }
}
