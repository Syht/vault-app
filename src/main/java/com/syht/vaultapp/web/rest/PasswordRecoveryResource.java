package com.syht.vaultapp.web.rest;

import com.fasterxml.jackson.databind.JsonNode;
import com.syht.vaultapp.service.PasswordRecoveryService;
import com.syht.vaultapp.web.rest.vm.ManagedUserVM;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindingResult;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tech.jhipster.web.rest.errors.ProblemDetailWithCause.ProblemDetailWithCauseBuilder;

@RestController
@RequestMapping("/api/account/reset-password")
@RequiredArgsConstructor
public class PasswordRecoveryResource {

    private final PasswordRecoveryService recovery;

    @PostMapping("/init")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void request(@Valid @RequestBody RecoveryRequest request, BindingResult errors) {
        requireValid(errors);
        recovery.request(request.email());
    }

    @PostMapping("/finish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void finish(@Valid @RequestBody RecoveryConfirmation request, BindingResult errors) {
        requireValid(errors);
        String code = request.code() == null ? null : request.code().textValue();
        String password = request.newPassword() == null ? null : request.newPassword().textValue();
        if (code == null || !code.matches("[0-9]{6}") || !validPassword(password)) {
            throw problem("Invalid password recovery request", "error.passwordRecovery.invalidRequest");
        }
        if (!recovery.finish(request.email(), code, password)) {
            throw problem("Password recovery could not be completed", "error.passwordRecovery.invalidCode");
        }
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Void> malformedRequest() {
        return ResponseEntity.badRequest().build();
    }

    private static void requireValid(BindingResult errors) {
        if (errors.hasErrors()) {
            throw problem("Invalid password recovery request", "error.passwordRecovery.invalidRequest");
        }
    }

    private static boolean validPassword(String password) {
        return (
            password != null &&
            password.length() >= ManagedUserVM.PASSWORD_MIN_LENGTH &&
            password.length() <= ManagedUserVM.PASSWORD_MAX_LENGTH &&
            password.getBytes(StandardCharsets.UTF_8).length <= 72
        );
    }

    private static ErrorResponseException problem(String title, String key) {
        return new ErrorResponseException(
            HttpStatus.BAD_REQUEST,
            ProblemDetailWithCauseBuilder.instance()
                .withStatus(HttpStatus.BAD_REQUEST.value())
                .withTitle(title)
                .withProperty("message", key)
                .build(),
            null
        );
    }

    public record RecoveryRequest(@NotBlank @Email @Size(min = 5, max = 254) String email) {
        @Override
        public String toString() {
            return "RecoveryRequest";
        }
    }

    public record RecoveryConfirmation(@NotBlank @Email @Size(min = 5, max = 254) String email, JsonNode code, JsonNode newPassword) {
        @Override
        public String toString() {
            return "RecoveryConfirmation";
        }
    }
}
