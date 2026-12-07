package com.syht.vaultapp.service;

import lombok.Getter;

@Getter
public class LibraryWriteException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final Reason reason;

    LibraryWriteException(String message, Throwable cause) {
        this(Reason.PERSISTENCE_FAILURE, message, cause);
    }

    LibraryWriteException(Reason reason, String message, Throwable cause) {
        super(message, cause);
        this.reason = reason;
    }

    public enum Reason {
        INVALID_INPUT,
        PERSISTENCE_FAILURE,
    }
}
