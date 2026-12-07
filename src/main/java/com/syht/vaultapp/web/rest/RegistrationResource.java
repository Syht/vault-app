package com.syht.vaultapp.web.rest;

import com.fasterxml.jackson.databind.JsonNode;
import com.syht.vaultapp.config.Constants;
import com.syht.vaultapp.service.MailService;
import com.syht.vaultapp.service.RegistrationActivationService;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import com.syht.vaultapp.web.rest.vm.ManagedUserVM;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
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
@RequestMapping("/api")
@RequiredArgsConstructor
public class RegistrationResource {

    private final RegistrationActivationService activation;
    private final MailService mail;

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public void register(@Valid @RequestBody RegistrationRequest request, BindingResult errors) {
        requireValid(errors);
        requireMail();
        AdminUserDTO details = new AdminUserDTO();
        details.setLogin(request.login());
        details.setEmail(request.email());
        details.setLangKey(request.langKey());
        try {
            activation.register(details);
        } catch (DataIntegrityViolationException ex) {
            // A concurrent registration may win the uniqueness constraint.
            throw problem(HttpStatus.CONFLICT, "Registration could not be completed", "error.registration.conflict");
        }
    }

    @PostMapping("/activate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void activate(@Valid @RequestBody ActivationRequest request, BindingResult errors) {
        requireValid(errors);
        String code = request.code() == null ? null : request.code().textValue();
        String password = request.newPassword() == null ? null : request.newPassword().textValue();
        if (code == null || !code.matches("[0-9]{6}") || !validPassword(password)) {
            throw problem(HttpStatus.BAD_REQUEST, "Invalid activation request", "error.activation.invalidRequest");
        }
        if (!activation.activate(request.email(), code, password)) {
            throw problem(HttpStatus.BAD_REQUEST, "Activation could not be completed", "error.activation.invalidCode");
        }
    }

    @PostMapping("/activate/resend")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void resend(@Valid @RequestBody ResendRequest request, BindingResult errors) {
        requireValid(errors);
        requireMail();
        activation.resend(request.email());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Void> malformedRequest() {
        return ResponseEntity.badRequest().build();
    }

    private void requireMail() {
        if (!mail.isMailConfigured()) {
            throw problem(HttpStatus.SERVICE_UNAVAILABLE, "Email confirmation is unavailable", "error.registration.mailUnavailable");
        }
    }

    private static void requireValid(BindingResult errors) {
        if (errors.hasErrors()) {
            throw problem(HttpStatus.BAD_REQUEST, "Invalid registration request", "error.registration.invalidRequest");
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

    private static ErrorResponseException problem(HttpStatus status, String title, String key) {
        return new ErrorResponseException(
            status,
            ProblemDetailWithCauseBuilder.instance().withStatus(status.value()).withTitle(title).withProperty("message", key).build(),
            null
        );
    }

    public record RegistrationRequest(
        @NotBlank @Size(max = 50) @Pattern(regexp = Constants.LOGIN_REGEX) String login,
        @NotBlank @Email @Size(min = 5, max = 254) String email,
        @Size(min = 2, max = 10) String langKey
    ) {
        @Override
        public String toString() {
            return "RegistrationRequest";
        }
    }

    public record ActivationRequest(@NotBlank @Email @Size(min = 5, max = 254) String email, JsonNode code, JsonNode newPassword) {
        @Override
        public String toString() {
            return "ActivationRequest";
        }
    }

    public record ResendRequest(@NotBlank @Email @Size(min = 5, max = 254) String email) {
        @Override
        public String toString() {
            return "ResendRequest";
        }
    }
}
