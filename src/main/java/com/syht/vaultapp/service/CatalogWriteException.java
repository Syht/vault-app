package com.syht.vaultapp.service;

import lombok.Getter;

@Getter
public class CatalogWriteException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final Reason reason;

    CatalogWriteException(Reason reason, String message) {
        this(reason, message, null);
    }

    CatalogWriteException(Reason reason, String message, Throwable cause) {
        super(message, cause);
        this.reason = reason;
    }

    public enum Reason {
        INVALID_INPUT,
        DUPLICATE,
        REFERENCED,
        PERSISTENCE_FAILURE,
    }
}
