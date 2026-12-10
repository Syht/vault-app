package com.syht.vaultapp.api.response;

import java.net.URI;

public record CatalogFieldAttribution(String license, String attribution, URI sourceUrl, boolean modified) {}
