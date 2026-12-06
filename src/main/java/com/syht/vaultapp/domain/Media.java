package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.api.model.ReleaseState;
import jakarta.persistence.CascadeType;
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
import jakarta.validation.constraints.NotNull;
import java.io.Serial;
import java.io.Serializable;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.proxy.HibernateProxy;

@Getter
@Setter
@ToString(onlyExplicitlyIncluded = true, doNotUseGetters = true)
@NoArgsConstructor
@Entity
@Table(name = "media")
@Inheritance(strategy = InheritanceType.JOINED)
public abstract class Media implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "sequenceGenerator")
    @SequenceGenerator(name = "sequenceGenerator")
    @ToString.Include
    private Long id;

    @NotNull
    private String title;

    private String description;

    private LocalDate releaseDate;

    private LocalDate endDate;

    @ManyToMany(cascade = { CascadeType.MERGE, CascadeType.PERSIST })
    @JoinTable(name = "media_genre", joinColumns = @JoinColumn(name = "media_id"), inverseJoinColumns = @JoinColumn(name = "genre_id"))
    private Set<Genre> genres = new HashSet<>();

    private BigDecimal rating;

    private byte[] coverImage;

    private byte[] thumbnail;

    @CreationTimestamp
    private Instant creationDate;

    @Enumerated(EnumType.STRING)
    private ReleaseState releaseState;

    @Enumerated(EnumType.STRING)
    private ProgressState progressState;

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
