package com.syht.vaultapp.service.mapper;

import com.syht.vaultapp.api.model.LibraryEntryDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.domain.LibraryEntry;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.ReportingPolicy;

@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface LibraryEntryMapper {
    @Mapping(target = "media", source = "media")
    LibraryEntryDTO toDto(LibraryEntry entry, MediaDTO media);
}
