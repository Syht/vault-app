package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.MediaGenre;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import org.hibernate.proxy.HibernateProxy;

@Getter
@Setter
@ToString(onlyExplicitlyIncluded = true, doNotUseGetters = true)
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "genre")
public class Genre {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "sequenceGenerator")
    @SequenceGenerator(name = "sequenceGenerator")
    @ToString.Include
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(unique = true, nullable = false)
    @ToString.Include
    private MediaGenre name;

    @Override
    public final boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof Genre genre)) {
            return false;
        }
        Long identifier = identifier(this);
        return identifier != null && identifier.equals(identifier(genre));
    }

    @Override
    public final int hashCode() {
        return Genre.class.hashCode();
    }

    private static Long identifier(Genre genre) {
        return genre instanceof HibernateProxy proxy ? (Long) proxy.getHibernateLazyInitializer().getInternalIdentifier() : genre.id;
    }
}
