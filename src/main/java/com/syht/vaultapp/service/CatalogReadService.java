package com.syht.vaultapp.service;

import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import com.syht.vaultapp.domain.Media;
import com.syht.vaultapp.repository.LibraryEntryRepository;
import com.syht.vaultapp.repository.LibraryEntryRepository.CatalogMetadata;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.security.SecurityUtils;
import com.syht.vaultapp.service.mapper.MediaMapper;
import com.syht.vaultapp.shared.TitleNormalizer;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class CatalogReadService {

    private static final Sort CATALOG_ORDER = Sort.by("normalizedTitle", "id");

    private final MediaRepository mediaRepository;
    private final LibraryEntryRepository libraryEntryRepository;
    private final MediaMapper mediaMapper;

    public Page<MediaDTO> findAll(
        MediaType mediaType,
        Integer page,
        Integer size,
        String title,
        ReleaseState releaseState,
        MediaGenre genre
    ) {
        Pageable pageable = PageRequest.of(page, size, CATALOG_ORDER);
        String normalizedTitle = title == null ? "" : TitleNormalizer.normalize(title);
        Page<Long> ids = mediaRepository.findCatalogIds(mediaType, normalizedTitle, releaseState, genre, pageable);
        if (ids.isEmpty()) {
            return new PageImpl<>(List.of(), pageable, ids.getTotalElements());
        }

        Map<Long, Media> mediaById = mediaRepository
            .findCatalogMediaWithGenres(ids.getContent())
            .stream()
            .collect(Collectors.toMap(Media::getId, Function.identity()));
        Map<Long, CatalogMetadata> metadata = loadMetadata(mediaById.keySet());
        List<MediaDTO> content = ids
            .getContent()
            .stream()
            .map(mediaById::get)
            .filter(Objects::nonNull)
            .map(media -> toCatalogDto(media, metadata.get(media.getId())))
            .toList();
        return new PageImpl<>(content, pageable, ids.getTotalElements());
    }

    public Optional<MediaDTO> findById(Long id) {
        return mediaRepository.findCatalogMediaWithGenres(List.of(id)).stream().findFirst().map(this::toCatalogDto);
    }

    MediaDTO toCatalogDto(Media media) {
        return toCatalogDto(media, loadMetadata(List.of(media.getId())).get(media.getId()));
    }

    Map<Long, MediaDTO> toCatalogDtos(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, CatalogMetadata> metadata = loadMetadata(ids);
        return mediaRepository
            .findCatalogMediaWithGenres(ids)
            .stream()
            .collect(Collectors.toMap(Media::getId, media -> toCatalogDto(media, metadata.get(media.getId()))));
    }

    private Map<Long, CatalogMetadata> loadMetadata(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }

        return libraryEntryRepository
            .findCatalogMetadata(ids, SecurityUtils.getCurrentUserLogin().orElse(null))
            .stream()
            .collect(Collectors.toMap(CatalogMetadata::getMediaId, Function.identity()));
    }

    private MediaDTO toCatalogDto(Media media, CatalogMetadata metadata) {
        MediaDTO dto = mediaMapper.toDto(media);
        dto.setInLibrary(metadata != null && metadata.getInLibrary());
        dto.setHasPersonalCover(metadata != null && metadata.getHasPersonalCover());
        if (metadata != null) {
            dto.setOverallRating(CatalogRatingService.roundAverage(metadata.getAverageRating()));
        }
        return dto;
    }
}
