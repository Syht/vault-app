package com.syht.vaultapp.service;

import static com.syht.vaultapp.security.EmailCodeMac.Purpose.PASSWORD_RECOVERY;

import com.syht.vaultapp.domain.PasswordRecovery;
import com.syht.vaultapp.domain.User;
import com.syht.vaultapp.repository.PasswordRecoveryRepository;
import com.syht.vaultapp.repository.UserRepository;
import com.syht.vaultapp.security.EmailCodeMac;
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
public class PasswordRecoveryService {

    private final UserRepository userRepository;
    private final PasswordRecoveryRepository recoveries;
    private final UserService users;
    private final PasswordEncoder passwordEncoder;
    private final EmailCodeMac codeMac;
    private final MailService mail;

    public void request(String email) {
        if (email == null || !mail.isMailConfigured()) {
            return;
        }
        User user = userRepository.lockByEmail(email).filter(User::isActivated).orElse(null);
        if (user == null) {
            return;
        }
        PasswordRecovery recovery = recoveries.findById(user.getId()).orElseGet(() -> new PasswordRecovery(user.getId()));
        Instant now = EmailCodeSupport.now();
        if (!recovery.canSend(now)) {
            return;
        }

        String code = EmailCodeSupport.issue(recovery, user, codeMac, PASSWORD_RECOVERY, now);
        recoveries.save(recovery);
        String recipient = user.getEmail();
        String language = user.getLangKey();
        EmailCodeSupport.afterCommit(() -> {
            try {
                mail.sendPasswordResetMail(recipient, language, code);
            } catch (RuntimeException ex) {
                log.warn("Password recovery email could not be queued ({})", ex.getClass().getSimpleName());
            }
        });
    }

    public boolean finish(String email, String code, String newPassword) {
        User user = userRepository.lockByEmail(email).filter(User::isActivated).orElse(null);
        if (user == null) {
            return false;
        }
        PasswordRecovery recovery = recoveries.findById(user.getId()).orElse(null);
        Instant now = EmailCodeSupport.now();
        if (recovery == null || !recovery.canVerify(now)) {
            return false;
        }
        if (!EmailCodeSupport.matches(recovery, user, codeMac, PASSWORD_RECOVERY, code)) {
            recovery.recordFailure(now);
            return false;
        }

        user.setPassword(passwordEncoder.encode(newPassword));
        recovery.consume();
        EmailCodeSupport.afterCommit(() -> users.clearUserCaches(user));
        return true;
    }
}
