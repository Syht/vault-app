package com.syht.vaultapp.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "registration_activation")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RegistrationActivation extends EmailCodeState {

    public RegistrationActivation(Long userId) {
        super(userId);
    }
}
