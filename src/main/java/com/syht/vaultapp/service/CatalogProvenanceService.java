package com.syht.vaultapp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.response.CatalogDataSource;
import com.syht.vaultapp.api.response.CatalogFieldAttribution;
import com.syht.vaultapp.domain.ExternalMediaReference;
import com.syht.vaultapp.repository.ExternalMediaReferenceRepository;
import com.syht.vaultapp.repository.MediaRepository;
import com.syht.vaultapp.service.external.ExternalMediaProvider;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CatalogProvenanceService {

    private final ExternalMediaReferenceRepository references;
    private final MediaRepository mediaRepository;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public Optional<List<CatalogDataSource>> findByMediaId(Long mediaId) {
        var sources = references.findByMediaIdOrderById(mediaId);
        if (sources.isEmpty() && !mediaRepository.existsById(mediaId)) {
            return Optional.empty();
        }
        return Optional.of(
            sources.stream().filter(source -> !source.getImportedFields().isEmpty()).map(CatalogProvenanceService::toDataSource).toList()
        );
    }

    void markChangedFields(Long mediaId, MediaDTO before, MediaDTO after) {
        Map<String, Object> previous = CatalogMetadataFields.from(objectMapper, before);
        Map<String, Object> current = CatalogMetadataFields.from(objectMapper, after);
        // Only a previously populated field can have stored import attribution.
        var changed = previous
            .keySet()
            .stream()
            .filter(field -> !Objects.equals(previous.get(field), current.get(field)))
            .collect(Collectors.toSet());
        if (!changed.isEmpty()) {
            references.findByMediaIdOrderById(mediaId).forEach(reference -> reference.markImportedFieldsModified(changed));
        }
    }

    private static CatalogDataSource toDataSource(ExternalMediaReference reference) {
        Map<String, CatalogFieldAttribution> fields = new TreeMap<>();
        reference
            .getImportedFields()
            .forEach((field, rights) ->
                fields.put(
                    field,
                    new CatalogFieldAttribution(rights.license(), rights.credit(), URI.create(rights.sourceUrl()), rights.modified())
                )
            );
        return new CatalogDataSource(
            reference.getProvider(),
            ExternalMediaProvider.label(reference.getProvider()),
            reference.getGranularity(),
            fields
        );
    }
}
