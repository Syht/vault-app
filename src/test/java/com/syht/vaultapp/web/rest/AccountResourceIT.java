package com.syht.vaultapp.web.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.syht.vaultapp.IntegrationTest;
import com.syht.vaultapp.config.Constants;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.AuthorityRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.AuthoritiesConstants;
import com.syht.vaultapp.service.MailService;
import com.syht.vaultapp.service.UserService;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import com.syht.vaultapp.service.dto.PasswordChangeDTO;
import com.syht.vaultapp.web.rest.vm.ManagedUserVM;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.apache.commons.lang3.RandomStringUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Integration tests for the {@link AccountResource} REST controller.
 */
@AutoConfigureMockMvc
@IntegrationTest
class AccountResourceIT {

    static final String TEST_USER_LOGIN = "test";

    @Autowired
    private ObjectMapper om;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuthorityRepository authorityRepository;

    @Autowired
    private UserService userService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private MockMvc restAccountMockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @MockBean
    private MailService mail;

    private Long numberOfUsers;

    @BeforeEach
    public void countUsers() {
        numberOfUsers = userRepository.count();
        when(mail.isMailConfigured()).thenReturn(true);
    }

    @AfterEach
    public void cleanupAndCheck() {
        assertThat(userRepository.count()).isEqualTo(numberOfUsers);
        numberOfUsers = null;
    }

    @Test
    @WithUnauthenticatedMockUser
    void testNonAuthenticatedUser() throws Exception {
        restAccountMockMvc
            .perform(get("/api/authenticate").accept(MediaType.TEXT_PLAIN))
            .andExpect(status().isOk())
            .andExpect(content().string(""));
    }

    @Test
    @WithMockUser(TEST_USER_LOGIN)
    void testAuthenticatedUser() throws Exception {
        restAccountMockMvc
            .perform(get("/api/authenticate").with(request -> request).accept(MediaType.TEXT_PLAIN))
            .andExpect(status().isOk())
            .andExpect(content().string(TEST_USER_LOGIN));
    }

    @Test
    @WithMockUser(TEST_USER_LOGIN)
    void testGetExistingAccount() throws Exception {
        Set<String> authorities = new HashSet<>();
        authorities.add(AuthoritiesConstants.ADMIN);

        AdminUserDTO user = new AdminUserDTO();
        user.setLogin(TEST_USER_LOGIN);
        user.setFirstName("john");
        user.setLastName("doe");
        user.setEmail("john.doe@jhipster.com");
        user.setImageUrl("http://placehold.it/50x50");
        user.setLangKey("en");
        user.setAuthorities(authorities);
        userService.createUser(user);

        restAccountMockMvc
            .perform(get("/api/account").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON_VALUE))
            .andExpect(jsonPath("$.login").value(TEST_USER_LOGIN))
            .andExpect(jsonPath("$.firstName").value("john"))
            .andExpect(jsonPath("$.lastName").value("doe"))
            .andExpect(jsonPath("$.email").value("john.doe@jhipster.com"))
            .andExpect(jsonPath("$.imageUrl").value("http://placehold.it/50x50"))
            .andExpect(jsonPath("$.langKey").value("en"))
            .andExpect(jsonPath("$.authorities").value(AuthoritiesConstants.ADMIN));

        userService.deleteUser(TEST_USER_LOGIN);
    }

    @Test
    void testGetUnknownAccount() throws Exception {
        restAccountMockMvc.perform(get("/api/account").accept(MediaType.APPLICATION_PROBLEM_JSON)).andExpect(status().isUnauthorized());
    }

    @Test
    @Transactional
    void testRegisterValid() throws Exception {
        ManagedUserVM validUser = new ManagedUserVM();
        validUser.setLogin("test-register-valid");
        validUser.setPassword("password");
        validUser.setFirstName("Alice");
        validUser.setLastName("Test");
        validUser.setEmail("test-register-valid@example.com");
        validUser.setImageUrl("http://placehold.it/50x50");
        validUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        validUser.setAuthorities(Collections.singleton(AuthoritiesConstants.USER));
        assertThat(userRepository.findOneByLogin("test-register-valid")).isEmpty();

        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(validUser)))
            .andExpect(status().isCreated());

        assertThat(userRepository.findOneByLogin("test-register-valid")).hasValueSatisfying(user -> {
            assertThat(user.isActivated()).isFalse();
            assertThat(user.getPassword()).isNull();
        });

        userService.deleteUser("test-register-valid");
    }

    @Test
    @Transactional
    void testRegisterInvalidLogin() throws Exception {
        ManagedUserVM invalidUser = new ManagedUserVM();
        invalidUser.setLogin("funky-log(n"); // <-- invalid
        invalidUser.setPassword("password");
        invalidUser.setFirstName("Funky");
        invalidUser.setLastName("One");
        invalidUser.setEmail("funky@example.com");
        invalidUser.setActivated(true);
        invalidUser.setImageUrl("http://placehold.it/50x50");
        invalidUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        invalidUser.setAuthorities(Collections.singleton(AuthoritiesConstants.USER));

        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(invalidUser)))
            .andExpect(status().isBadRequest());

        Optional<User> user = userRepository.findOneByEmailIgnoreCase("funky@example.com");
        assertThat(user).isEmpty();
    }

    static Stream<ManagedUserVM> invalidUsers() {
        return Stream.of(
            createInvalidUser("bob", "password", "Bob", "Green", "invalid", true), // <-- invalid
            createInvalidUser("bob", null, "Bob", "Green", null, true),
            createInvalidUser("bob", null, "Bob", "Green", "", true)
        );
    }

    @ParameterizedTest
    @MethodSource("invalidUsers")
    @Transactional
    void testRegisterInvalidUsers(ManagedUserVM invalidUser) throws Exception {
        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(invalidUser)))
            .andExpect(status().isBadRequest());

        Optional<User> user = userRepository.findOneByLogin("bob");
        assertThat(user).isEmpty();
    }

    private static ManagedUserVM createInvalidUser(
        String login,
        String password,
        String firstName,
        String lastName,
        String email,
        boolean activated
    ) {
        ManagedUserVM invalidUser = new ManagedUserVM();
        invalidUser.setLogin(login);
        invalidUser.setPassword(password);
        invalidUser.setFirstName(firstName);
        invalidUser.setLastName(lastName);
        invalidUser.setEmail(email);
        invalidUser.setActivated(activated);
        invalidUser.setImageUrl("http://placehold.it/50x50");
        invalidUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        invalidUser.setAuthorities(Collections.singleton(AuthoritiesConstants.USER));
        return invalidUser;
    }

    @Test
    @Transactional
    void testRegisterDuplicateLogin() throws Exception {
        // First registration
        ManagedUserVM firstUser = new ManagedUserVM();
        firstUser.setLogin("alice");
        firstUser.setPassword("password");
        firstUser.setFirstName("Alice");
        firstUser.setLastName("Something");
        firstUser.setEmail("alice@example.com");
        firstUser.setImageUrl("http://placehold.it/50x50");
        firstUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        firstUser.setAuthorities(Collections.singleton(AuthoritiesConstants.USER));

        // Duplicate login, different email
        ManagedUserVM secondUser = new ManagedUserVM();
        secondUser.setLogin(firstUser.getLogin());
        secondUser.setPassword(firstUser.getPassword());
        secondUser.setFirstName(firstUser.getFirstName());
        secondUser.setLastName(firstUser.getLastName());
        secondUser.setEmail("alice2@example.com");
        secondUser.setImageUrl(firstUser.getImageUrl());
        secondUser.setLangKey(firstUser.getLangKey());
        secondUser.setCreatedBy(firstUser.getCreatedBy());
        secondUser.setCreatedDate(firstUser.getCreatedDate());
        secondUser.setLastModifiedBy(firstUser.getLastModifiedBy());
        secondUser.setLastModifiedDate(firstUser.getLastModifiedDate());
        secondUser.setAuthorities(new HashSet<>(firstUser.getAuthorities()));

        // First user
        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(firstUser)))
            .andExpect(status().isCreated());

        Long originalId = userRepository.findOneByLogin("alice").orElseThrow().getId();
        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(secondUser)))
            .andExpect(status().isBadRequest());
        assertThat(userRepository.findOneByEmailIgnoreCase("alice2@example.com")).isEmpty();
        assertThat(userRepository.findOneByLogin("alice").orElseThrow().getId()).isEqualTo(originalId);

        userService.deleteUser("alice");
    }

    @Test
    @Transactional
    void testRegisterDuplicateEmail() throws Exception {
        // First user
        ManagedUserVM firstUser = new ManagedUserVM();
        firstUser.setLogin("test-register-duplicate-email");
        firstUser.setPassword("password");
        firstUser.setFirstName("Alice");
        firstUser.setLastName("Test");
        firstUser.setEmail("test-register-duplicate-email@example.com");
        firstUser.setImageUrl("http://placehold.it/50x50");
        firstUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        firstUser.setAuthorities(Collections.singleton(AuthoritiesConstants.USER));

        // Register first user
        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(firstUser)))
            .andExpect(status().isCreated());

        Optional<User> testUser1 = userRepository.findOneByLogin("test-register-duplicate-email");
        assertThat(testUser1).isPresent();

        // Duplicate email, different login
        ManagedUserVM secondUser = new ManagedUserVM();
        secondUser.setLogin("test-register-duplicate-email-2");
        secondUser.setPassword(firstUser.getPassword());
        secondUser.setFirstName(firstUser.getFirstName());
        secondUser.setLastName(firstUser.getLastName());
        secondUser.setEmail(firstUser.getEmail());
        secondUser.setImageUrl(firstUser.getImageUrl());
        secondUser.setLangKey(firstUser.getLangKey());
        secondUser.setAuthorities(new HashSet<>(firstUser.getAuthorities()));

        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(secondUser)))
            .andExpect(status().isBadRequest());

        Optional<User> testUser2 = userRepository.findOneByLogin("test-register-duplicate-email");
        assertThat(testUser2).contains(testUser1.orElseThrow());

        Optional<User> testUser3 = userRepository.findOneByLogin("test-register-duplicate-email-2");
        assertThat(testUser3).isEmpty();

        // Duplicate email - with uppercase email address
        ManagedUserVM userWithUpperCaseEmail = new ManagedUserVM();
        userWithUpperCaseEmail.setId(firstUser.getId());
        userWithUpperCaseEmail.setLogin("test-register-duplicate-email-3");
        userWithUpperCaseEmail.setPassword(firstUser.getPassword());
        userWithUpperCaseEmail.setFirstName(firstUser.getFirstName());
        userWithUpperCaseEmail.setLastName(firstUser.getLastName());
        userWithUpperCaseEmail.setEmail("TEST-register-duplicate-email@example.com");
        userWithUpperCaseEmail.setImageUrl(firstUser.getImageUrl());
        userWithUpperCaseEmail.setLangKey(firstUser.getLangKey());
        userWithUpperCaseEmail.setAuthorities(new HashSet<>(firstUser.getAuthorities()));

        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(userWithUpperCaseEmail)))
            .andExpect(status().isBadRequest());

        Optional<User> testUser4 = userRepository.findOneByLogin("test-register-duplicate-email-3");
        assertThat(testUser4).isEmpty();
        userService.deleteUser("test-register-duplicate-email");
    }

    @Test
    @Transactional
    void testRegisterAdminIsIgnored() throws Exception {
        ManagedUserVM validUser = new ManagedUserVM();
        validUser.setLogin("badguy");
        validUser.setPassword("password");
        validUser.setFirstName("Bad");
        validUser.setLastName("Guy");
        validUser.setEmail("badguy@example.com");
        validUser.setActivated(true);
        validUser.setImageUrl("http://placehold.it/50x50");
        validUser.setLangKey(Constants.DEFAULT_LANGUAGE);
        validUser.setAuthorities(Collections.singleton(AuthoritiesConstants.ADMIN));

        restAccountMockMvc
            .perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(validUser)))
            .andExpect(status().isCreated());

        Optional<User> userDup = userRepository.findOneWithAuthoritiesByLogin("badguy");
        assertThat(userDup).isPresent();
        assertThat(userDup.orElseThrow().getAuthorities())
            .hasSize(1)
            .containsExactly(authorityRepository.findById(AuthoritiesConstants.USER).orElseThrow());

        userService.deleteUser("badguy");
    }

    @Test
    void testActivateAccount() throws Exception {
        String login = "activate-account";
        String email = login + "@example.com";
        try {
            restAccountMockMvc
                .perform(jsonPost("/api/register", Map.of("login", login, "email", email, "password", "preselected-password")))
                .andExpect(status().isCreated())
                .andExpect(content().string(""));
            String code = latestCode(email, 1);
            assertThat(code).matches("[0-9]{6}");
            User pending = userRepository.findOneByLogin(login).orElseThrow();
            assertThat(pending.getPassword()).isNull();
            assertThat(
                jdbc.queryForObject("SELECT code_verifier FROM registration_activation WHERE user_id = ?", String.class, pending.getId())
            ).doesNotContain(code);
            restAccountMockMvc
                .perform(
                    jsonPost(
                        "/api/activate",
                        Map.of("email", email.toUpperCase(Locale.ROOT), "code", code, "newPassword", "owner-password")
                    )
                )
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));
            restAccountMockMvc
                .perform(jsonPost("/api/activate", Map.of("email", email, "code", code, "newPassword", "other-password")))
                .andExpect(status().isBadRequest());
            User active = userRepository.findOneByLogin(login).orElseThrow();
            assertThat(active.isActivated()).isTrue();
            assertThat(passwordEncoder.matches("owner-password", active.getPassword())).isTrue();
            assertThat(passwordEncoder.matches("preselected-password", active.getPassword())).isFalse();
            when(mail.isMailConfigured()).thenReturn(false);
            restAccountMockMvc
                .perform(jsonPost("/api/authenticate", Map.of("username", login, "password", "owner-password")))
                .andExpect(status().isOk());
        } finally {
            userService.deleteUser(login);
        }
    }

    @Test
    @Transactional
    void testLegacyActivationLinkAndNumericJsonCodeAreRejected() throws Exception {
        restAccountMockMvc.perform(get("/api/activate?key=legacy-key")).andExpect(status().isMethodNotAllowed());
        restAccountMockMvc
            .perform(jsonPost("/api/activate", Map.of("email", "pending@example.com", "code", 123456, "newPassword", "owner-password")))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("error.activation.invalidRequest"));
    }

    @Test
    void failedMailCanBeResentWithoutReplacingTheAccountAndInvalidatesTheOldCode() throws Exception {
        String login = "activation-resend";
        String email = login + "@example.com";
        try {
            doThrow(new IllegalStateException("private-smtp-details")).when(mail).sendActivationEmail(eq(email), anyString(), anyString());
            restAccountMockMvc
                .perform(jsonPost("/api/register", Map.of("login", login, "email", email)))
                .andExpect(status().isCreated())
                .andExpect(content().string(""));
            String original = latestCode(email, 1);
            User pending = userRepository.findOneByLogin(login).orElseThrow();
            restAccountMockMvc
                .perform(jsonPost("/api/register", Map.of("login", "different-login", "email", email)))
                .andExpect(status().isBadRequest());
            restAccountMockMvc
                .perform(jsonPost("/api/activate/resend", Map.of("email", email)))
                .andExpect(status().isAccepted())
                .andExpect(content().string(""));
            latestCode(email, 1);
            new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                jdbc.update(
                    "UPDATE registration_activation SET send_history = ? WHERE user_id = ?",
                    Long.toString(Instant.now().minusSeconds(61).toEpochMilli()),
                    pending.getId()
                )
            );
            restAccountMockMvc
                .perform(jsonPost("/api/activate/resend", Map.of("email", email)))
                .andExpect(status().isAccepted())
                .andExpect(content().string(""));
            String replacement = latestCode(email, 2);
            assertThat(replacement).isNotEqualTo(original);
            restAccountMockMvc
                .perform(jsonPost("/api/activate", Map.of("email", email, "code", original, "newPassword", "owner-password")))
                .andExpect(status().isBadRequest())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).doesNotContain(original, "owner-password"));
            restAccountMockMvc
                .perform(jsonPost("/api/activate", Map.of("email", email, "code", replacement, "newPassword", "owner-password")))
                .andExpect(status().isNoContent());
            assertThat(userRepository.findOneByLogin(login).orElseThrow().getId()).isEqualTo(pending.getId());
        } finally {
            userService.deleteUser(login);
        }
    }

    @Test
    void concurrentSubmissionsConsumeTheCodeOnlyOnce() throws Exception {
        String login = "activation-concurrent";
        String email = login + "@example.com";
        try {
            restAccountMockMvc.perform(jsonPost("/api/register", Map.of("login", login, "email", email))).andExpect(status().isCreated());
            String code = latestCode(email, 1);
            var start = new CountDownLatch(1);
            try (var pool = Executors.newFixedThreadPool(2)) {
                var first = pool.submit(() -> activationStatus(start, email, code, "first-password"));
                var second = pool.submit(() -> activationStatus(start, email, code, "second-password"));
                start.countDown();
                int firstStatus = first.get(10, TimeUnit.SECONDS);
                int secondStatus = second.get(10, TimeUnit.SECONDS);
                assertThat(List.of(firstStatus, secondStatus)).containsExactlyInAnyOrder(204, 400);
                User active = userRepository.findOneByLogin(login).orElseThrow();
                assertThat(active.isActivated()).isTrue();
                assertThat(
                    passwordEncoder.matches(firstStatus == 204 ? "first-password" : "second-password", active.getPassword())
                ).isTrue();
            }
        } finally {
            userService.deleteUser(login);
        }
    }

    private int activationStatus(CountDownLatch start, String email, String code, String password) throws Exception {
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return restAccountMockMvc
            .perform(jsonPost("/api/activate", Map.of("email", email, "code", code, "newPassword", password)))
            .andReturn()
            .getResponse()
            .getStatus();
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder jsonPost(String path, Map<String, ?> body)
        throws Exception {
        return post(path).contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(body));
    }

    private String latestCode(String email, int sends) {
        var codes = ArgumentCaptor.forClass(String.class);
        verify(mail, times(sends)).sendActivationEmail(eq(email), anyString(), codes.capture());
        return codes.getValue();
    }

    @Test
    @Transactional
    @WithMockUser("save-account")
    void testSaveAccount() throws Exception {
        User user = new User();
        user.setLogin("save-account");
        user.setEmail("save-account@example.com");
        user.setPassword(RandomStringUtils.randomAlphanumeric(60));
        user.setActivated(true);
        userRepository.saveAndFlush(user);

        AdminUserDTO userDTO = new AdminUserDTO();
        userDTO.setLogin("not-used");
        userDTO.setFirstName("firstname");
        userDTO.setLastName("lastname");
        userDTO.setEmail("save-account@example.com");
        userDTO.setActivated(false);
        userDTO.setImageUrl("http://placehold.it/50x50");
        userDTO.setLangKey(Constants.DEFAULT_LANGUAGE);
        userDTO.setAuthorities(Collections.singleton(AuthoritiesConstants.ADMIN));

        restAccountMockMvc
            .perform(post("/api/account").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(userDTO)))
            .andExpect(status().isOk());

        User updatedUser = userRepository.findOneWithAuthoritiesByLogin(user.getLogin()).orElse(null);
        assertThat(updatedUser.getFirstName()).isEqualTo(userDTO.getFirstName());
        assertThat(updatedUser.getLastName()).isEqualTo(userDTO.getLastName());
        assertThat(updatedUser.getEmail()).isEqualTo(userDTO.getEmail());
        assertThat(updatedUser.getLangKey()).isEqualTo(userDTO.getLangKey());
        assertThat(updatedUser.getPassword()).isEqualTo(user.getPassword());
        assertThat(updatedUser.getImageUrl()).isEqualTo(userDTO.getImageUrl());
        assertThat(updatedUser.isActivated()).isTrue();
        assertThat(updatedUser.getAuthorities()).isEmpty();

        userService.deleteUser("save-account");
    }

    @Test
    @Transactional
    @WithMockUser("save-invalid-email")
    void testSaveInvalidEmail() throws Exception {
        User user = new User();
        user.setLogin("save-invalid-email");
        user.setEmail("save-invalid-email@example.com");
        user.setPassword(RandomStringUtils.randomAlphanumeric(60));
        user.setActivated(true);

        userRepository.saveAndFlush(user);

        AdminUserDTO userDTO = new AdminUserDTO();
        userDTO.setLogin("not-used");
        userDTO.setFirstName("firstname");
        userDTO.setLastName("lastname");
        userDTO.setEmail("invalid email");
        userDTO.setActivated(false);
        userDTO.setImageUrl("http://placehold.it/50x50");
        userDTO.setLangKey(Constants.DEFAULT_LANGUAGE);
        userDTO.setAuthorities(Collections.singleton(AuthoritiesConstants.ADMIN));

        restAccountMockMvc
            .perform(post("/api/account").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(userDTO)))
            .andExpect(status().isBadRequest());

        assertThat(userRepository.findOneByEmailIgnoreCase("invalid email")).isNotPresent();

        userService.deleteUser("save-invalid-email");
    }

    @Test
    @Transactional
    @WithMockUser("save-existing-email")
    void testSaveExistingEmail() throws Exception {
        User user = new User();
        user.setLogin("save-existing-email");
        user.setEmail("save-existing-email@example.com");
        user.setPassword(RandomStringUtils.randomAlphanumeric(60));
        user.setActivated(true);
        userRepository.saveAndFlush(user);

        User anotherUser = new User();
        anotherUser.setLogin("save-existing-email2");
        anotherUser.setEmail("save-existing-email2@example.com");
        anotherUser.setPassword(RandomStringUtils.randomAlphanumeric(60));
        anotherUser.setActivated(true);

        userRepository.saveAndFlush(anotherUser);

        AdminUserDTO userDTO = new AdminUserDTO();
        userDTO.setLogin("not-used");
        userDTO.setFirstName("firstname");
        userDTO.setLastName("lastname");
        userDTO.setEmail("save-existing-email2@example.com");
        userDTO.setActivated(false);
        userDTO.setImageUrl("http://placehold.it/50x50");
        userDTO.setLangKey(Constants.DEFAULT_LANGUAGE);
        userDTO.setAuthorities(Collections.singleton(AuthoritiesConstants.ADMIN));

        restAccountMockMvc
            .perform(post("/api/account").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(userDTO)))
            .andExpect(status().isBadRequest());

        User updatedUser = userRepository.findOneByLogin("save-existing-email").orElseThrow();
        assertThat(updatedUser.getEmail()).isEqualTo("save-existing-email@example.com");

        userService.deleteUser("save-existing-email");
        userService.deleteUser("save-existing-email2");
    }

    @Test
    @Transactional
    @WithMockUser("save-existing-email-and-login")
    void testSaveExistingEmailAndLogin() throws Exception {
        User user = new User();
        user.setLogin("save-existing-email-and-login");
        user.setEmail("save-existing-email-and-login@example.com");
        user.setPassword(RandomStringUtils.randomAlphanumeric(60));
        user.setActivated(true);
        userRepository.saveAndFlush(user);

        AdminUserDTO userDTO = new AdminUserDTO();
        userDTO.setLogin("not-used");
        userDTO.setFirstName("firstname");
        userDTO.setLastName("lastname");
        userDTO.setEmail("save-existing-email-and-login@example.com");
        userDTO.setActivated(false);
        userDTO.setImageUrl("http://placehold.it/50x50");
        userDTO.setLangKey(Constants.DEFAULT_LANGUAGE);
        userDTO.setAuthorities(Collections.singleton(AuthoritiesConstants.ADMIN));

        restAccountMockMvc
            .perform(post("/api/account").contentType(MediaType.APPLICATION_JSON).content(om.writeValueAsBytes(userDTO)))
            .andExpect(status().isOk());

        User updatedUser = userRepository.findOneByLogin("save-existing-email-and-login").orElse(null);
        assertThat(updatedUser.getEmail()).isEqualTo("save-existing-email-and-login@example.com");

        userService.deleteUser("save-existing-email-and-login");
    }

    @Test
    @Transactional
    @WithMockUser("change-password-wrong-existing-password")
    void testChangePasswordWrongExistingPassword() throws Exception {
        User user = new User();
        String currentPassword = RandomStringUtils.randomAlphanumeric(60);
        user.setPassword(passwordEncoder.encode(currentPassword));
        user.setLogin("change-password-wrong-existing-password");
        user.setEmail("change-password-wrong-existing-password@example.com");
        userRepository.saveAndFlush(user);

        restAccountMockMvc
            .perform(
                post("/api/account/change-password")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(om.writeValueAsBytes(new PasswordChangeDTO("1" + currentPassword, "new password")))
            )
            .andExpect(status().isBadRequest());

        User updatedUser = userRepository.findOneByLogin("change-password-wrong-existing-password").orElse(null);
        assertThat(passwordEncoder.matches("new password", updatedUser.getPassword())).isFalse();
        assertThat(passwordEncoder.matches(currentPassword, updatedUser.getPassword())).isTrue();

        userService.deleteUser("change-password-wrong-existing-password");
    }

    @Test
    @Transactional
    @WithMockUser("change-password")
    void testChangePassword() throws Exception {
        User user = new User();
        String currentPassword = RandomStringUtils.randomAlphanumeric(60);
        user.setPassword(passwordEncoder.encode(currentPassword));
        user.setLogin("change-password");
        user.setEmail("change-password@example.com");
        userRepository.saveAndFlush(user);

        restAccountMockMvc
            .perform(
                post("/api/account/change-password")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(om.writeValueAsBytes(new PasswordChangeDTO(currentPassword, "new password")))
            )
            .andExpect(status().isOk());

        User updatedUser = userRepository.findOneByLogin("change-password").orElse(null);
        assertThat(passwordEncoder.matches("new password", updatedUser.getPassword())).isTrue();

        userService.deleteUser("change-password");
    }

    @Test
    @Transactional
    @WithMockUser("change-password-too-small")
    void testChangePasswordTooSmall() throws Exception {
        User user = new User();
        String currentPassword = RandomStringUtils.randomAlphanumeric(60);
        user.setPassword(passwordEncoder.encode(currentPassword));
        user.setLogin("change-password-too-small");
        user.setEmail("change-password-too-small@example.com");
        userRepository.saveAndFlush(user);

        String newPassword = RandomStringUtils.random(ManagedUserVM.PASSWORD_MIN_LENGTH - 1);

        restAccountMockMvc
            .perform(
                post("/api/account/change-password")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(om.writeValueAsBytes(new PasswordChangeDTO(currentPassword, newPassword)))
            )
            .andExpect(status().isBadRequest());

        User updatedUser = userRepository.findOneByLogin("change-password-too-small").orElse(null);
        assertThat(updatedUser.getPassword()).isEqualTo(user.getPassword());

        userService.deleteUser("change-password-too-small");
    }

    @Test
    @Transactional
    @WithMockUser("change-password-too-long")
    void testChangePasswordTooLong() throws Exception {
        User user = new User();
        String currentPassword = RandomStringUtils.randomAlphanumeric(60);
        user.setPassword(passwordEncoder.encode(currentPassword));
        user.setLogin("change-password-too-long");
        user.setEmail("change-password-too-long@example.com");
        userRepository.saveAndFlush(user);

        String newPassword = RandomStringUtils.random(ManagedUserVM.PASSWORD_MAX_LENGTH + 1);

        restAccountMockMvc
            .perform(
                post("/api/account/change-password")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(om.writeValueAsBytes(new PasswordChangeDTO(currentPassword, newPassword)))
            )
            .andExpect(status().isBadRequest());

        User updatedUser = userRepository.findOneByLogin("change-password-too-long").orElse(null);
        assertThat(updatedUser.getPassword()).isEqualTo(user.getPassword());

        userService.deleteUser("change-password-too-long");
    }

    @Test
    @Transactional
    @WithMockUser("change-password-empty")
    void testChangePasswordEmpty() throws Exception {
        User user = new User();
        String currentPassword = RandomStringUtils.randomAlphanumeric(60);
        user.setPassword(passwordEncoder.encode(currentPassword));
        user.setLogin("change-password-empty");
        user.setEmail("change-password-empty@example.com");
        userRepository.saveAndFlush(user);

        restAccountMockMvc
            .perform(
                post("/api/account/change-password")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(om.writeValueAsBytes(new PasswordChangeDTO(currentPassword, "")))
            )
            .andExpect(status().isBadRequest());

        User updatedUser = userRepository.findOneByLogin("change-password-empty").orElse(null);
        assertThat(updatedUser.getPassword()).isEqualTo(user.getPassword());

        userService.deleteUser("change-password-empty");
    }

    @Test
    void recoveryRequestsAreGenericAndOnlyActiveAccountsReceiveCodes() throws Exception {
        String active = "recovery-active";
        String inactive = "recovery-inactive";
        try {
            createRecoveryAccount(active, true);
            createRecoveryAccount(inactive, false);
            for (String email : List.of(active + "@EXAMPLE.COM", inactive + "@example.com", "recovery-unknown@example.com")) {
                restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted()).andExpect(content().string(""));
            }
            var codes = ArgumentCaptor.forClass(String.class);
            verify(mail).sendPasswordResetMail(anyString(), anyString(), codes.capture());
            assertThat(recoveryCode(active + "@example.com", 1)).matches("[0-9]{6}");
            restAccountMockMvc
                .perform(recoveryFinish(inactive + "@example.com", codes.getValue(), "replacement-password"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("error.passwordRecovery.invalidCode"));
        } finally {
            userService.deleteUser(active);
            userService.deleteUser(inactive);
        }
    }

    @Test
    void recoveryCanResumeAfterMailFailureAndOnlyNewestCodeChangesThePassword() throws Exception {
        String login = "recovery-resend";
        String email = login + "@example.com";
        String mixedCase = login + "@EXAMPLE.COM";
        String oldPassword = "original-password";
        String newPassword = "replacement-password";
        try {
            User account = createRecoveryAccount(login, true);
            doThrow(new IllegalStateException("private-smtp-details"))
                .when(mail)
                .sendPasswordResetMail(eq(email), anyString(), anyString());
            expectAuthentication(mixedCase, oldPassword, 200);
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted()).andExpect(content().string(""));
            String original = recoveryCode(email, 1);
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted());
            recoveryCode(email, 1);
            new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                jdbc.update(
                    "UPDATE password_recovery SET send_history = ? WHERE user_id = ?",
                    Long.toString(Instant.now().minusSeconds(61).toEpochMilli()),
                    account.getId()
                )
            );
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted());
            String replacement = recoveryCode(email, 2);
            assertThat(replacement).isNotEqualTo(original);
            restAccountMockMvc
                .perform(recoveryFinish(email, original, newPassword))
                .andExpect(status().isBadRequest())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).doesNotContain(original, newPassword));
            expectAuthentication(mixedCase, oldPassword, 200);
            restAccountMockMvc.perform(recoveryFinish(email, replacement, newPassword)).andExpect(status().isNoContent());
            restAccountMockMvc.perform(recoveryFinish(email, replacement, oldPassword)).andExpect(status().isBadRequest());
            expectAuthentication(mixedCase, oldPassword, 401);
            expectAuthentication(mixedCase, newPassword, 200);
            expectAuthentication(login, newPassword, 200);
            assertThat(
                jdbc.queryForObject("SELECT code_verifier FROM password_recovery WHERE user_id = ?", String.class, account.getId())
            ).isNull();
        } finally {
            userService.deleteUser(login);
        }
    }

    @Test
    void expiredRecoveryCodeDoesNotChangeThePassword() throws Exception {
        String login = "recovery-expired";
        String email = login + "@example.com";
        String newPassword = "replacement-password";
        try {
            User account = createRecoveryAccount(login, true);
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted());
            String code = recoveryCode(email, 1);
            new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                assertThat(
                    jdbc.update(
                        "UPDATE password_recovery SET expires_at = TIMESTAMP '2000-01-01 00:00:00' WHERE user_id = ?",
                        account.getId()
                    )
                ).isEqualTo(1)
            );

            restAccountMockMvc
                .perform(recoveryFinish(email, code, newPassword))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("error.passwordRecovery.invalidCode"));
            expectAuthentication(login, "original-password", 200);
            expectAuthentication(login, newPassword, 401);
        } finally {
            userService.deleteUser(login);
        }
    }

    @Test
    void concurrentRecoveryCanChangeThePasswordOnlyOnce() throws Exception {
        String login = "recovery-concurrent";
        String email = login + "@example.com";
        try {
            createRecoveryAccount(login, true);
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted());
            String code = recoveryCode(email, 1);
            var start = new CountDownLatch(1);
            try (var pool = Executors.newFixedThreadPool(2)) {
                var one = pool.submit(() -> recoveryStatus(start, email, code, "first-password"));
                var two = pool.submit(() -> recoveryStatus(start, email, code, "second-password"));
                start.countDown();
                int firstStatus = one.get(10, TimeUnit.SECONDS);
                assertThat(List.of(firstStatus, two.get(10, TimeUnit.SECONDS))).containsExactlyInAnyOrder(204, 400);
                expectAuthentication(login, firstStatus == 204 ? "first-password" : "second-password", 200);
                expectAuthentication(login, firstStatus == 204 ? "second-password" : "first-password", 401);
            }
        } finally {
            userService.deleteUser(login);
        }
    }

    @Test
    void recoveryRejectsLegacyPayloadsAndDoesNotConsumeCodesOnInvalidInput() throws Exception {
        String login = "recovery-input";
        String email = login + "@example.com";
        try {
            createRecoveryAccount(login, true);
            restAccountMockMvc
                .perform(post("/api/account/reset-password/init").contentType(MediaType.TEXT_PLAIN).content(email))
                .andExpect(status().isUnsupportedMediaType());
            restAccountMockMvc
                .perform(jsonPost("/api/account/reset-password/finish", Map.of("key", "legacy-key", "newPassword", "owner-password")))
                .andExpect(status().isBadRequest());
            restAccountMockMvc.perform(recoveryRequest(email)).andExpect(status().isAccepted());
            String code = recoveryCode(email, 1);
            restAccountMockMvc
                .perform(
                    jsonPost("/api/account/reset-password/finish", Map.of("email", email, "code", 123456, "newPassword", "owner-password"))
                )
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("error.passwordRecovery.invalidRequest"));
            restAccountMockMvc.perform(recoveryFinish(email, code, "foo")).andExpect(status().isBadRequest());
            restAccountMockMvc.perform(recoveryFinish(email, code, "owner-password")).andExpect(status().isNoContent());
        } finally {
            userService.deleteUser(login);
        }
    }

    private User createRecoveryAccount(String login, boolean activated) {
        User user = new User();
        user.setLogin(login);
        user.setEmail(login + "@example.com");
        user.setLangKey("en");
        user.setActivated(activated);
        user.setPassword(passwordEncoder.encode("original-password"));
        return userRepository.saveAndFlush(user);
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder recoveryRequest(String email) throws Exception {
        return jsonPost("/api/account/reset-password/init", Map.of("email", email));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder recoveryFinish(
        String email,
        String code,
        String password
    ) throws Exception {
        return jsonPost("/api/account/reset-password/finish", Map.of("email", email, "code", code, "newPassword", password));
    }

    private int recoveryStatus(CountDownLatch start, String email, String code, String password) throws Exception {
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return restAccountMockMvc.perform(recoveryFinish(email, code, password)).andReturn().getResponse().getStatus();
    }

    private String recoveryCode(String email, int sends) {
        var codes = ArgumentCaptor.forClass(String.class);
        verify(mail, times(sends)).sendPasswordResetMail(eq(email), eq("en"), codes.capture());
        return codes.getValue();
    }

    private void expectAuthentication(String username, String password, int expectedStatus) throws Exception {
        restAccountMockMvc
            .perform(jsonPost("/api/authenticate", Map.of("username", username, "password", password)))
            .andExpect(status().is(expectedStatus));
    }
}
