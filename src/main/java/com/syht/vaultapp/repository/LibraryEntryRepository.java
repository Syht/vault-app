package com.syht.vaultapp.repository;

import com.syht.vaultapp.domain.LibraryEntry;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LibraryEntryRepository extends JpaRepository<LibraryEntry, Long> {
    Optional<LibraryEntry> findByUserIdAndMediaId(Long userId, Long mediaId);

    boolean existsByMediaId(Long mediaId);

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
