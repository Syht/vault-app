package com.syht.vaultapp.api.response;

import com.syht.vaultapp.api.model.ExternalProviderStatus;

public record ExternalProviderAvailability(String mediaType, String provider, String label, ExternalProviderStatus status) {}
