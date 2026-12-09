package com.syht.vaultapp.api.response;

import com.syht.vaultapp.api.model.ExternalMediaGranularity;
import java.util.Map;

public record CatalogDataSource(
    String provider,
    String label,
    ExternalMediaGranularity granularity,
    Map<String, CatalogFieldAttribution> fields
) {}
