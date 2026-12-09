package com.syht.vaultapp.service.external;

import lombok.Getter;

@Getter
public class ExternalMediaException extends RuntimeException {

    private final Reason reason;

    public ExternalMediaException(Reason reason) {
        this(reason, reason.message);
    }

    public ExternalMediaException(Reason reason, String message) {
        super(message);
        this.reason = reason;
    }

    public enum Reason {
        INVALID_INPUT("Invalid external media request"),
        DISABLED("The external metadata provider is disabled"),
        MISCONFIGURED("The external metadata provider configuration is incomplete"),
        COMMUNICATION("Unable to communicate with the external metadata provider"),
        UNAVAILABLE("The external metadata provider is unavailable"),
        NOT_FOUND("The external work was not found"),
        RATE_LIMITED("The external metadata provider rate limit was reached"),
        TIMEOUT("The external metadata provider timed out"),
        INVALID_RESPONSE("The external metadata provider returned an invalid response"),
        RIGHTS_UNVERIFIED("The rights to import this metadata have not been verified"),
        PREVIEW_CHANGED("The external preview has changed. Request a fresh preview and review your edits before confirming"),
        REFERENCE_CONFLICT("The external reference is associated with a different media type");

        private final String message;

        Reason(String message) {
            this.message = message;
        }
    }
}
