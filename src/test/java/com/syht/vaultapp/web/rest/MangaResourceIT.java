package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.api.model.Demographic;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Manga;
import com.syht.vaultapp.repository.GenreRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import com.syht.vaultapp.service.mapper.MediaMapper;
import java.time.LocalDate;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@AutoConfigureMockMvc
@WithMockUser(username = "admin", authorities = AuthoritiesConstants.ADMIN)
@IntegrationTest
@Transactional
class MangaResourceIT {

    private static final String CATALOG = "/api/catalog";
    private static final String WORK = CATALOG + "/{id}";

    private final ObjectMapper objectMapper;
    private final MediaRepository mediaRepository;
    private final GenreRepository genreRepository;
    private final MediaMapper mediaMapper;
    private final MockMvc mockMvc;

    @Autowired
    MangaResourceIT(
        ObjectMapper objectMapper,
        MediaRepository mediaRepository,
        GenreRepository genreRepository,
        MediaMapper mediaMapper,
        MockMvc mockMvc
    ) {
        this.objectMapper = objectMapper;
        this.mediaRepository = mediaRepository;
        this.genreRepository = genreRepository;
        this.mediaMapper = mediaMapper;
        this.mockMvc = mockMvc;
    }

    @Test
    void createManga() throws Exception {
        MangaDTO mangaDTO = MangaDTO.builder()
            .demographic(Demographic.SEINEN)
            .chaptersCount(400)
            .description("description")
            .mangaka("mangaka")
            .endDate(LocalDate.of(2024, 1, 1))
            .illustrator("illustrator")
            .genres(Set.of(MediaGenre.FANTASY))
            .title("Catalog manga creation")
            .releaseState(ReleaseState.COMPLETE)
            .releaseDate(LocalDate.of(2020, 1, 1))
            .build();

        ObjectNode request = objectMapper.<ObjectNode>valueToTree(mangaDTO).put("coverImage", CatalogWriteResourceIT.pngCover());
        var creationResult = mockMvc
            .perform(post(CATALOG).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(request)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.hasCover").value(true))
            .andExpect(jsonPath("$.coverImage").doesNotHaveJsonPath())
            .andReturn();
        assertThat(creationResult.getResponse().getHeader("Location")).startsWith(CATALOG + "/");
        var response = objectMapper.readValue(creationResult.getResponse().getContentAsString(), MediaDTO.class);

        assertThat(response).isInstanceOfSatisfying(MangaDTO.class, returnedMangaDTO -> {
            assertThat(returnedMangaDTO.getMangaka()).isEqualTo(mangaDTO.getMangaka());
            assertThat(returnedMangaDTO.getReleaseState()).isEqualTo(mangaDTO.getReleaseState());
            assertThat(returnedMangaDTO.getId()).isNotNull();
        });
    }

    @ParameterizedTest
    @ValueSource(strings = { "manga", "series", "film", "comics", "book", "anime" })
    void rejectsBlankUnicodeTitlesOnCreateAndUpdate(String mediaType) throws Exception {
        for (String title : new String[] { null, "", " \u00a0\u3000\t" }) {
            var request = objectMapper.createObjectNode().put("mediaType", mediaType).put("releaseState", "COMPLETE");
            if (title != null) {
                request.put("title", title);
            }
            byte[] body = objectMapper.writeValueAsBytes(request);
            mockMvc.perform(post(CATALOG).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
            mockMvc
                .perform(put(WORK, Long.MAX_VALUE).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        }
    }

    @Test
    void acceptsAValidUnicodeTitle() throws Exception {
        MangaDTO dto = MangaDTO.builder().title("\u00a0Été\u3000").releaseState(ReleaseState.COMPLETE).build();
        mockMvc
            .perform(post(CATALOG).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(dto)))
            .andExpect(status().isCreated());
    }

    @Test
    void getAllMangas() throws Exception {
        mockMvc
            .perform(get(CATALOG).param("mediaType", "MANGA"))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE));
    }

    @Test
    void getManga() throws Exception {
        Manga manga = persistManga();

        mockMvc
            .perform(get(WORK, manga.getId()))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE))
            .andExpect(jsonPath("$.id").value(manga.getId()))
            .andExpect(jsonPath("$.mangaka").value(manga.getMangaka()));
    }

    @Test
    void getNonExistingManga() throws Exception {
        mockMvc.perform(get(WORK, Long.MAX_VALUE)).andExpect(status().isNotFound());
    }

    @Test
    void updateManga() throws Exception {
        Manga manga = persistManga();
        int databaseSizeBeforeUpdate = mediaRepository.findAll().size();

        Manga updatedManga = mediaRepository.findMangaById(manga.getId()).orElseThrow();

        MangaDTO mangaDTO = mediaMapper.toDto(updatedManga);
        mangaDTO.setMangaka("Updated creator");
        ObjectNode request = objectMapper.<ObjectNode>valueToTree(mangaDTO).put("coverAction", "KEEP");

        mockMvc
            .perform(put(WORK, manga.getId()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(request)))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE))
            .andExpect(jsonPath("$.id").value(manga.getId()))
            .andExpect(jsonPath("$.mangaka").value(mangaDTO.getMangaka()));
        assertThat(mediaRepository.count()).isEqualTo(databaseSizeBeforeUpdate);
        assertThat(mediaRepository.findCoverImage(manga.getId()).orElseThrow()).containsExactly(1, 2, 3);
    }

    @Test
    void deleteManga() throws Exception {
        Manga manga = persistManga();
        long databaseSizeBeforeDelete = mediaRepository.count();

        mockMvc.perform(delete(WORK, manga.getId()).accept(MediaType.APPLICATION_JSON)).andExpect(status().isNoContent());

        assertThat(mediaRepository.count()).isEqualTo(databaseSizeBeforeDelete - 1);
    }

    private Manga persistManga() {
        var manga = new Manga();
        manga.setTitle("Catalog manga fixture");
        manga.setMangaka("Original creator");
        manga.setDemographic(Demographic.SEINEN);
        manga.setIllustrator("Original illustrator");
        manga.setVolumeCount(10);
        manga.setChaptersCount(100);
        manga.setDescription("Original description");
        manga.setReleaseState(ReleaseState.ONGOING);
        manga.getGenres().add(genreRepository.findByName(MediaGenre.FANTASY).orElseThrow());
        Manga persisted = mediaRepository.saveAndFlush(manga);
        mediaRepository.replaceCoverImage(persisted.getId(), new byte[] { 1, 2, 3 });
        return persisted;
    }
}
