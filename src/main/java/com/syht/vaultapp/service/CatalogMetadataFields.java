package com.syht.vaultapp.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/** Canonical catalog field values for preview and imported attribution comparisons. */
public final class CatalogMetadataFields {

    private static final Set<String> INTERNAL_FIELDS = Set.of(
        "mediaType",
        "id",
        "hasCover",
        "hasPersonalCover",
        "overallRating",
        "inLibrary",
        "genres"
    );

    private CatalogMetadataFields() {}

    public static Map<String, Object> from(ObjectMapper mapper, MediaDTO media) {
        Map<String, Object> fields = new TreeMap<>();
        JsonNode node = mapper.valueToTree(media);
        node
            .fields()
            .forEachRemaining(field -> {
                if (!INTERNAL_FIELDS.contains(field.getKey()) && !field.getValue().isNull()) {
                    fields.put(field.getKey(), field.getValue());
                }
            });
        if (media.getGenres() != null && !media.getGenres().isEmpty()) {
            var genres = media.getGenres().stream().filter(Objects::nonNull).map(MediaGenre::getValue).sorted().toList();
            fields.put("genres", mapper.valueToTree(genres));
        }
        return fields;
    }
}
