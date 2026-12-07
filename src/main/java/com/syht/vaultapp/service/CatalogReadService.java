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

    public <M extends Media, D extends MediaDTO> Page<D> findAll(
        MediaType mediaType,
        Class<M> mediaClass,
        Function<M, D> mapper,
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
            .findCatalogMediaWithGenres(mediaType, ids.getContent())
            .stream()
            .collect(Collectors.toMap(Media::getId, Function.identity()));
        Map<Long, CatalogMetadata> metadata = loadMetadata(mediaById.keySet());
        List<D> content = ids
            .getContent()
            .stream()
            .map(mediaById::get)
            .filter(Objects::nonNull)
            .map(media -> toCatalogDto(mediaClass.cast(media), mapper, metadata.get(media.getId())))
            .toList();
        return new PageImpl<>(content, pageable, ids.getTotalElements());
    }

    public <M extends Media, D extends MediaDTO> Optional<D> findById(
        MediaType mediaType,
        Class<M> mediaClass,
        Function<M, D> mapper,
        Long id
    ) {
        List<Long> ids = List.of(id);
        return mediaRepository
            .findCatalogMediaWithGenres(mediaType, ids)
            .stream()
            .findFirst()
            .map(media -> toCatalogDto(mediaClass.cast(media), mapper));
    }

    <M extends Media, D extends MediaDTO> D toCatalogDto(M media, Function<M, D> mapper) {
        return toCatalogDto(media, mapper, loadMetadata(List.of(media.getId())).get(media.getId()));
    }

    Map<Long, MediaDTO> toCatalogDtos(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, CatalogMetadata> metadata = loadMetadata(ids);
        return mediaRepository
            .findCatalogMediaWithGenres(null, ids)
            .stream()
            .collect(Collectors.toMap(Media::getId, media -> toCatalogDto(media, mediaMapper::toDto, metadata.get(media.getId()))));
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

    private <M extends Media, D extends MediaDTO> D toCatalogDto(M media, Function<M, D> mapper, CatalogMetadata metadata) {
        D dto = mapper.apply(media);
        dto.setInLibrary(metadata != null && metadata.getInLibrary());
        if (metadata != null) {
            dto.setOverallRating(CatalogRatingService.roundAverage(metadata.getAverageRating()));
        }
        return dto;
    }
}
