package com.syht.vaultapp.api.request;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.syht.vaultapp.api.model.MediaDTO;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.io.IOException;

@JsonDeserialize(using = CatalogWorkRequest.Deserializer.class)
public record CatalogWorkRequest(@Valid @NotNull MediaDTO details, CoverAction coverAction, byte[] coverImage) {
    public enum CoverAction {
        KEEP,
        REPLACE,
        REMOVE,
    }

    @Schema(name = "MediaCreateRequest", allOf = MediaDTO.class)
    public interface CreationSchema {
        @Schema(type = "string", format = "byte", nullable = true)
        byte[] getCoverImage();
    }

    @Schema(name = "MediaReplaceRequest", allOf = CreationSchema.class)
    public interface ReplacementSchema {
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        CoverAction getCoverAction();
    }

    // Keep the existing flat polymorphic JSON body while isolating write-only fields from response models.
    static final class Deserializer extends StdDeserializer<CatalogWorkRequest> {

        Deserializer() {
            super(CatalogWorkRequest.class);
        }

        @Override
        public CatalogWorkRequest deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            var codec = parser.getCodec();
            if (!(codec.readTree(parser) instanceof ObjectNode body)) {
                return context.reportInputMismatch(CatalogWorkRequest.class, "A catalog work object is required");
            }
            JsonNode action = body.remove("coverAction");
            JsonNode cover = body.remove("coverImage");
            if (cover != null && !cover.isNull() && !cover.isTextual()) {
                return context.reportInputMismatch(CatalogWorkRequest.class, "The cover image must be a Base64 string");
            }
            return new CatalogWorkRequest(
                codec.treeToValue(body, MediaDTO.class),
                readCoverAction(action, context),
                cover == null ? null : codec.treeToValue(cover, byte[].class)
            );
        }

        private static CoverAction readCoverAction(JsonNode action, DeserializationContext context) throws IOException {
            if (action == null || action.isNull()) {
                return null;
            }
            if (action.isTextual()) {
                try {
                    return CoverAction.valueOf(action.textValue());
                } catch (IllegalArgumentException ignored) {
                    // Report the accepted values without including the incoming value.
                }
            }
            return context.reportInputMismatch(CatalogWorkRequest.class, "The cover action must be KEEP, REPLACE or REMOVE");
        }
    }
}
