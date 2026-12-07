package com.syht.vaultapp.service;

public class LibraryWriteException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    LibraryWriteException(String message, Throwable cause) {
        super(message, cause);
    }
}
