package com.syht.vaultapp.repository;

import com.syht.vaultapp.domain.User;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import java.util.Optional;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

/**
 * Spring Data JPA repository for the {@link User} entity.
 */
@Repository
public interface UserRepository extends JpaRepository<User, Long> {
    String USERS_BY_LOGIN_CACHE = "usersByLogin";

    String USERS_BY_EMAIL_CACHE = "usersByEmail";
    Optional<User> findOneByEmailIgnoreCase(String email);
    Optional<User> findOneByLogin(String login);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where lower(u.email) = lower(:email)")
    Optional<User> lockByEmail(@Param("email") String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> lockById(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.login = :login")
    Optional<User> lockByLogin(@Param("login") String login);

    @EntityGraph(attributePaths = "authorities")
    @Cacheable(cacheNames = USERS_BY_LOGIN_CACHE)
    Optional<User> findOneWithAuthoritiesByLogin(String login);

    // Authentication must read committed credentials even if a concurrent read cached an older hash.
    @EntityGraph(attributePaths = "authorities")
    @QueryHints(
        {
            @QueryHint(name = "jakarta.persistence.cache.retrieveMode", value = "BYPASS"),
            @QueryHint(name = "jakarta.persistence.cache.storeMode", value = "BYPASS"),
        }
    )
    Optional<User> findForAuthenticationByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = "authorities")
    @QueryHints(
        {
            @QueryHint(name = "jakarta.persistence.cache.retrieveMode", value = "BYPASS"),
            @QueryHint(name = "jakarta.persistence.cache.storeMode", value = "BYPASS"),
        }
    )
    Optional<User> findForAuthenticationByLogin(String login);

    Page<User> findAllByIdNotNullAndActivatedIsTrue(Pageable pageable);
}
