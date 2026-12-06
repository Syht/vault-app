package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.web.rest.vm.LoginVM;
import com.syht.vaultapp.web.rest.vm.ManagedUserVM;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;

class WebModelContractsTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void readsAndWritesInheritedManagedUserPropertiesAndDefaults() throws Exception {
        var user = objectMapper.readValue(
            """
            {"login":"valid-user","email":"user@example.com","password":"fixture-password"}
            """,
            ManagedUserVM.class
        );

        assertThat(user.getLogin()).isEqualTo("valid-user");
        assertThat(user.getEmail()).isEqualTo("user@example.com");
        assertThat(user.isActivated()).isFalse();
        assertThat(user.getAuthorities()).isNull();
        assertThat("fixture-password".equals(user.getPassword())).isTrue();

        var json = objectMapper.valueToTree(user);
        assertThat(json.path("login").asText()).isEqualTo("valid-user");
        assertThat(json.path("activated").isBoolean()).isTrue();
        assertThat(json.path("activated").asBoolean()).isFalse();
    }

    @Test
    void keepsLoginRememberMeJavaBeanNamingAndDefault() throws Exception {
        var login = objectMapper.readValue(
            """
            {"username":"valid-user","password":"fixture-password"}
            """,
            LoginVM.class
        );
        assertThat(login.isRememberMe()).isFalse();

        login.setRememberMe(true);

        assertThat(objectMapper.valueToTree(login).path("rememberMe").asBoolean()).isTrue();
    }

    @Test
    void serializesJwtUsingOnlyTheExistingPropertyName() {
        var jwt = new AuthenticateController.JWTToken("fixture-token");
        var json = objectMapper.valueToTree(jwt);

        assertThat(json.size()).isEqualTo(1);
        assertThat("fixture-token".equals(json.path("id_token").asText())).isTrue();
    }

    @Test
    void validatesModelConstraintsAndInheritedUserConstraints() {
        var login = new LoginVM();
        var user = new ManagedUserVM();
        user.setLogin("invalid(login");
        user.setEmail("invalid");
        user.setPassword("bad");

        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();

            assertThat(validator.validate(login))
                .extracting(violation -> violation.getPropertyPath().toString())
                .containsExactlyInAnyOrder("username", "password");
            assertThat(validator.validate(user))
                .extracting(violation -> violation.getPropertyPath().toString())
                .contains("login", "email", "password");
        }
    }
}
