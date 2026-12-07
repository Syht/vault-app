package com.syht.vaultapp.service;

import static com.syht.vaultapp.security.EmailCodeMac.Purpose.ACTIVATION;

import com.syht.vaultapp.domain.RegistrationActivation;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.RegistrationActivationRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.EmailCodeMac;
import com.syht.vaultapp.service.dto.AdminUserDTO;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@RequiredArgsConstructor
@Slf4j
public class RegistrationActivationService {

    private final UserService users;
    private final UserRepository userRepository;
    private final RegistrationActivationRepository activations;
    private final PasswordEncoder passwordEncoder;
    private final EmailCodeMac codeMac;
    private final MailService mail;

    public void register(AdminUserDTO details) {
        User user = users.registerUser(details);
        RegistrationActivation activation = new RegistrationActivation(user.getId());
        send(user, activation, EmailCodeSupport.now());
        activations.save(activation);
    }

    public void resend(String email) {
        User user = userRepository.lockByEmail(email).filter(candidate -> !candidate.isActivated()).orElse(null);
        if (user == null) {
            return;
        }
        RegistrationActivation activation = activations.findById(user.getId()).orElse(null);
        Instant now = EmailCodeSupport.now();
        if (activation != null && activation.canSend(now)) {
            send(user, activation, now);
        }
    }

    public boolean activate(String email, String code, String password) {
        User user = userRepository.lockByEmail(email).filter(candidate -> !candidate.isActivated()).orElse(null);
        if (user == null) {
            return false;
        }
        RegistrationActivation activation = activations.findById(user.getId()).orElse(null);
        Instant now = EmailCodeSupport.now();
        if (activation == null || !activation.canVerify(now)) {
            return false;
        }
        if (!EmailCodeSupport.matches(activation, user, codeMac, ACTIVATION, code)) {
            activation.recordFailure(now);
            return false;
        }
        user.setPassword(passwordEncoder.encode(password));
        user.setActivated(true);
        activations.delete(activation);
        EmailCodeSupport.afterCommit(() -> users.clearUserCaches(user));
        return true;
    }

    private void send(User user, RegistrationActivation activation, Instant now) {
        String code = EmailCodeSupport.issue(activation, user, codeMac, ACTIVATION, now);
        String recipient = user.getEmail();
        String language = user.getLangKey();

        EmailCodeSupport.afterCommit(() -> {
            try {
                mail.sendActivationEmail(recipient, language, code);
            } catch (RuntimeException ex) {
                log.warn("Activation email could not be queued ({})", ex.getClass().getSimpleName());
            }
        });
    }
}
