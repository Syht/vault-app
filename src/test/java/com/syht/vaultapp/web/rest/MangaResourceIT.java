package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.Demographic;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Genre;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import com.syht.vaultapp.service.MangaService;
import com.syht.vaultapp.service.mapper.MediaMapper;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.Collections;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import org.apache.commons.lang3.RandomStringUtils;
import org.assertj.core.api.Assertions;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.web.context.WebApplicationContext;

/**
 * Integration tests for the {@link MangaResource} REST controller.
 */
@AutoConfigureMockMvc
@WithMockUser(authorities = AuthoritiesConstants.ADMIN)
@IntegrationTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MangaResourceIT {

    @Autowired
    private ObjectMapper om;

    @Autowired
    private MediaRepository mediaRepository;

    @Autowired
    private GenreRepository genreRepository;

    @Autowired
    private MangaService mangaService;

    @Autowired
    private MediaMapper mediaMapper;

    @Autowired
    private EntityManager em;

    @Autowired
    private CacheManager cacheManager;

    @Autowired
    private WebApplicationContext context;

    private MockMvc mockMvc;

    private Manga manga;

    private Long numberOfMangas;

    @BeforeAll
    public void setup() {
        genreRepository.delete(genreRepository.findByName(MediaGenre.CRIME).orElseThrow());
        genreRepository.delete(genreRepository.findByName(MediaGenre.CYBERPUNK).orElseThrow());
    }

    @BeforeEach
    public void countMangas() {
        numberOfMangas = mediaRepository.countManga();
        manga = createEntity();
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    /**
     * Create a Manga.
     * <p>
     * This is a static method, as tests for other entities might also need it,
     * if they test an entity which has a required relationship to the Manga entity.
     */
    public static Manga createEntity() {
        Manga persistManga = new Manga();
        persistManga.setTitle(RandomStringUtils.randomAlphanumeric(8));
        persistManga.setMangaka(RandomStringUtils.randomAlphanumeric(60));
        persistManga.setDemographic(Demographic.SEINEN);
        persistManga.setIllustrator(RandomStringUtils.randomAlphabetic(5));
        persistManga.setVolumeCount(10);
        persistManga.setChaptersCount(100);
        persistManga.setDescription(RandomStringUtils.randomAlphanumeric(1000));
        persistManga.setReleaseState(ReleaseState.ONGOING);
        persistManga.setGenres(
            new HashSet<>(Set.of(Genre.builder().name(MediaGenre.CRIME).build(), Genre.builder().name(MediaGenre.CYBERPUNK).build()))
        );
        persistManga.setThumbnail(new byte[] { 1, 2, 3 });
        persistManga.setCoverImage(new byte[] { 1, 2, 3 });
        return persistManga;
    }

    @AfterEach
    public void cleanupAndCheck() {
        cacheManager
            .getCacheNames()
            .stream()
            .map(cacheName -> this.cacheManager.getCache(cacheName))
            .filter(Objects::nonNull)
            .forEach(Cache::clear);
        if (manga.getId() != null && mangaService.deleteManga(Math.toIntExact(manga.getId()))) {
            if (!CollectionUtils.isEmpty(manga.getGenres())) {
                manga.getGenres().forEach(genre -> genreRepository.delete(genre));
            }
            assertThat(mediaRepository.countManga()).isEqualTo(numberOfMangas);
        }
        numberOfMangas = null;
    }

    @Test
    @Transactional
    void createManga() throws Exception {
        // Create the Manga
        MangaDTO mangaDTO = MangaDTO.builder()
            .demographic(Demographic.SEINEN)
            .chaptersCount(400)
            .description("description")
            .mangaka("mangaka")
            .endDate(LocalDate.now())
            .coverImage(new byte[] { 1, 2, 3 })
            .thumbnail(new byte[] { 1, 2, 3 })
            .illustrator("illustrator")
            .genres(Collections.singleton(MediaGenre.FANTASY))
            .title("title")
            .releaseState(ReleaseState.COMPLETE)
            .releaseDate(LocalDate.now())
            .build();

        var creationResult = mockMvc
            .perform(post("/api/manga").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(mangaDTO)))
            .andExpect(status().isCreated())
            .andReturn();
        assertThat(creationResult.getResponse().getHeader("Location")).startsWith("/api/manga/");
        var returnedMangaDTO = om.readValue(creationResult.getResponse().getContentAsString(), MangaDTO.class);

        // Validate the returned Manga
        assertThat(returnedMangaDTO.getMangaka()).isEqualTo(mangaDTO.getMangaka());
        assertThat(returnedMangaDTO.getReleaseState()).isEqualTo(mangaDTO.getReleaseState());
        assertThat(returnedMangaDTO.getId()).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = { "manga", "series", "film", "comics", "book", "anime" })
    @Transactional
    void rejectsBlankUnicodeTitlesOnCreateAndUpdate(String mediaType) throws Exception {
        for (String title : new String[] { null, "", " \u00a0\u3000\t" }) {
            var request = om.createObjectNode().put("mediaType", mediaType).put("releaseState", "COMPLETE");
            if (title != null) {
                request.put("title", title);
            }
            byte[] body = om.writeValueAsBytes(request);
            mockMvc
                .perform(post("/api/" + mediaType).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
            mockMvc
                .perform(put("/api/" + mediaType + "/123456").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        }
    }

    @Test
    @Transactional
    void acceptsAValidUnicodeTitle() throws Exception {
        MangaDTO dto = MangaDTO.builder().title("\u00a0Été\u3000").releaseState(ReleaseState.COMPLETE).build();
        mockMvc
            .perform(post("/api/manga").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(dto)))
            .andExpect(status().isCreated());
    }

    @Test
    @Transactional
    void getAllMangas() throws Exception {
        // Get all the mangas
        mockMvc.perform(get("/api/manga")).andExpect(status().isOk()).andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE));
    }

    @Test
    @Transactional
    void getManga() throws Exception {
        // Initialize the database
        mediaRepository.saveAndFlush(manga);

        // Get the manga
        mockMvc
            .perform(get("/api/manga/{id}", manga.getId()))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE))
            .andExpect(jsonPath("$.id").value(manga.getId()))
            .andExpect(jsonPath("$.mangaka").value(manga.getMangaka()));
    }

    @Test
    @Transactional
    void getNonExistingManga() throws Exception {
        mockMvc.perform(get("/api/manga/99999")).andExpect(status().isNotFound());
    }

    @Test
    @Transactional
    void updateManga() throws Exception {
        // Initialize the database
        mediaRepository.saveAndFlush(manga);
        int databaseSizeBeforeUpdate = mediaRepository.findAll().size();

        // Update the manga
        Manga updatedManga = mediaRepository.findMangaById(manga.getId()).orElseThrow();

        MangaDTO mangaDTO = mediaMapper.toDto(updatedManga);
        mangaDTO.setMangaka("nouveauMangaka");

        mockMvc
            .perform(put("/api/manga/{id}", manga.getId()).contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(mangaDTO)))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE))
            .andExpect(jsonPath("$.id").value(manga.getId()))
            .andExpect(jsonPath("$.mangaka").value(mangaDTO.getMangaka()));
    }

    @Test
    @Transactional
    void deleteManga() throws Exception {
        // Initialize the database
        mediaRepository.saveAndFlush(manga);
        int databaseSizeBeforeDelete = mediaRepository.findAll().size();

        // Delete the manga
        mockMvc
            .perform(MockMvcRequestBuilders.delete("/api/manga/{id}", manga.getId()).accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isNoContent());

        // Validate the database is empty
        Assertions.assertThat(mediaRepository.count()).isEqualTo(databaseSizeBeforeDelete - 1);
    }
}
