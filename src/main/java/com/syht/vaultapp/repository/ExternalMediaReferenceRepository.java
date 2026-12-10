package com.syht.vaultapp.repository;

import com.syht.vaultapp.domain.ExternalMediaReference;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ExternalMediaReferenceRepository extends JpaRepository<ExternalMediaReference, Long> {
    List<ExternalMediaReference> findByMediaIdOrderById(Long mediaId);

    @Query(
        """
        select reference.media.id
        from ExternalMediaReference reference
        where reference.provider = :provider and reference.namespace = :namespace and reference.externalId = :externalId
        """
    )
    Optional<Long> findMediaId(String provider, String namespace, String externalId);
}
