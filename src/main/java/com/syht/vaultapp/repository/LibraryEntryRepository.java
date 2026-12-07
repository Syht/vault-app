package com.syht.vaultapp.repository;

import com.syht.vaultapp.domain.LibraryEntry;
import java.math.BigDecimal;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LibraryEntryRepository extends JpaRepository<LibraryEntry, Long> {
    Optional<LibraryEntry> findByUserIdAndMediaId(Long userId, Long mediaId);

    boolean existsByMediaId(Long mediaId);

    @Query(value = "SELECT AVG(personal_rating) FROM library_entry WHERE media_id = :mediaId", nativeQuery = true)
    Optional<BigDecimal> findAveragePersonalRatingByMediaId(@Param("mediaId") Long mediaId);
}
