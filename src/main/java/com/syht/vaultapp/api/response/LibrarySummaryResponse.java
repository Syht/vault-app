package com.syht.vaultapp.api.response;

import java.util.Map;

public record LibrarySummaryResponse(long total, Map<String, Long> byStatus, Map<String, Long> byMediaType) {
    public LibrarySummaryResponse {
        byStatus = Map.copyOf(byStatus);
        byMediaType = Map.copyOf(byMediaType);
    }

    @Override
    public String toString() {
        return "LibrarySummaryResponse";
    }
}
