package com.syht.vaultapp.api.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.syht.vaultapp.api.json.LibraryTrackingNumbers;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record LibraryRatingRequest(@NotNull @JsonDeserialize(using = LibraryTrackingNumbers.Rating.class) BigDecimal personalRating) {
    @Override
    public String toString() {
        return "LibraryRatingRequest[]";
    }
}
