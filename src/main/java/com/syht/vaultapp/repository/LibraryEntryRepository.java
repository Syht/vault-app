package com.syht.vaultapp.repository;

import com.syht.vaultapp.api.model.MediaType;
import com.syht.vaultapp.api.model.ProgressState;
import com.syht.vaultapp.domain.LibraryEntry;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LibraryEntryRepository extends JpaRepository<LibraryEntry, Long> {
    @EntityGraph(attributePaths = "media")
    Optional<LibraryEntry> findByUserIdAndMediaId(Long userId, Long mediaId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT entry FROM LibraryEntry entry WHERE entry.user.id = :userId AND entry.media.id = :mediaId")
    Optional<LibraryEntry> lockByUserIdAndMediaId(@Param("userId") Long userId, @Param("mediaId") Long mediaId);

    @Query(
        value = """
        SELECT entry FROM LibraryEntry entry JOIN FETCH entry.media media
        WHERE entry.user.id = :userId
          AND (:normalizedTitle = '' OR LOCATE(:normalizedTitle, media.normalizedTitle) > 0)
          AND (:mediaType IS NULL OR media.mediaType = :mediaType)
          AND (:progressState IS NULL OR entry.progressState = :progressState)
        ORDER BY media.normalizedTitle, media.id
        """,
        countQuery = """
        SELECT COUNT(entry) FROM LibraryEntry entry JOIN entry.media media
        WHERE entry.user.id = :userId
          AND (:normalizedTitle = '' OR LOCATE(:normalizedTitle, media.normalizedTitle) > 0)
          AND (:mediaType IS NULL OR media.mediaType = :mediaType)
          AND (:progressState IS NULL OR entry.progressState = :progressState)
        """
    )
    Page<LibraryEntry> findLibraryEntries(
        @Param("userId") Long userId,
        @Param("normalizedTitle") String normalizedTitle,
        @Param("mediaType") MediaType mediaType,
        @Param("progressState") ProgressState progressState,
        Pageable pageable
    );

    @Modifying
    @Query("DELETE FROM LibraryEntry entry WHERE entry.user.id = :userId AND entry.media.id = :mediaId")
    void removeLibraryEntry(@Param("userId") Long userId, @Param("mediaId") Long mediaId);

    boolean existsByMediaId(Long mediaId);

    @Query(
        """
        SELECT entry.progressState AS progressState, media.mediaType AS mediaType, COUNT(entry) AS entryCount
        FROM LibraryEntry entry JOIN entry.media media
        WHERE entry.user.id = :userId
        GROUP BY entry.progressState, media.mediaType
        """
    )
    List<SummaryCount> summarizeByUserId(@Param("userId") Long userId);

    interface SummaryCount {
        ProgressState getProgressState();

        MediaType getMediaType();

        long getEntryCount();
    }

    @Query(value = "SELECT AVG(personal_rating) FROM library_entry WHERE media_id = :mediaId", nativeQuery = true)
    Optional<BigDecimal> findAveragePersonalRatingByMediaId(@Param("mediaId") Long mediaId);

    @Query(
        value = """
        SELECT entry.media_id AS "mediaId", AVG(entry.personal_rating) AS "averageRating",
               COALESCE(BOOL_OR(entry.user_id = (SELECT id FROM jhi_user WHERE login = :login)), FALSE) AS "inLibrary"
        FROM library_entry entry
        WHERE entry.media_id IN (:mediaIds)
        GROUP BY entry.media_id
        """,
        nativeQuery = true
    )
    List<CatalogMetadata> findCatalogMetadata(@Param("mediaIds") Collection<Long> mediaIds, @Param("login") String login);

    interface CatalogMetadata {
        Long getMediaId();

        BigDecimal getAverageRating();

        boolean getInLibrary();
    }
}
