package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ReleaseState;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.DiscriminatorColumn;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Inheritance;
import jakarta.persistence.InheritanceType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.io.Serial;
import java.io.Serializable;
import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.proxy.HibernateProxy;

@Getter
@Setter
@ToString(onlyExplicitlyIncluded = true, doNotUseGetters = true)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "media")
@Inheritance(strategy = InheritanceType.JOINED)
@DiscriminatorColumn(name = "media_type", length = 16)
public abstract class Media implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private static final Pattern TITLE_WHITESPACE = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern TITLE_EDGE_SPACE = Pattern.compile("\\A | \\z");

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "sequenceGenerator")
    @SequenceGenerator(name = "sequenceGenerator")
    @ToString.Include
    private Long id;

    @NotNull
    private String title;

    @NotBlank
    @Setter(AccessLevel.NONE)
    @Column(name = "normalized_title", nullable = false, length = 768)
    private String normalizedTitle;

    @Setter(AccessLevel.NONE)
    @Enumerated(EnumType.STRING)
    @Column(name = "media_type", length = 16, nullable = false, insertable = false, updatable = false)
    private MediaType mediaType;

    private String description;

    private LocalDate releaseDate;

    private LocalDate endDate;

    @ManyToMany(cascade = { CascadeType.MERGE, CascadeType.PERSIST })
    @JoinTable(name = "media_genre", joinColumns = @JoinColumn(name = "media_id"), inverseJoinColumns = @JoinColumn(name = "genre_id"))
    private Set<Genre> genres = new HashSet<>();

    private byte[] coverImage;

    private byte[] thumbnail;

    @CreationTimestamp
    private Instant creationDate;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "release_state", length = 50, nullable = false)
    private ReleaseState releaseState;

    protected Media(MediaType mediaType) {
        this.mediaType = mediaType;
    }

    public void setTitle(String title) {
        this.title = title;
        this.normalizedTitle = normalizeTitle(title);
    }

    public static String normalizeTitle(String title) {
        if (title == null) {
            return null;
        }
        String collapsed = TITLE_WHITESPACE.matcher(Normalizer.normalize(title, Normalizer.Form.NFC)).replaceAll(" ");
        String lowercase = TITLE_EDGE_SPACE.matcher(collapsed).replaceAll("").toLowerCase(Locale.ROOT);
        return Normalizer.normalize(lowercase, Normalizer.Form.NFC);
    }

    @Override
    public final boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        // A proxy for the root type represents the same identity as its concrete media.
        if (!(other instanceof Media media)) {
            return false;
        }
        Long identifier = identifier(this);
        return identifier != null && identifier.equals(identifier(media));
    }

    @Override
    public final int hashCode() {
        return Media.class.hashCode();
    }

    private static Long identifier(Media media) {
        return media instanceof HibernateProxy proxy ? (Long) proxy.getHibernateLazyInitializer().getInternalIdentifier() : media.id;
    }
}
