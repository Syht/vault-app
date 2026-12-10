package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.BookDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.api.model.SeriesDTO;
import com.syht.vaultapp.service.external.ExternalMediaException;
import com.syht.vaultapp.service.external.ExternalMediaProvider;
import com.syht.vaultapp.service.external.WikidataProvider;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

@IntegrationTest
@AutoConfigureMockMvc
@Import(ExternalMediaResourceIT.Providers.class)
@TestPropertySource(
    properties = {
        "application.external-media.providers.fixture=true",
        "application.external-media.providers.wikidata=true",
        "application.external-media.providers.open-library=true",
        "application.external-media.open-library-contact-email=",
    }
)
class ExternalMediaResourceIT {

    private static final String EXTERNAL = "/api/external-media";
    private static final String LIBRARY = "/api/library/entries";
    private static final String JSON = "application/json";
    private static final URI SOURCE = URI.create("https://provider.example/catalog");

    private final MockMvc mvc;
    private final ObjectMapper objectMapper;
    private final JdbcTemplate jdbc;
    private final Fixture provider;

    @SpyBean
    private WikidataProvider wikidata;

    @Autowired
    ExternalMediaResourceIT(MockMvc mvc, ObjectMapper objectMapper, JdbcTemplate jdbc, @Qualifier("fixture") Fixture provider) {
        this.mvc = mvc;
        this.objectMapper = objectMapper;
        this.jdbc = jdbc;
        this.provider = provider;
    }

    @Test
    void selectsEnabledProviderAndLeavesSearchAndPreviewTransient() throws Exception {
        var before = counts();
        mvc
            .perform(get(EXTERNAL + "/search").param("mediaType", "BOOK").param("query", "  novel  ").with(account("user")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].reference.provider").value("fixture"))
            .andExpect(jsonPath("$[0].reference.externalId").value("/works/novel"));
        mvc
            .perform(previewRequest("/works/unsafe").with(account("user")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.releaseYear").value(1980))
            .andExpect(jsonPath("$.fields.releaseDate").doesNotExist())
            .andExpect(jsonPath("$.fields.description").doesNotExist())
            .andExpect(jsonPath("$.fields.author").value("Provider value"));
        assertThat(counts()).isEqualTo(before);
        mvc
            .perform(
                get(EXTERNAL + "/preview")
                    .param("mediaType", "BOOK")
                    .param("provider", "disabled")
                    .param("namespace", "work")
                    .param("externalId", "/works/novel")
                    .with(account("user"))
            )
            .andExpect(status().isServiceUnavailable());
    }

    @Test
    void requiresAuthenticationAndReportsProviderErrorsWithoutDiagnosticContent() throws Exception {
        mvc.perform(get(EXTERNAL + "/search").param("mediaType", "BOOK").param("query", "novel")).andExpect(status().isUnauthorized());
        mvc
            .perform(previewRequest("rate-limited").with(account("user")))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.message").value("error.externalMedia.rate_limited"))
            .andExpect(jsonPath("$.detail").value("The external metadata provider rate limit was reached"));
        mvc.perform(previewRequest("unknown-rights").with(account("user"))).andExpect(status().isUnprocessableEntity());
    }

    @Test
    void distinguishesProviderAvailabilityWithoutContactingUpstream() throws Exception {
        mvc.perform(get(EXTERNAL + "/providers")).andExpect(status().isUnauthorized());
        mvc
            .perform(get(EXTERNAL + "/providers").with(account("user")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.provider == 'open-library' && @.mediaType == 'book')].status", containsInAnyOrder("MISCONFIGURED")))
            .andExpect(jsonPath("$[?(@.provider == 'wikidata')].status", containsInAnyOrder("READY", "READY", "READY", "READY")))
            .andExpect(jsonPath("$[?(@.provider == 'tvmaze' && @.mediaType == 'series')].status", containsInAnyOrder("DISABLED")));
        mvc
            .perform(
                get(EXTERNAL + "/preview")
                    .param("mediaType", "BOOK")
                    .param("provider", "open-library")
                    .param("namespace", "work")
                    .param("externalId", "OL1W")
                    .with(account("user"))
            )
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.message").value("error.externalMedia.misconfigured"));
    }

    @ParameterizedTest
    @CsvSource(
        {
            "FILM, Q1000754321, Q11424, P2047, http://www.wikidata.org/entity/Q7727, duration",
            "ANIME, Q1000754322, Q63952888, P1113, 1, episodesCount",
            "COMICS, Q1000754323, Q14406742, P2635, http://www.wikidata.org/entity/Q1238720, volumeCount",
        }
    )
    void importsWikidataFactsAndReusesTheCanonicalQidWithoutOverwriting(
        MediaType type,
        String qid,
        String mediaClass,
        String property,
        String unit,
        String field
    ) throws Exception {
        var client = RestClient.builder();
        var server = MockRestServiceServer.bindTo(client).build();
        server
            .expect(ExpectedCount.times(3), queryParam("action", "wbgetentities"))
            .andExpect(queryParam("ids", qid))
            .andRespond(
                withSuccess(
                    """
                    {"entities":{"%1$s":{"id":"%1$s","labels":{"fr":{"value":"Wikidata item"}},
                     "claims":{"P31":[{"rank":"normal","mainsnak":{"snaktype":"value","datavalue":{"value":{"id":"%2$s"}}}}],
                     "%3$s":[{"rank":"normal","mainsnak":{"snaktype":"value","datavalue":{"value":{
                     "amount":"+120","unit":"%4$s"}}}}]}}}}
                    """.formatted(qid, mediaClass, property, unit),
                    org.springframework.http.MediaType.APPLICATION_JSON
                )
            );
        var deterministicClient = client.build();
        var adapter = new WikidataProvider();
        doAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return adapter.preview(deterministicClient, type, "item", qid);
        })
            .when(wikidata)
            .preview(any(RestClient.class), eq(type), eq("item"), eq(qid), isNull());

        var preview = body(
            mvc
                .perform(
                    get(EXTERNAL + "/preview")
                        .param("mediaType", type.name())
                        .param("provider", "wikidata")
                        .param("namespace", "item")
                        .param("externalId", qid)
                        .with(account("user"))
                )
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fields." + field).value(120))
                .andReturn()
                .getResponse()
                .getContentAsString()
        );
        var request = objectMapper.createObjectNode().put("revision", preview.path("revision").asText());
        request.set("reference", preview.path("reference"));
        String editedTitle = "Wikidata user title " + UUID.randomUUID();
        var media = request
            .putObject("media")
            .put("mediaType", type.name().toLowerCase(java.util.Locale.ROOT))
            .put("title", editedTitle)
            .put("releaseState", "COMPLETE")
            .put(field, 120);
        var first = confirm(request, "user").andExpect(status().isCreated()).andReturn();
        long id = body(first.getResponse().getContentAsString()).at("/media/id").longValue();
        media.put("title", "Unrelated second proposal").put(field, 90);
        confirm(request, "admin")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.id").value(id))
            .andExpect(jsonPath("$.media.title").value(editedTitle))
            .andExpect(jsonPath("$.media." + field).value(120));
        var attribution = body(
            jdbc.queryForObject(
                "select imported_fields::text from external_media_reference where provider = 'wikidata' and namespace = 'item' and external_id = ?",
                String.class,
                qid
            )
        );
        assertThat(attribution.at("/" + field + "/license").asText()).isEqualTo("CC0-1.0");
        assertThat(attribution.at("/" + field + "/sourceUrl").asText()).isEqualTo("https://www.wikidata.org/wiki/" + qid);
        assertThat(attribution.has("title")).isFalse();
        server.verify();
    }

    @Test
    void preservesEditsSourceAndTrackingWhenTwoAccountsImportTheSameWork() throws Exception {
        String externalId = UUID.randomUUID().toString();
        var preview = preview(externalId);
        var ownerBody = confirmation(preview, "User edited " + externalId);
        ((ObjectNode) ownerBody.get("media")).put("description", "User description");
        ownerBody.put("descriptionDerivedFromProvider", false);
        var first = confirm(ownerBody, "user")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.title").value("User edited " + externalId))
            .andExpect(jsonPath("$.media.description").value("User description"))
            .andExpect(jsonPath("$.media.releaseDate").doesNotExist())
            .andReturn();
        long mediaId = body(first.getResponse().getContentAsString()).at("/media/id").longValue();
        String fields = jdbc.queryForObject(
            "select imported_fields::text from external_media_reference where external_id = ?",
            String.class,
            externalId
        );
        assertThat(body(fields).has("title")).isFalse();
        assertThat(body(fields).has("description")).isFalse();
        assertThat(body(fields).at("/author/license").asText()).isEqualTo("CC0-1.0");
        mvc
            .perform(put(LIBRARY + "/" + mediaId + "/rating").with(account("user")).contentType(JSON).content("{\"personalRating\":8.5}"))
            .andExpect(status().isOk());

        confirm(confirmation(preview, "Different proposed title"), "admin")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.id").value(mediaId))
            .andExpect(jsonPath("$.media.title").value("User edited " + externalId))
            .andExpect(jsonPath("$.personalRating").doesNotExist());
        confirm(ownerBody, "user").andExpect(status().isOk()).andExpect(jsonPath("$.personalRating").value(8.5));

        var anotherReference = preview("alias-" + externalId);
        confirm(confirmation(anotherReference, "User edited " + externalId), "user")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.media.id").value(mediaId));
        assertThat(jdbc.queryForObject("select count(*) from external_media_reference where media_id = ?", Long.class, mediaId)).isEqualTo(
            2
        );
        assertThat(
            jdbc.queryForObject(
                "select imported_fields::text from external_media_reference where external_id = ?",
                String.class,
                "alias-" + externalId
            )
        ).isEqualTo("{}");
    }

    @Test
    void rejectsImportWhenTheExternalReferenceAndExactCatalogIdentityDisagree() throws Exception {
        String externalId = UUID.randomUUID().toString();
        var source = preview(externalId);
        var original = confirmation(source, "Imported " + externalId);
        long importedId = importedMediaId(original, "user");
        var rename = original.withObject("/media").deepCopy().put("title", "Renamed " + externalId).put("coverAction", "KEEP");
        mvc
            .perform(put("/api/catalog/" + importedId).contentType(JSON).content(rename.toString()).with(account("user")))
            .andExpect(status().isOk());

        var manual = original.withObject("/media").deepCopy().put("title", "Manual work " + externalId).put("author", "Manual author");
        var created = mvc
            .perform(post("/api/catalog").contentType(JSON).content(manual.toString()).with(account("user")))
            .andExpect(status().isCreated())
            .andReturn();
        long manualId = body(created.getResponse().getContentAsString()).path("id").longValue();
        var collision = confirmation(source, "MANUAL   WORK " + externalId).put("personalCoverImage", png(Color.RED));
        var before = counts();
        confirm(collision, "admin")
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("error.externalMedia.reference_conflict"));
        assertThat(counts()).isEqualTo(before);
        mvc
            .perform(get("/api/catalog/" + manualId).with(account("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.author").value("Manual author"));

        collision.withObject("/media").put("releaseDate", "1980-01-01");
        confirm(collision, "admin")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.id").value(importedId))
            .andExpect(jsonPath("$.media.title").value("Renamed " + externalId))
            .andExpect(jsonPath("$.media.releaseDate").doesNotExist());
    }

    @ParameterizedTest
    @EnumSource(MediaType.class)
    void importsEditedDetailsThroughTheExistingMediaSubtypes(MediaType type) throws Exception {
        String externalId = UUID.randomUUID().toString();
        String discriminator = type.name().toLowerCase(Locale.ROOT);
        String field =
            switch (type) {
                case ANIME -> "studio";
                case BOOK -> "author";
                case COMICS -> "publisher";
                case FILM -> "director";
                case MANGA -> "mangaka";
                case SERIES -> "network";
            };
        var result = mvc
            .perform(
                get(EXTERNAL + "/preview")
                    .param("mediaType", type.name())
                    .param("provider", "fixture")
                    .param("namespace", "work")
                    .param("externalId", externalId)
                    .with(account("user"))
            )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fields." + field).value("Provider value"))
            .andReturn();
        var preview = body(result.getResponse().getContentAsString());
        var request = objectMapper.createObjectNode().put("revision", preview.get("revision").asText());
        request.set("reference", preview.get("reference"));
        request.set(
            "media",
            objectMapper
                .createObjectNode()
                .put("mediaType", discriminator)
                .put("title", "Subtype " + externalId)
                .put("releaseState", "COMPLETE")
                .put(field, "Edited value")
        );
        confirm(request, "user")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.mediaType").value(discriminator))
            .andExpect(jsonPath("$.media." + field).value("Edited value"));
    }

    @Test
    void attributesEditedProviderDescriptionByDefault() throws Exception {
        String externalId = UUID.randomUUID().toString();
        var request = confirmation(preview(externalId), "Description edit " + externalId);
        ((ObjectNode) request.get("media")).put("description", "Adapted provider description");
        confirm(request, "user")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.description").value("Adapted provider description"));
        String fields = jdbc.queryForObject(
            "select imported_fields::text from external_media_reference where external_id = ?",
            String.class,
            externalId
        );
        assertThat(body(fields).at("/description/license").asText()).isEqualTo("CC-BY-SA-4.0");
        assertThat(body(fields).at("/description/modified").asBoolean()).isTrue();
    }

    @Test
    void rejectsAChangedPreviewWithoutSavingOrDiscardingTheSubmittedDraft() throws Exception {
        var before = counts();
        var preview = preview("drifting");
        confirm(confirmation(preview, "Edited draft").put("personalCoverImage", png(Color.RED)), "user")
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("error.externalMedia.preview_changed"));
        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void importsPrivateCoverWithoutReplacingExistingPersonalOrSharedCovers() throws Exception {
        String externalId = UUID.randomUUID().toString();
        var request = confirmation(preview(externalId), "Private cover " + externalId);
        var before = counts();
        confirm(request.deepCopy().put("personalCoverImage", "AQID"), "user").andExpect(status().isBadRequest());
        assertThat(counts()).isEqualTo(before);

        var withRed = request.deepCopy().put("personalCoverImage", png(Color.RED));
        long mediaId = importedMediaId(withRed, "user");
        String coverUrl = LIBRARY + "/" + mediaId + "/cover";
        byte[] originalCover = mvc
            .perform(get(coverUrl).with(account("user")))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/jpeg"))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
        mvc.perform(get(coverUrl).with(account("admin"))).andExpect(status().isNotFound());
        mvc.perform(get("/api/catalog/" + mediaId + "/cover").with(account("user"))).andExpect(status().isNotFound());

        var withBlue = request.deepCopy().put("personalCoverImage", png(Color.BLUE));
        confirm(withBlue, "user").andExpect(status().isOk()).andExpect(jsonPath("$.media.hasPersonalCover").value(true));
        mvc.perform(get(coverUrl).with(account("user"))).andExpect(status().isOk()).andExpect(content().bytes(originalCover));
        confirm(withBlue, "admin").andExpect(status().isCreated()).andExpect(jsonPath("$.media.hasPersonalCover").value(true));
        byte[] secondCover = mvc
            .perform(get(coverUrl).with(account("admin")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
        assertThat(secondCover).isNotEqualTo(originalCover);
    }

    @Test
    void exposesHistoricalAttributionAndRecognizesManualUpdates() throws Exception {
        String externalId = UUID.randomUUID().toString();
        String title = "Attributed work " + externalId;
        var request = confirmation(preview(externalId), title);
        request.withObject("/media").put("description", "Provider description");
        long mediaId = importedMediaId(request, "user");
        String url = "/api/catalog/" + mediaId;
        mvc.perform(get(url + "/provenance")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/catalog/0/provenance").with(account("user"))).andExpect(status().isNotFound());
        mvc
            .perform(get(url + "/provenance").with(account("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].fields.author.license").value("CC0-1.0"))
            .andExpect(jsonPath("$[0].fields.author.sourceUrl").value(SOURCE.toString()))
            .andExpect(jsonPath("$[0].fields.author.modified").value(false))
            .andExpect(jsonPath("$[0].fields.description.license").value("CC-BY-SA-4.0"))
            .andExpect(jsonPath("$[0].fields.title").doesNotExist());

        var edit = request.withObject("/media").deepCopy().put("author", "Manual author").put("coverAction", "KEEP");
        mvc.perform(put(url).contentType(JSON).content(edit.toString()).with(account("user"))).andExpect(status().isOk());
        mvc
            .perform(get(url + "/provenance").with(account("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].fields.author.modified").value(true))
            .andExpect(jsonPath("$[0].fields.description.modified").value(false));
    }

    @Test
    void importedWorkRemainsReadableWhenProviderIsUnavailable() throws Exception {
        String externalId = UUID.randomUUID().toString();
        String title = "Offline work " + externalId;
        long mediaId = importedMediaId(confirmation(preview(externalId), title), "user");
        provider.available().set(false);
        try {
            mvc.perform(previewRequest(externalId).with(account("user"))).andExpect(status().isServiceUnavailable());
            mvc
                .perform(get(LIBRARY + "/" + mediaId).with(account("user")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.media.title").value(title));
            mvc
                .perform(get("/api/catalog/" + mediaId).with(account("admin")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value(title));
            mvc
                .perform(get("/api/catalog/" + mediaId + "/provenance").with(account("user")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].fields.author.license").value("CC0-1.0"))
                .andExpect(jsonPath("$[0].fields.author.sourceUrl").value(SOURCE.toString()));
        } finally {
            provider.available().set(true);
        }
    }

    @Test
    void recordsEditionProvenanceSeparatelyAndReusesWorkWithoutOverwriting() throws Exception {
        String externalId = UUID.randomUUID().toString();
        String editionId = "OL" + Long.toUnsignedString(UUID.randomUUID().getLeastSignificantBits()) + "M";
        String otherEditionId = "OL" + Long.toUnsignedString(UUID.randomUUID().getLeastSignificantBits()) + "M";
        var firstPreview = editionPreview(externalId, editionId);
        var firstRequest = confirmation(firstPreview, "Edition work " + externalId).put("editionId", editionId);
        firstRequest.withObject("/media").put("pageCount", 321);
        var result = confirm(firstRequest, "user")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.pageCount").value(321))
            .andReturn();
        long mediaId = body(result.getResponse().getContentAsString()).at("/media/id").longValue();
        String editionFields = jdbc.queryForObject(
            "select imported_fields::text from external_media_reference where namespace = 'edition' and external_id = ?",
            String.class,
            editionId
        );
        assertThat(body(editionFields).at("/pageCount/sourceUrl").asText()).isEqualTo(SOURCE + "/edition/" + editionId);
        String workFields = jdbc.queryForObject(
            "select imported_fields::text from external_media_reference where namespace = 'work' and external_id = ?",
            String.class,
            externalId
        );
        assertThat(body(workFields).has("pageCount")).isFalse();
        assertThat(body(workFields).has("author")).isTrue();

        var second = confirmation(editionPreview(externalId, otherEditionId), "Different " + externalId).put("editionId", otherEditionId);
        second.withObject("/media").put("pageCount", 1000);
        confirm(second, "admin")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.media.id").value(mediaId))
            .andExpect(jsonPath("$.media.pageCount").value(321));
        assertThat(
            jdbc.queryForObject(
                "select imported_fields::text from external_media_reference where media_id = ? and external_id = ?",
                String.class,
                mediaId,
                otherEditionId
            )
        ).isEqualTo("{}");
    }

    @Test
    void rollsBackImportWhenAnEditionIsAlreadyLinkedToAnotherWork() throws Exception {
        String externalId = UUID.randomUUID().toString();
        String editionOwner = "edition-owner-" + externalId;
        String editionId = "OL" + Long.toUnsignedString(UUID.randomUUID().getLeastSignificantBits()) + "M";
        long editionOwnerId = importedMediaId(
            confirmation(editionPreview(editionOwner, editionId), "Edition owner " + externalId).put("editionId", editionId),
            "user"
        );
        long otherId = importedMediaId(confirmation(preview(externalId), "Other work " + externalId), "user");
        var before = counts();

        for (String conflictingReference : List.of(externalId, "new-" + externalId)) {
            var request = confirmation(editionPreview(conflictingReference, editionId), "New draft " + externalId).put(
                "editionId",
                editionId
            );
            confirm(request, "admin")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("error.externalMedia.reference_conflict"));
            assertThat(counts()).isEqualTo(before);
        }
        assertThat(
            jdbc.queryForObject(
                "select media_id from external_media_reference where namespace = 'edition' and external_id = ?",
                Long.class,
                editionId
            )
        ).isEqualTo(editionOwnerId);
        assertThat(
            jdbc.queryForObject(
                "select media_id from external_media_reference where namespace = 'work' and external_id = ?",
                Long.class,
                externalId
            )
        ).isEqualTo(otherId);
    }

    private JsonNode editionPreview(String externalId, String editionId) throws Exception {
        return body(
            mvc
                .perform(previewRequest(externalId).param("editionId", editionId).with(account("user")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.edition.externalId").value(editionId))
                .andReturn()
                .getResponse()
                .getContentAsString()
        );
    }

    @Test
    void concurrentImportsWithDifferentEditedIdentitiesReuseTheWinningReference() throws Exception {
        String externalId = UUID.randomUUID().toString();
        var preview = preview(externalId);
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> {
                start.await();
                return importedMediaId(confirmation(preview, "First " + externalId), "user");
            });
            var second = executor.submit(() -> {
                start.await();
                return importedMediaId(confirmation(preview, "Second " + externalId), "admin");
            });
            start.countDown();
            assertThat(first.get(15, TimeUnit.SECONDS)).isEqualTo(second.get(15, TimeUnit.SECONDS));
        }
        assertThat(
            jdbc.queryForObject(
                "select count(*) from media where title in (?, ?)",
                Long.class,
                "First " + externalId,
                "Second " + externalId
            )
        ).isEqualTo(1);
        assertThat(
            jdbc.queryForObject("select count(*) from external_media_reference where external_id = ?", Long.class, externalId)
        ).isEqualTo(1);
    }

    private long importedMediaId(ObjectNode request, String login) throws Exception {
        var result = confirm(request, login).andExpect(status().isCreated()).andReturn();
        return body(result.getResponse().getContentAsString()).at("/media/id").longValue();
    }

    private List<Long> counts() {
        return List.of(
            jdbc.queryForObject("select count(*) from media", Long.class),
            jdbc.queryForObject("select count(*) from library_entry", Long.class),
            jdbc.queryForObject("select count(*) from external_media_reference", Long.class)
        );
    }

    private static RequestPostProcessor account(String login) {
        return jwt().jwt(token -> token.subject(login)).authorities(new SimpleGrantedAuthority("ROLE_USER"));
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder previewRequest(String id) {
        return get(EXTERNAL + "/preview")
            .param("mediaType", "BOOK")
            .param("provider", "fixture")
            .param("namespace", "work")
            .param("externalId", id);
    }

    private JsonNode preview(String id) throws Exception {
        return body(
            mvc.perform(previewRequest(id).with(account("user"))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()
        );
    }

    private JsonNode body(String json) throws Exception {
        return objectMapper.readTree(json);
    }

    private static String png(Color color) throws Exception {
        var image = new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, color.getRGB());
        try (var bytes = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", bytes);
            return Base64.getEncoder().encodeToString(bytes.toByteArray());
        }
    }

    private ObjectNode confirmation(JsonNode preview, String title) {
        var media = objectMapper
            .createObjectNode()
            .put("mediaType", "book")
            .put("title", title)
            .put("releaseState", "COMPLETE")
            .put("author", "Provider value")
            .put("pageCount", 100);
        var request = objectMapper.createObjectNode().put("revision", preview.get("revision").asText());
        request.set("reference", preview.get("reference"));
        request.set("media", media);
        return request;
    }

    private ResultActions confirm(ObjectNode request, String login) throws Exception {
        return mvc.perform(
            post(EXTERNAL + "/import").contentType(JSON).content(objectMapper.writeValueAsBytes(request)).with(account(login))
        );
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class Providers {

        @Bean
        Fixture fixture() {
            return new Fixture("fixture", Set.of(MediaType.values()));
        }

        @Bean
        ExternalMediaProvider disabledFixture() {
            return new Fixture("disabled", Set.of(MediaType.ANIME, MediaType.BOOK));
        }
    }

    private record Fixture(String id, Set<MediaType> mediaTypes, AtomicInteger versions, AtomicBoolean available)
        implements ExternalMediaProvider {
        Fixture(String id, Set<MediaType> mediaTypes) {
            this(id, mediaTypes, new AtomicInteger(), new AtomicBoolean(true));
        }

        @Override
        public List<Candidate> search(RestClient client, MediaType type, String query) {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return List.of(new Candidate(key("work", "/works/" + query), "Provider title", 1980));
        }

        @Override
        public Details preview(RestClient client, MediaType type, String namespace, String externalId, String editionId) {
            var work = preview(client, type, namespace, externalId);
            if (editionId == null) {
                return work;
            }
            ((BookDTO) work.media()).setPageCount(321);
            return new Details(
                work.key(),
                work.media(),
                work.releaseYear(),
                work.sourceUrl(),
                work.facts(),
                work.description(),
                new Edition(
                    new Key("edition", editionId, ExternalMediaGranularity.EDITION),
                    new Rights("CC0-1.0", "Fixture edition", URI.create(SOURCE + "/edition/" + editionId))
                )
            );
        }

        @Override
        public Details preview(RestClient client, MediaType type, String namespace, String externalId) {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            if (!available.get()) {
                throw new ExternalMediaException(ExternalMediaException.Reason.UNAVAILABLE);
            }
            if ("rate-limited".equals(externalId)) {
                throw new HttpClientErrorException(HttpStatus.TOO_MANY_REQUESTS, "Private upstream diagnostic");
            }
            String title = "drifting".equals(externalId) ? "Version " + versions.incrementAndGet() : "Provider title";
            MediaDTO media =
                switch (type) {
                    case ANIME -> AnimeDTO.builder().studio("Provider value").build();
                    case BOOK -> BookDTO.builder().author("Provider value").pageCount(100).build();
                    case COMICS -> ComicsDTO.builder().publisher("Provider value").build();
                    case FILM -> FilmDTO.builder().director("Provider value").build();
                    case MANGA -> MangaDTO.builder().mangaka("Provider value").build();
                    case SERIES -> SeriesDTO.builder().network("Provider value").build();
                };
            media.setMediaType(type.name().toLowerCase(Locale.ROOT));
            media.setTitle(title);
            media.setReleaseState(ReleaseState.COMPLETE);
            media.setDescription("Provider description");
            return new Details(
                key(namespace, externalId),
                media,
                1980,
                SOURCE,
                new Rights("unknown-rights".equals(externalId) ? "CC-BY-NC-4.0" : "CC0-1.0", "Fixture facts", SOURCE),
                new Rights(externalId.endsWith("unsafe") ? "unknown" : "CC-BY-SA-4.0", "Fixture description", SOURCE)
            );
        }

        private static Key key(String namespace, String id) {
            return new Key(namespace, id, ExternalMediaGranularity.WORK);
        }
    }
}
