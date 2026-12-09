package com.syht.vaultapp.service.mapper;

import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.domain.Media;
import org.mapstruct.BeanMapping;
import org.mapstruct.MapperConfig;
import org.mapstruct.Mapping;
import org.mapstruct.MappingInheritanceStrategy;
import org.mapstruct.MappingTarget;
import org.mapstruct.ReportingPolicy;

@MapperConfig(
    mappingInheritanceStrategy = MappingInheritanceStrategy.AUTO_INHERIT_FROM_CONFIG,
    unmappedSourcePolicy = ReportingPolicy.ERROR,
    unmappedTargetPolicy = ReportingPolicy.ERROR
)
interface MediaMappingConfig {
    // The timestamp and search key are managed internally.
    @BeanMapping(ignoreUnmappedSourceProperties = { "creationDate", "normalizedTitle" })
    @Mapping(target = "overallRating", ignore = true)
    @Mapping(target = "inLibrary", ignore = true)
    @Mapping(target = "hasPersonalCover", ignore = true)
    @Mapping(target = "mediaType", qualifiedByName = "mediaTypeDiscriminator")
    MediaDTO toDto(Media media);

    @BeanMapping(ignoreUnmappedSourceProperties = { "overallRating", "inLibrary", "mediaType", "hasCover", "hasPersonalCover" })
    @Mapping(target = "creationDate", ignore = true)
    @Mapping(target = "hasCover", ignore = true)
    Media toEntity(MediaDTO dto);

    @BeanMapping(
        ignoreUnmappedSourceProperties = { "id", "genres", "overallRating", "inLibrary", "mediaType", "hasCover", "hasPersonalCover" }
    )
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "creationDate", ignore = true)
    @Mapping(target = "genres", ignore = true)
    @Mapping(target = "hasCover", ignore = true)
    void replaceDetails(MediaDTO dto, @MappingTarget Media media);
}
