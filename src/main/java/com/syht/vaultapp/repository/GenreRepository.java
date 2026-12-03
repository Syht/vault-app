package com.syht.vaultapp.repository;

import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.domain.Genre;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

/**
 * Spring Data JPA repository for the {@link Genre} entity.
 */
@Repository
public interface GenreRepository extends JpaRepository<Genre, Long> {
    Optional<Genre> findByName(MediaGenre name);
}
