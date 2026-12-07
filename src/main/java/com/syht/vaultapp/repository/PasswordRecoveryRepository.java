package com.syht.vaultapp.repository;

import com.syht.vaultapp.domain.PasswordRecovery;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PasswordRecoveryRepository extends JpaRepository<PasswordRecovery, Long> {}
