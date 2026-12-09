package com.syht.vaultapp.api.request;

import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ExternalMediaKey(
    @NotBlank @Size(max = 50) String provider,
    @NotBlank @Size(max = 50) String namespace,
    @NotBlank @Size(max = 255) String externalId,
    @NotNull ExternalMediaGranularity granularity
) {}
