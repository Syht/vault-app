package com.syht.vaultapp.launcher;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.AclEntry;
import java.nio.file.attribute.AclEntryFlag;
import java.nio.file.attribute.AclEntryPermission;
import java.nio.file.attribute.AclEntryType;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Properties;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class InstallationConfigTest {

    private static final String CONFIG_NAME = "installation.properties";
    private static final String LOCK_NAME = "installation.lock";

    @TempDir
    Path root;

    private Path installation;
    private Path composeFile;

    @BeforeEach
    void preparePaths() throws IOException {
        installation = root.resolve("installation");
        composeFile = Files.writeString(root.resolve("vault-local.yml"), "services: {}\n");
    }

    @Test
    void createsAndReloadsInstallation() throws IOException {
        InstallationConfig created = InstallationConfig.init(installation, composeFile);
        InstallationConfig loaded = InstallationConfig.load(installation);

        assertEquals(4, created.installationId().version(), "The installation ID must be a random UUID");
        assertEquals("vault-" + created.installationId(), created.composeProjectName());
        assertEquals(installation, loaded.installationDirectory());
        assertEquals(composeFile, loaded.composeFile());
        assertEquals(created.installationId(), loaded.installationId());
        assertEquals(created.composeProjectName(), loaded.composeProjectName());
        assertEquals("vault", loaded.postgresDatabase());
        assertEquals("vault", loaded.postgresUser());
        assertEncodedSecret(loaded.postgresPassword(), Base64.getUrlDecoder(), Base64.getUrlEncoder().withoutPadding(), 32);
        assertEncodedSecret(loaded.jwtSecret(), Base64.getDecoder(), Base64.getEncoder(), 64);
        assertTrue(created.postgresPassword().equals(loaded.postgresPassword()), "The database password must survive reload");
        assertTrue(created.jwtSecret().equals(loaded.jwtSecret()), "The JWT secret must survive reload");

        InstallationConfig other = InstallationConfig.init(root.resolve("other-installation"), composeFile);
        assertFalse(created.installationId().equals(other.installationId()), "Each installation must have its own ID");
        assertFalse(created.postgresPassword().equals(other.postgresPassword()), "Each installation must have its own database password");
        assertFalse(created.jwtSecret().equals(other.jwtSecret()), "Each installation must have its own JWT secret");
    }

    @Test
    void loadDoesNotCreateAMissingInstallation() {
        expectIOException(() -> InstallationConfig.load(installation));
        assertFalse(Files.exists(installation));
    }

    @Test
    void incompleteDirectoryIsNotInitializedOrRepaired() throws IOException {
        Files.createDirectory(installation);
        Path marker = Files.writeString(installation.resolve("unrelated"), "keep me");

        expectIOException(() -> InstallationConfig.load(installation));
        expectIOException(() -> InstallationConfig.init(installation, composeFile));

        assertEquals("keep me", Files.readString(marker));
        assertFalse(Files.exists(installation.resolve(CONFIG_NAME)));
        assertFalse(Files.exists(installation.resolve(LOCK_NAME)));
    }

    @ParameterizedTest
    @EnumSource(BrokenConfiguration.class)
    void rejectsInvalidConfigurationWithoutReplacingIt(BrokenConfiguration damage) throws IOException {
        InstallationConfig original = InstallationConfig.init(installation, composeFile);
        Path configuration = installation.resolve(CONFIG_NAME);
        damage.apply(configuration, root);
        byte[] before = Files.readAllBytes(configuration);

        IOException loadFailure = expectIOException(() -> InstallationConfig.load(installation));
        IOException initFailure = expectIOException(() -> InstallationConfig.init(installation, composeFile));

        assertTrue(Arrays.equals(before, Files.readAllBytes(configuration)), "The damaged configuration must remain untouched");
        assertFalse(Files.exists(installation.resolve(LOCK_NAME)));
        assertNoSecrets(loadFailure, original);
        assertNoSecrets(initFailure, original);
        if (damage == BrokenConfiguration.INVALID_JWT || damage == BrokenConfiguration.INVALID_PASSWORD) {
            assertFalse(diagnostic(loadFailure).contains("test-sentinel"), "Invalid secret values must also be redacted");
        }
    }

    @Test
    void initDoesNotReplaceAnExistingInstallation() throws IOException {
        InstallationConfig original = InstallationConfig.init(installation, composeFile);
        Path alternate = Files.writeString(root.resolve("alternate.yml"), "services: {}\n");
        Path configuration = installation.resolve(CONFIG_NAME);
        byte[] before = Files.readAllBytes(configuration);

        IOException failure = expectIOException(() -> InstallationConfig.init(installation, alternate));

        assertTrue(Arrays.equals(before, Files.readAllBytes(configuration)), "The original configuration must remain untouched");
        assertEquals(composeFile, InstallationConfig.load(installation).composeFile());
        assertNoSecrets(failure, original);
    }

    @Test
    void initRejectsInvalidComposePathWithoutCreatingState() {
        expectIOException(() -> InstallationConfig.init(installation, root.resolve("missing.yml")));
        expectIOException(() -> InstallationConfig.init(installation, root));
        assertFalse(Files.exists(installation));
    }

    @Test
    @Timeout(20)
    void concurrentInitializationHasExactlyOneWinner() throws Exception {
        int contenders = 4;
        CountDownLatch ready = new CountDownLatch(contenders);
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(contenders)) {
            List<Future<InstallationConfig>> attempts = new ArrayList<>();
            for (int attempt = 0; attempt < contenders; attempt++) {
                attempts.add(
                    executor.submit(() -> {
                        ready.countDown();
                        start.await();
                        try {
                            return InstallationConfig.init(installation, composeFile);
                        } catch (IOException expected) {
                            return null;
                        }
                    })
                );
            }
            boolean allReady = ready.await(5, TimeUnit.SECONDS);
            start.countDown();
            assertTrue(allReady, "Initialization contenders must start together");

            List<InstallationConfig> winners = new ArrayList<>();
            for (Future<InstallationConfig> attempt : attempts) {
                InstallationConfig result = attempt.get(5, TimeUnit.SECONDS);
                if (result != null) {
                    winners.add(result);
                }
            }

            assertEquals(1, winners.size());
            var loaded = InstallationConfig.load(installation);
            assertEquals(winners.getFirst().installationId(), loaded.installationId());
            assertTrue(
                winners.getFirst().postgresPassword().equals(loaded.postgresPassword()),
                "The winning database password must be kept"
            );
            assertTrue(winners.getFirst().jwtSecret().equals(loaded.jwtSecret()), "The winning JWT secret must be kept");
            assertOnlyStateFiles(CONFIG_NAME);
        }
    }

    @Test
    @Timeout(15)
    void lockContentionFailsImmediatelyAndReleaseKeepsLockFile() throws Exception {
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);
        InstallationConfig secondHandle = InstallationConfig.load(installation);
        Path lockFile = installation.resolve(LOCK_NAME);
        Object originalFileKey;

        try (var executor = Executors.newSingleThreadExecutor(); InstallationLock held = configuration.acquireLock()) {
            assertTrue(Files.isRegularFile(lockFile));
            originalFileKey = Files.readAttributes(lockFile, BasicFileAttributes.class).fileKey();
            Future<IOException> competingAttempt = executor.submit(() ->
                expectIOException(() -> {
                    try (InstallationLock ignored = secondHandle.acquireLock()) {}
                })
            );
            try {
                assertNoSecrets(competingAttempt.get(3, TimeUnit.SECONDS), configuration);
            } finally {
                competingAttempt.cancel(true);
            }
        }

        assertTrue(Files.isRegularFile(lockFile), "The lock file must still exist after release");
        try (InstallationLock ignored = secondHandle.acquireLock()) {
            assertTrue(Files.isRegularFile(lockFile));
            assertEquals(originalFileKey, Files.readAttributes(lockFile, BasicFileAttributes.class).fileKey());
        }
        assertOnlyStateFiles(CONFIG_NAME, LOCK_NAME);
    }

    @Test
    @Timeout(30)
    void rejectedSameJvmLockAttemptDoesNotReleaseProcessLock() throws Exception {
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);
        InstallationConfig secondHandle = InstallationConfig.load(installation);

        try (InstallationLock ignored = configuration.acquireLock()) {
            assertNoSecrets(expectIOException(secondHandle::acquireLock), configuration);
            assertEquals(LockProbe.BUSY, runLockProbe(), "Another JVM must be excluded until the holder closes its lock");
        }

        assertEquals(LockProbe.ACQUIRED, runLockProbe(), "Another JVM must be able to acquire the released lock");
        assertOnlyStateFiles(CONFIG_NAME, LOCK_NAME);
    }

    @Test
    @Timeout(30)
    void rejectedHardLinkLockAttemptDoesNotReleaseProcessLock() throws Exception {
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);
        Path aliasDirectory = root.resolve("alias-installation");
        InstallationConfig alias = InstallationConfig.init(aliasDirectory, composeFile);
        try (InstallationLock ignored = configuration.acquireLock()) {
            Files.createLink(aliasDirectory.resolve(LOCK_NAME), installation.resolve(LOCK_NAME));
            assertNoSecrets(expectIOException(alias::acquireLock), configuration);
            assertEquals(LockProbe.BUSY, runLockProbe(), "The file must remain locked through its original path");
        }
        assertEquals(LockProbe.ACQUIRED, runLockProbe(), "Another JVM must be able to acquire the released lock");
    }

    @Test
    void posixStateUsesOwnerOnlyModes() throws IOException {
        assumeTrue(Files.getFileStore(root).supportsFileAttributeView("posix"), "POSIX file permissions required");
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);

        assertEquals(PosixFilePermissions.fromString("rwx------"), Files.getPosixFilePermissions(installation));
        assertEquals(PosixFilePermissions.fromString("rw-------"), Files.getPosixFilePermissions(installation.resolve(CONFIG_NAME)));
        try (InstallationLock ignored = configuration.acquireLock()) {
            assertEquals(PosixFilePermissions.fromString("rw-------"), Files.getPosixFilePermissions(installation.resolve(LOCK_NAME)));
        }
        assertOnlyStateFiles(CONFIG_NAME, LOCK_NAME);
    }

    @Test
    void windowsStateAclGrantsDataAccessOnlyToItsOwner() throws IOException {
        assumeTrue(Files.getFileStore(root).supportsFileAttributeView("acl"), "Windows ACL support required");
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);

        assertOwnerOnlyAcl(installation);
        assertOwnerOnlyAcl(installation.resolve(CONFIG_NAME));
        try (InstallationLock ignored = configuration.acquireLock()) {
            assertOwnerOnlyAcl(installation.resolve(LOCK_NAME));
        }
        assertOnlyStateFiles(CONFIG_NAME, LOCK_NAME);
    }

    @Test
    void temporaryConfigurationHasPrivatePermissionsAtCreation() throws IOException {
        InstallationConfig.init(installation, composeFile);
        var storage = InstallationConfig.PrivateStorage.forPath(installation);
        Path temporaryFile = Files.createTempFile(installation, ".permissions-probe-", ".tmp", storage.initialAttributes(false));

        assertEquals(0, Files.size(temporaryFile), "The temporary file is checked before any data is written");
        if (Files.getFileStore(temporaryFile).supportsFileAttributeView("posix")) {
            assertEquals(PosixFilePermissions.fromString("rw-------"), Files.getPosixFilePermissions(temporaryFile));
        } else {
            assertOwnerOnlyAcl(temporaryFile);
        }
        storage.verify(temporaryFile, false);
    }

    @Test
    void windowsInitializationNeverPublishesSecretsThroughInheritedThirdPartyGrants() throws IOException {
        assumeTrue(Files.getFileStore(root).supportsFileAttributeView("acl"), "Windows ACL support required");

        Path parent = Files.createDirectory(root.resolve("inheritable-acl"));
        var parentAcl = Files.getFileAttributeView(parent, AclFileAttributeView.class);
        var owner = parentAcl.getOwner();
        var other = Files.getFileAttributeView(root.getRoot(), AclFileAttributeView.class)
            .getAcl()
            .stream()
            .map(AclEntry::principal)
            .filter(principal -> !owner.equals(principal))
            .findFirst()
            .orElseThrow(() -> new AssertionError("A distinct principal is needed to exercise inherited ACL grants"));
        var acl = new ArrayList<>(parentAcl.getAcl());
        acl.add(
            AclEntry.newBuilder()
                .setType(AclEntryType.ALLOW)
                .setPrincipal(other)
                .setPermissions(AclEntryPermission.READ_DATA)
                .setFlags(AclEntryFlag.DIRECTORY_INHERIT, AclEntryFlag.FILE_INHERIT)
                .build()
        );
        parentAcl.setAcl(acl);

        Path inherited = Files.createDirectory(parent.resolve("inheritance-probe"));
        assertTrue(
            Files.getFileAttributeView(inherited, AclFileAttributeView.class)
                .getAcl()
                .stream()
                .anyMatch(
                    entry -> entry.type() == AclEntryType.ALLOW && other.equals(entry.principal()) && !owner.equals(entry.principal())
                ),
            "The positive control must actually inherit the third-party grant"
        );

        Path candidate = parent.resolve("installation");
        try {
            InstallationConfig.init(candidate, composeFile);
        } catch (IOException expected) {
            assertFalse(Files.exists(candidate.resolve(CONFIG_NAME)), "Unsafe inheritance must prevent creation of the secret file");
            if (Files.isDirectory(candidate)) {
                try (var files = Files.list(candidate)) {
                    assertEquals(0, files.count(), "Unsafe inheritance must leave no temporary secret file");
                }
            }
            return;
        }

        assertOwnerOnlyAcl(candidate);
        assertOwnerOnlyAcl(candidate.resolve(CONFIG_NAME));
    }

    @Test
    void diagnosticRepresentationsHideSecrets() throws IOException {
        InstallationConfig configuration = InstallationConfig.init(installation, composeFile);
        assertNoSecrets(configuration.toString(), configuration);
        try (InstallationLock lock = configuration.acquireLock()) {
            assertNoSecrets(lock.toString(), configuration);
            assertNoSecrets(expectIOException(configuration::acquireLock), configuration);
        }
    }

    private int runLockProbe() throws Exception {
        String java = Path.of(System.getProperty("java.home"), "bin", "java").toString();
        String classpath = String.join(
            File.pathSeparator,
            Path.of(LockProbe.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString(),
            Path.of(InstallationConfig.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString()
        );
        Process probe = new ProcessBuilder(java, "-cp", classpath, LockProbe.class.getName(), installation.toString())
            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
            .redirectError(ProcessBuilder.Redirect.DISCARD)
            .start();
        try {
            assertTrue(probe.waitFor(10, TimeUnit.SECONDS), "The lock probe must terminate without waiting for the lock");
            return probe.exitValue();
        } finally {
            if (probe.isAlive()) {
                probe.destroyForcibly();
            }
        }
    }

    public static class LockProbe {

        static final int ACQUIRED = 0;
        static final int BUSY = 3;

        public static void main(String[] args) throws IOException {
            InstallationConfig configuration = InstallationConfig.load(Path.of(args[0]));
            InstallationLock lock;
            try {
                lock = configuration.acquireLock();
            } catch (IOException blocked) {
                System.exit(BUSY);
                return;
            }
            lock.close();
        }
    }

    private void assertOnlyStateFiles(String... expected) throws IOException {
        try (var entries = Files.list(installation)) {
            assertEquals(Arrays.stream(expected).sorted().toList(), entries.map(path -> path.getFileName().toString()).sorted().toList());
        }
    }

    private static void assertOwnerOnlyAcl(Path path) throws IOException {
        var acl = Files.getFileAttributeView(path, AclFileAttributeView.class);
        assertNotNull(acl);
        var owner = acl.getOwner();
        var grants = acl.getAcl().stream().filter(entry -> entry.type() == AclEntryType.ALLOW).toList();
        assertFalse(grants.isEmpty(), "The owner must receive an explicit ACL grant");
        assertTrue(grants.stream().allMatch(entry -> owner.equals(entry.principal())), "Only the owner may receive ACL grants");
    }

    private static void assertEncodedSecret(String secret, Base64.Decoder decoder, Base64.Encoder encoder, int size) {
        byte[] decoded;
        try {
            decoded = decoder.decode(secret);
        } catch (IllegalArgumentException ex) {
            throw new AssertionError("The secret must be encoded using the expected Base64 alphabet");
        }
        assertEquals(size, decoded.length);
        assertTrue(secret.equals(encoder.encodeToString(decoded)), "The secret must use the canonical Base64 representation");
    }

    private static IOException expectIOException(Executable action) {
        try {
            action.execute();
        } catch (IOException expected) {
            return expected;
        } catch (Throwable unexpected) {
            throw new AssertionError("Expected IOException but got " + unexpected.getClass().getName());
        }
        throw new AssertionError("Expected IOException but the operation succeeded");
    }

    private static String diagnostic(Throwable failure) {
        StringWriter text = new StringWriter();
        failure.printStackTrace(new PrintWriter(text));
        return text.toString();
    }

    private static void assertNoSecrets(Throwable failure, InstallationConfig config) {
        assertNoSecrets(diagnostic(failure), config);
    }

    private static void assertNoSecrets(String diagnostic, InstallationConfig config) {
        assertFalse(diagnostic.contains(config.postgresPassword()), "Database password leaked in diagnostics");
        assertFalse(diagnostic.contains(config.jwtSecret()), "JWT secret leaked in diagnostics");
    }

    private enum BrokenConfiguration {
        MISSING_PROPERTY,
        MALFORMED,
        UNSUPPORTED_FORMAT,
        INVALID_UUID,
        INVALID_JWT,
        SHORT_JWT,
        INVALID_PASSWORD,
        NON_CANONICAL_PASSWORD,
        RELATIVE_COMPOSE_PATH,
        MISSING_COMPOSE_FILE,
        COMPOSE_DIRECTORY;

        void apply(Path configuration, Path root) throws IOException {
            if (this == MALFORMED) {
                Files.writeString(configuration, "formatVersion=1\njwtSecret=\\uXYZ0\n");
                return;
            }

            Properties properties = new Properties();
            try (InputStream input = Files.newInputStream(configuration)) {
                properties.load(input);
            }

            switch (this) {
                case MISSING_PROPERTY -> properties.remove("jwtSecret");
                case UNSUPPORTED_FORMAT -> properties.setProperty("formatVersion", "2");
                case INVALID_UUID -> properties.setProperty("installationId", "not-a-uuid");
                case INVALID_JWT -> properties.setProperty("jwtSecret", "invalid-jwt-test-sentinel!");
                case SHORT_JWT -> properties.setProperty("jwtSecret", "AAAA");
                case INVALID_PASSWORD -> properties.setProperty("postgresPassword", "invalid-password-test-sentinel!");
                case NON_CANONICAL_PASSWORD -> properties.setProperty("postgresPassword", properties.getProperty("postgresPassword") + "=");
                case RELATIVE_COMPOSE_PATH -> properties.setProperty("composeFile", "vault-local.yml");
                case MISSING_COMPOSE_FILE -> properties.setProperty("composeFile", root.resolve("missing.yml").toString());
                case COMPOSE_DIRECTORY -> properties.setProperty("composeFile", root.toString());
                case MALFORMED -> throw new AssertionError("Malformed content is written directly");
            }

            try (OutputStream output = Files.newOutputStream(configuration)) {
                properties.store(output, null);
            }
        }
    }
}
