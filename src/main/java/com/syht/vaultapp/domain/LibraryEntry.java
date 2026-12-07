package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.ProgressState;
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
import jakarta.validation.constraints.NotNull;
import java.io.Serial;
import java.io.Serializable;
import java.math.BigDecimal;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.ToString;
import org.hibernate.proxy.HibernateProxy;

@Getter
@ToString(onlyExplicitlyIncluded = true, doNotUseGetters = true)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(
    name = "library_entry",
    uniqueConstraints = @UniqueConstraint(name = "ux_library_entry_user_media", columnNames = { "user_id", "media_id" })
)
public class LibraryEntry implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private static final BigDecimal MAX_RATING = BigDecimal.TEN;
    private static final BigDecimal RATING_STEP = new BigDecimal("0.5");

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "sequenceGenerator")
    @SequenceGenerator(name = "sequenceGenerator")
    @ToString.Include
    private Long id;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    private User user;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "media_id", nullable = false, updatable = false)
    private Media media;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "progress_state", nullable = false, length = 50)
    private ProgressState progressState;

    private BigDecimal personalRating;

    private Integer page;

    private Integer volume;

    private Integer chapter;

    private Integer season;

    private Integer episode;

    public LibraryEntry(User user, Media media, ProgressState progressState) {
        this.user = Objects.requireNonNull(user, "Library entry user is required");
        this.media = Objects.requireNonNull(media, "Library entry media is required");
        setProgressState(progressState);
    }

    public void setProgressState(ProgressState progressState) {
        this.progressState = Objects.requireNonNull(progressState, "Progress state is required");
    }

    public void setPersonalRating(BigDecimal personalRating) {
        if (
            personalRating != null &&
            (personalRating.compareTo(BigDecimal.ONE) < 0 ||
                personalRating.compareTo(MAX_RATING) > 0 ||
                personalRating.remainder(RATING_STEP).signum() != 0)
        ) {
            throw new IllegalArgumentException("Personal rating must be between 1 and 10 in increments of 0.5");
        }
        this.personalRating = personalRating;
    }

    public void updateProgress(Integer page, Integer volume, Integer chapter, Integer season, Integer episode) {
        if (isNonPositive(page) || isNonPositive(volume) || isNonPositive(chapter) || isNonPositive(season) || isNonPositive(episode)) {
            throw new IllegalArgumentException("Progress positions must be positive");
        }
        if ((season == null) != (episode == null)) {
            throw new IllegalArgumentException("Season and episode must be recorded together");
        }

        boolean validForMedia =
            switch (media.getMediaType()) {
                case BOOK -> volume == null && chapter == null && season == null;
                case COMICS -> page == null && chapter == null && season == null;
                case MANGA -> page == null && volume == null && season == null;
                case ANIME, SERIES -> page == null && volume == null && chapter == null;
                case FILM -> page == null && volume == null && chapter == null && season == null;
            };
        if (!validForMedia) {
            throw new IllegalArgumentException("Progress position does not match the media type");
        }

        this.page = page;
        this.volume = volume;
        this.chapter = chapter;
        this.season = season;
        this.episode = episode;
    }

    private static boolean isNonPositive(Integer position) {
        return position != null && position <= 0;
    }

    @Override
    public final boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof LibraryEntry entry)) {
            return false;
        }
        Long identifier = identifier(this);
        return identifier != null && identifier.equals(identifier(entry));
    }

    @Override
    public final int hashCode() {
        return LibraryEntry.class.hashCode();
    }

    private static Long identifier(LibraryEntry entry) {
        return entry instanceof HibernateProxy proxy ? (Long) proxy.getHibernateLazyInitializer().getInternalIdentifier() : entry.id;
    }
}
