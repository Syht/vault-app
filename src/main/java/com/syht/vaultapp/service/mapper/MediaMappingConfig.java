package com.syht.vaultapp.service.mapper;

import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.domain.Media;
import org.mapstruct.BeanMapping;
import org.mapstruct.MapperConfig;
import org.mapstruct.Mapping;
import org.mapstruct.MappingInheritanceStrategy;
import org.mapstruct.ReportingPolicy;

@MapperConfig(
    mappingInheritanceStrategy = MappingInheritanceStrategy.AUTO_INHERIT_FROM_CONFIG,
    unmappedSourcePolicy = ReportingPolicy.ERROR,
    unmappedTargetPolicy = ReportingPolicy.ERROR
)
interface MediaMappingConfig {
    // The timestamp, search key, and persistence discriminator are managed internally.
    @BeanMapping(ignoreUnmappedSourceProperties = { "creationDate", "normalizedTitle", "mediaType" })
    @Mapping(target = "overallRating", ignore = true)
    @Mapping(target = "inLibrary", ignore = true)
    MediaDTO toDto(Media media);

    @BeanMapping(ignoreUnmappedSourceProperties = { "overallRating", "inLibrary" })
    @Mapping(target = "creationDate", ignore = true)
    Media toEntity(MediaDTO dto);
}
