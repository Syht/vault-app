package com.syht.vaultapp.service.mapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.syht.vaultapp.domain.Authority;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.security.AuthoritiesConstants;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import com.syht.vaultapp.service.dto.UserDTO;
import com.syht.vaultapp.web.rest.vm.ManagedUserVM;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.lang3.RandomStringUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;

/**
 * Unit tests for {@link UserMapper}.
 */
class UserMapperTest {

    private static final String DEFAULT_LOGIN = "johndoe";
    private static final Long DEFAULT_ID = 1L;

    private final UserMapper userMapper = Mappers.getMapper(UserMapper.class);
    private User user;
    private AdminUserDTO userDto;

    @BeforeEach
    public void init() {
        user = new User();
        user.setId(DEFAULT_ID);
        user.setLogin(DEFAULT_LOGIN);
        user.setPassword(RandomStringUtils.randomAlphanumeric(60));
        user.setActivated(true);
        user.setEmail("johndoe@localhost");
        user.setFirstName("john");
        user.setLastName("doe");
        user.setImageUrl("image_url");
        user.setCreatedBy(DEFAULT_LOGIN);
        user.setCreatedDate(Instant.now());
        user.setLastModifiedBy(DEFAULT_LOGIN);
        user.setLastModifiedDate(Instant.now());
        user.setLangKey("en");

        Set<Authority> authorities = new HashSet<>();
        Authority authority = new Authority();
        authority.setName(AuthoritiesConstants.USER);
        authorities.add(authority);
        user.setAuthorities(authorities);

        userDto = new AdminUserDTO(user);
    }

    @Test
    void testUserToUserDTO() {
        AdminUserDTO convertedUserDto = userMapper.userToAdminUserDTO(user);

        assertThat(convertedUserDto.getId()).isEqualTo(user.getId());
        assertThat(convertedUserDto.getLogin()).isEqualTo(user.getLogin());
        assertThat(convertedUserDto.getFirstName()).isEqualTo(user.getFirstName());
        assertThat(convertedUserDto.getLastName()).isEqualTo(user.getLastName());
        assertThat(convertedUserDto.getEmail()).isEqualTo(user.getEmail());
        assertThat(convertedUserDto.isActivated()).isEqualTo(user.isActivated());
        assertThat(convertedUserDto.getImageUrl()).isEqualTo(user.getImageUrl());
        assertThat(convertedUserDto.getCreatedBy()).isEqualTo(user.getCreatedBy());
        assertThat(convertedUserDto.getCreatedDate()).isEqualTo(user.getCreatedDate());
        assertThat(convertedUserDto.getLastModifiedBy()).isEqualTo(user.getLastModifiedBy());
        assertThat(convertedUserDto.getLastModifiedDate()).isEqualTo(user.getLastModifiedDate());
        assertThat(convertedUserDto.getLangKey()).isEqualTo(user.getLangKey());
        assertThat(convertedUserDto.getAuthorities()).containsExactly(AuthoritiesConstants.USER);
    }

    @Test
    void testUserDTOtoUser() {
        User convertedUser = userMapper.userDTOToUser(userDto);

        assertThat(convertedUser.getId()).isEqualTo(userDto.getId());
        assertThat(convertedUser.getLogin()).isEqualTo(userDto.getLogin());
        assertThat(convertedUser.getFirstName()).isEqualTo(userDto.getFirstName());
        assertThat(convertedUser.getLastName()).isEqualTo(userDto.getLastName());
        assertThat(convertedUser.getEmail()).isEqualTo(userDto.getEmail());
        assertThat(convertedUser.isActivated()).isEqualTo(userDto.isActivated());
        assertThat(convertedUser.getImageUrl()).isEqualTo(userDto.getImageUrl());
        assertThat(convertedUser.getLangKey()).isEqualTo(userDto.getLangKey());
        assertThat(convertedUser.getCreatedBy()).isEqualTo(userDto.getCreatedBy());
        assertThat(convertedUser.getCreatedDate()).isEqualTo(userDto.getCreatedDate());
        assertThat(convertedUser.getLastModifiedBy()).isEqualTo(userDto.getLastModifiedBy());
        assertThat(convertedUser.getLastModifiedDate()).isEqualTo(userDto.getLastModifiedDate());
        assertThat(convertedUser.getAuthorities()).extracting("name").containsExactly(AuthoritiesConstants.USER);
    }

    @Test
    void usersToUserDTOsShouldMapOnlyNonNullUsers() {
        List<User> users = new ArrayList<>();
        users.add(user);
        users.add(null);

        List<UserDTO> userDTOS = userMapper.usersToUserDTOs(users);

        assertThat(userDTOS).isNotEmpty().size().isEqualTo(1);
    }

    @Test
    void userDTOsToUsersShouldMapOnlyNonNullUsers() {
        List<AdminUserDTO> usersDto = new ArrayList<>();
        usersDto.add(userDto);
        usersDto.add(null);

        List<User> users = userMapper.userDTOsToUsers(usersDto);

        assertThat(users).isNotEmpty().size().isEqualTo(1);
    }

    @Test
    void userDTOsToUsersWithAuthoritiesStringShouldMapToUsersWithAuthoritiesDomain() {
        Set<String> authoritiesAsString = new HashSet<>();
        authoritiesAsString.add("ADMIN");
        userDto.setAuthorities(authoritiesAsString);

        List<AdminUserDTO> usersDto = new ArrayList<>();
        usersDto.add(userDto);

        List<User> users = userMapper.userDTOsToUsers(usersDto);

        assertThat(users).isNotEmpty().size().isEqualTo(1);
        assertThat(users.get(0).getAuthorities()).isNotNull();
        assertThat(users.get(0).getAuthorities()).isNotEmpty();
        assertThat(users.get(0).getAuthorities().iterator().next().getName()).isEqualTo("ADMIN");
    }

    @Test
    void userDTOsToUsersMapWithNullAuthoritiesStringShouldReturnUserWithEmptyAuthorities() {
        userDto.setAuthorities(null);

        List<AdminUserDTO> usersDto = new ArrayList<>();
        usersDto.add(userDto);

        List<User> users = userMapper.userDTOsToUsers(usersDto);

        assertThat(users).isNotEmpty().size().isEqualTo(1);
        assertThat(users.get(0).getAuthorities()).isNotNull();
        assertThat(users.get(0).getAuthorities()).isEmpty();
    }

    @Test
    void userDTOToUserMapWithAuthoritiesStringShouldReturnUserWithAuthorities() {
        User convertedUser = userMapper.userDTOToUser(userDto);

        assertThat(convertedUser).isNotNull();
        assertThat(convertedUser.getAuthorities()).isNotNull();
        assertThat(convertedUser.getAuthorities()).isNotEmpty();
        assertThat(convertedUser.getAuthorities().iterator().next().getName()).isEqualTo(AuthoritiesConstants.USER);
    }

    @Test
    void userDTOToUserMapWithNullAuthoritiesStringShouldReturnUserWithEmptyAuthorities() {
        userDto.setAuthorities(null);

        User persistUser = userMapper.userDTOToUser(userDto);

        assertThat(persistUser).isNotNull();
        assertThat(persistUser.getAuthorities()).isNotNull();
        assertThat(persistUser.getAuthorities()).isEmpty();
    }

    @Test
    void userDTOToUserMapWithNullUserShouldReturnNull() {
        assertThat(userMapper.userDTOToUser(null)).isNull();
    }

    @Test
    void testUserFromId() {
        assertThat(userMapper.userFromId(DEFAULT_ID).getId()).isEqualTo(DEFAULT_ID);
        assertThat(userMapper.userFromId(null)).isNull();
    }

    @Test
    void publicMappingCopiesOnlyIdAndLoginAndRejectsNullInput() {
        user.setId(DEFAULT_ID);
        UserDTO converted = userMapper.userToUserDTO(user);

        assertThat(converted.getId()).isEqualTo(DEFAULT_ID);
        assertThat(converted.getLogin()).isEqualTo(DEFAULT_LOGIN);
        assertThatThrownBy(() -> userMapper.userToUserDTO(null)).isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> userMapper.userToAdminUserDTO(null)).isInstanceOf(NullPointerException.class);
    }

    @Test
    void listMappingsKeepOrderSkipNullElementsAndReturnUnmodifiableResults() {
        User another = new User();
        another.setLogin("another");
        var source = new ArrayList<User>();
        source.add(user);
        source.add(null);
        source.add(another);
        var adminSource = new ArrayList<AdminUserDTO>();
        adminSource.add(userDto);
        adminSource.add(null);
        adminSource.add(new AdminUserDTO(another));

        var users = userMapper.usersToUserDTOs(source);
        var admins = userMapper.usersToAdminUserDTOs(source);
        var entities = userMapper.userDTOsToUsers(adminSource);
        assertThat(users).extracting(UserDTO::getLogin).containsExactly(DEFAULT_LOGIN, "another");
        assertThat(admins).extracting(AdminUserDTO::getLogin).containsExactly(DEFAULT_LOGIN, "another");
        assertThat(entities).extracting(User::getLogin).containsExactly(DEFAULT_LOGIN, "another");
        assertThatThrownBy(() -> users.add(new UserDTO())).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> admins.add(new AdminUserDTO())).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> entities.add(new User())).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> userMapper.usersToUserDTOs(null)).isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> userMapper.usersToAdminUserDTOs(null)).isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> userMapper.userDTOsToUsers(null)).isInstanceOf(NullPointerException.class);
        assertThat(userMapper.usersToUserDTOs(List.of())).isEmpty();
        assertThat(userMapper.usersToAdminUserDTOs(List.of())).isEmpty();
        assertThat(userMapper.userDTOsToUsers(List.of())).isEmpty();
    }

    @Test
    void idAndLoginProjectionsKeepTheirDistinctFieldsAndNullInputContracts() {
        user.setId(DEFAULT_ID);

        UserDTO byId = userMapper.toDtoId(user);
        assertThat(byId.getId()).isEqualTo(DEFAULT_ID);
        assertThat(byId.getLogin()).isNull();
        assertThat(userMapper.toDtoId(null)).isNull();

        UserDTO byLogin = userMapper.toDtoLogin(user);
        assertThat(byLogin.getId()).isEqualTo(DEFAULT_ID);
        assertThat(byLogin.getLogin()).isEqualTo(DEFAULT_LOGIN);
        assertThat(userMapper.toDtoLogin(null)).isNull();
    }

    @Test
    void projectionSetsKeepNullElementsAndOnlyNullSourceYieldsAnUnmodifiableSet() {
        user.setId(DEFAULT_ID);
        var source = new HashSet<User>();
        source.add(user);
        source.add(null);
        var byId = userMapper.toDtoIdSet(source);
        var byLogin = userMapper.toDtoLoginSet(source);

        assertThat(byId).containsExactlyInAnyOrder(userMapper.toDtoId(user), null);
        assertThat(byLogin).containsExactlyInAnyOrder(userMapper.toDtoLogin(user), null);
        assertThat(byId.remove(null)).isTrue();
        assertThat(byLogin.remove(null)).isTrue();
        assertThat(source).containsNull();

        assertThat(userMapper.toDtoIdSet(null)).isEmpty();
        assertThat(userMapper.toDtoLoginSet(null)).isEmpty();
        assertThatThrownBy(() -> userMapper.toDtoIdSet(null).add(new UserDTO())).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> userMapper.toDtoLoginSet(null).add(new UserDTO())).isInstanceOf(UnsupportedOperationException.class);
        assertThat(userMapper.toDtoIdSet(Set.of()).add(new UserDTO())).isTrue();
        assertThat(userMapper.toDtoLoginSet(Set.of()).add(new UserDTO())).isTrue();
    }

    @Test
    void projectionSetsDeduplicateAccordingToTheirSelectedFields() {
        var another = new User();
        another.setId(DEFAULT_ID);
        another.setLogin("another");
        Set<User> source = Collections.newSetFromMap(new IdentityHashMap<>());
        source.add(user);
        source.add(another);

        assertThat(userMapper.toDtoIdSet(source)).containsExactly(userMapper.toDtoId(user));
        assertThat(userMapper.toDtoLoginSet(source)).containsExactlyInAnyOrder(userMapper.toDtoLogin(user), userMapper.toDtoLogin(another));
    }

    @Test
    void authoritiesHaveIndependentMutableSetsAndPreserveNullNames() {
        user.getAuthorities().add(new Authority());
        var outgoing = userMapper.userToAdminUserDTO(user);
        assertThat(outgoing.getAuthorities()).containsExactlyInAnyOrder(AuthoritiesConstants.USER, null);
        assertThat(outgoing.getAuthorities().remove(AuthoritiesConstants.USER)).isTrue();
        assertThat(user.getAuthorities()).extracting(Authority::getName).contains(AuthoritiesConstants.USER);

        var incoming = userMapper.userDTOToUser(outgoing);
        assertThat(incoming.getAuthorities()).hasSize(1).allSatisfy(authority -> assertThat(authority.getName()).isNull());
        assertThat(incoming.getAuthorities().removeIf(authority -> authority.getName() == null)).isTrue();
        assertThat(outgoing.getAuthorities()).containsNull();

        user.getAuthorities().add(null);
        assertThatThrownBy(() -> userMapper.userToAdminUserDTO(user)).isInstanceOf(NullPointerException.class);
        user.setAuthorities(new HashSet<>());
        assertThat(userMapper.userToAdminUserDTO(user).getAuthorities().add(AuthoritiesConstants.USER)).isTrue();
        outgoing.setAuthorities(null);
        assertThat(userMapper.userDTOToUser(outgoing).getAuthorities().add(new Authority())).isTrue();
        user.setAuthorities(null);
        assertThatThrownBy(() -> userMapper.userToAdminUserDTO(user)).isInstanceOf(NullPointerException.class);
    }

    @Test
    void mappedDtosSerializeOnlyTheirContractFields() {
        user.setActivationKey("fixture-activation-key");
        user.setResetKey("fixture-reset-key");
        user.setResetDate(Instant.now());
        var json = JsonMapper.builder().findAndAddModules().build();
        var properties = new TypeReference<Map<String, Object>>() {};

        assertThat(json.convertValue(userMapper.userToUserDTO(user), properties)).containsOnlyKeys("id", "login");
        assertThat(json.convertValue(userMapper.userToAdminUserDTO(user), properties)).containsOnlyKeys(
            "id",
            "login",
            "firstName",
            "lastName",
            "email",
            "activated",
            "imageUrl",
            "langKey",
            "createdBy",
            "createdDate",
            "lastModifiedBy",
            "lastModifiedDate",
            "authorities"
        );
    }

    @Test
    void adminMappingNormalizesLoginAndKeepsCredentialAndAuditDefaults() {
        var registration = new ManagedUserVM();
        registration.setLogin("UPPERCASE");
        registration.setPassword("fixture-password");
        User mapped = userMapper.userDTOToUser(registration);

        assertThat(mapped.getLogin()).isEqualTo("uppercase");
        assertThat(mapped.getPassword()).isNull();
        assertThat(mapped.getActivationKey()).isNull();
        assertThat(mapped.getResetKey()).isNull();
        assertThat(mapped.getResetDate()).isNull();
        assertThat(mapped.isActivated()).isFalse();
        assertThat(mapped.getCreatedDate()).isNull();
        assertThat(mapped.getLastModifiedDate()).isNull();

        User reference = userMapper.userFromId(DEFAULT_ID);
        assertThat(reference.getId()).isEqualTo(DEFAULT_ID);
        assertThat(reference.getLogin()).isNull();
        assertThat(reference.getCreatedDate()).isNotNull();
        assertThat(reference.getLastModifiedDate()).isNotNull();
    }
}
