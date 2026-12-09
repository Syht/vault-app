package com.syht.vaultapp.api.request;

import com.syht.vaultapp.api.model.MediaDTO;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record ExternalMediaImportRequest(
    @NotNull @Valid ExternalMediaKey reference,
    @NotNull @Valid MediaDTO media,
    @NotNull @Pattern(regexp = "^[a-f0-9]{64}$") String revision,
    Boolean descriptionDerivedFromProvider,
    @Pattern(regexp = "^OL[0-9]{1,20}M$") String editionId
) {}
