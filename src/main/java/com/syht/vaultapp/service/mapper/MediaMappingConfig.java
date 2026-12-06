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
    // The creation timestamp is managed by Hibernate and is absent from the API model.
    @BeanMapping(ignoreUnmappedSourceProperties = "creationDate")
    MediaDTO toDto(Media media);

    @Mapping(target = "creationDate", ignore = true)
    Media toEntity(MediaDTO dto);
}
