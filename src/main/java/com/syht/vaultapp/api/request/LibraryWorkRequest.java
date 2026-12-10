package com.syht.vaultapp.api.request;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.io.IOException;

@JsonDeserialize(using = LibraryWorkRequest.Deserializer.class)
public record LibraryWorkRequest(@Valid @NotNull CatalogWorkRequest work, byte[] personalCoverImage) {
    @Schema(name = "LibraryWorkCreateRequest", allOf = CatalogWorkRequest.CreationSchema.class)
    public interface CreationSchema {
        @Schema(type = "string", format = "byte", nullable = true, accessMode = Schema.AccessMode.WRITE_ONLY)
        byte[] getPersonalCoverImage();
    }

    static final class Deserializer extends StdDeserializer<LibraryWorkRequest> {

        Deserializer() {
            super(LibraryWorkRequest.class);
        }

        @Override
        public LibraryWorkRequest deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            var codec = parser.getCodec();
            if (!(codec.readTree(parser) instanceof ObjectNode body)) {
                return context.reportInputMismatch(LibraryWorkRequest.class, "A catalog work object is required");
            }
            JsonNode personalCover = body.remove("personalCoverImage");
            if (personalCover != null && !personalCover.isNull() && !personalCover.isTextual()) {
                return context.reportInputMismatch(LibraryWorkRequest.class, "The personal cover must be a Base64 string");
            }
            return new LibraryWorkRequest(
                codec.treeToValue(body, CatalogWorkRequest.class),
                personalCover == null ? null : codec.treeToValue(personalCover, byte[].class)
            );
        }
    }
}
