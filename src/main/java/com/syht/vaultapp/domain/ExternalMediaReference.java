package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Table(
    name = "external_media_reference",
    uniqueConstraints = @UniqueConstraint(name = "ux_external_media_identity", columnNames = { "provider", "namespace", "external_id" })
)
public class ExternalMediaReference {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "sequenceGenerator")
    @SequenceGenerator(name = "sequenceGenerator")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "media_id", nullable = false, updatable = false)
    private Media media;

    @Column(nullable = false, length = 50, updatable = false)
    private String provider;

    @Column(nullable = false, length = 50, updatable = false)
    private String namespace;

    @Column(name = "external_id", nullable = false, length = 255, updatable = false)
    private String externalId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, updatable = false)
    private ExternalMediaGranularity granularity;

    @Column(name = "source_url", nullable = false, updatable = false)
    private String sourceUrl;

    @Column(name = "verified_at", nullable = false, updatable = false)
    private Instant verifiedAt;

    // An empty map records a match only. Each populated field keeps the rights from its actual source.
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "imported_fields", nullable = false, columnDefinition = "jsonb")
    private Map<String, Attribution> importedFields;

    public ExternalMediaReference(
        Media media,
        String provider,
        String namespace,
        String externalId,
        ExternalMediaGranularity granularity,
        String sourceUrl,
        Instant verifiedAt,
        Map<String, Attribution> importedFields
    ) {
        this.media = Objects.requireNonNull(media);
        this.provider = Objects.requireNonNull(provider);
        this.namespace = Objects.requireNonNull(namespace);
        this.externalId = Objects.requireNonNull(externalId);
        this.granularity = Objects.requireNonNull(granularity);
        this.sourceUrl = Objects.requireNonNull(sourceUrl);
        this.verifiedAt = Objects.requireNonNull(verifiedAt);
        this.importedFields = Map.copyOf(importedFields);
    }

    public void markImportedFieldsModified(Set<String> changedFields) {
        Map<String, Attribution> updated = new LinkedHashMap<>(importedFields);
        boolean modifiedAny = false;
        for (String field : changedFields) {
            Attribution source = importedFields.get(field);
            if (source != null && !source.modified()) {
                updated.put(field, new Attribution(source.license(), source.credit(), source.sourceUrl(), true));
                modifiedAny = true;
            }
        }
        if (modifiedAny) {
            importedFields = Map.copyOf(updated);
        }
    }

    public record Attribution(String license, String credit, String sourceUrl, boolean modified) {}
}
