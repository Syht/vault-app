package com.syht.vaultapp.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "password_recovery")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PasswordRecovery extends EmailCodeState {

    public PasswordRecovery(Long userId) {
        super(userId);
    }
}
