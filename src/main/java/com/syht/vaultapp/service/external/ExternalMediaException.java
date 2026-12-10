package com.syht.vaultapp.service.external;

import lombok.Getter;

@Getter
public class ExternalMediaException extends RuntimeException {

    private final Reason reason;
    private final Diagnostic diagnostic;

    public ExternalMediaException(Reason reason) {
        this(reason, Diagnostic.ADAPTER);
    }

    ExternalMediaException(Reason reason, Diagnostic diagnostic) {
        super(reason.message);
        this.reason = reason;
        this.diagnostic = diagnostic;
    }

    public ExternalMediaException(Reason reason, String message) {
        super(message);
        this.reason = reason;
        this.diagnostic = Diagnostic.ADAPTER;
    }

    enum Diagnostic {
        ADAPTER,
        COOLDOWN,
        HTTP_ENVELOPE,
        HTTP_STATUS,
        HTTP_TRANSPORT,
        HTTP_DECODING,
        WIKIDATA_ACTION_ERROR,
        WIKIDATA_SEARCH,
        WIKIDATA_ENTITY_BATCH,
        WIKIDATA_ENTITY_RECORD,
        WIKIDATA_TITLE,
        PROVIDER_CONTRACT,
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
        REFERENCE_CONFLICT("The external reference conflicts with another catalog work or media type");

        private final String message;

        Reason(String message) {
            this.message = message;
        }
    }
}
