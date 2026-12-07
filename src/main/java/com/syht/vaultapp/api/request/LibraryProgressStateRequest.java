package com.syht.vaultapp.api.request;

import com.syht.vaultapp.api.model.ProgressState;
import jakarta.validation.constraints.NotNull;

public record LibraryProgressStateRequest(@NotNull ProgressState progressState) {
    @Override
    public String toString() {
        return "LibraryProgressStateRequest[]";
    }
}
