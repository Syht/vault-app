package com.syht.vaultapp.repository;

import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.domain.Genre;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

/**
 * Spring Data JPA repository for the {@link Genre} entity.
 */
@Repository
public interface GenreRepository extends JpaRepository<Genre, Long> {
    Optional<Genre> findByName(MediaGenre name);

    List<Genre> findByNameIn(Collection<MediaGenre> names);

    @Modifying
    @Query(
        value = """
        INSERT INTO genre (id, name)
        SELECT nextval('sequence_generator'), :name
        WHERE NOT EXISTS (SELECT 1 FROM genre WHERE name = :name)
        ON CONFLICT (name) DO NOTHING
        """,
        nativeQuery = true
    )
    void ensureExists(@Param("name") String name);
}
