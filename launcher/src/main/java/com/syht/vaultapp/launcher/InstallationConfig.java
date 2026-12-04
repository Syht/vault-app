package com.syht.vaultapp.launcher;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.channels.Channels;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.AclEntry;
import java.nio.file.attribute.AclEntryPermission;
import java.nio.file.attribute.AclEntryType;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFileAttributes;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.nio.file.attribute.UserPrincipal;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.EnumSet;
import java.util.List;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;

public final class InstallationConfig {

    private static final String CONFIG_FILE = "installation.properties";
    private static final String LOCK_FILE = "installation.lock";
    private static final String FORMAT_VERSION = "1";
    private static final String POSTGRES_NAME = "vault";
    private static final Set<String> PROPERTY_NAMES = Set.of(
        "formatVersion",
        "installationId",
        "composeFile",
        "postgresDatabase",
        "postgresUser",
        "postgresPassword",
        "jwtSecret"
    );
    private static final SecureRandom RANDOM = new SecureRandom();

    private final Path installationDirectory;
    private final UUID installationId;
    private final Path composeFile;
    private final String postgresDatabase;
    private final String postgresUser;
    private final String postgresPassword;
    private final String jwtSecret;

    private InstallationConfig(
        Path installationDirectory,
        UUID installationId,
        Path composeFile,
        String postgresDatabase,
        String postgresUser,
        String postgresPassword,
        String jwtSecret
    ) {
        this.installationDirectory = installationDirectory;
        this.installationId = installationId;
        this.composeFile = composeFile;
        this.postgresDatabase = postgresDatabase;
        this.postgresUser = postgresUser;
        this.postgresPassword = postgresPassword;
        this.jwtSecret = jwtSecret;
    }

    public static InstallationConfig init(Path directory, Path composeFile) throws IOException {
        validateComposeFile(composeFile);
        Path absoluteDirectory = directory.toAbsolutePath().normalize();
        Path parent = absoluteDirectory.getParent();
        if (parent == null) {
            throw new IOException("An installation directory must have an existing parent directory");
        }
        requireDirectories(parent);
        PrivateStorage storage = PrivateStorage.forPath(parent);
        Files.createDirectory(absoluteDirectory, storage.initialAttributes(true));
        storage.verify(absoluteDirectory, true);

        InstallationConfig config = new InstallationConfig(
            absoluteDirectory,
            UUID.randomUUID(),
            composeFile,
            POSTGRES_NAME,
            POSTGRES_NAME,
            randomSecret(32, Base64.getUrlEncoder().withoutPadding()),
            randomSecret(64, Base64.getEncoder())
        );
        config.write(storage);
        return config;
    }

    public static InstallationConfig load(Path directory) throws IOException {
        Path absoluteDirectory = directory.toAbsolutePath().normalize();
        requireDirectories(absoluteDirectory);
        PrivateStorage storage = PrivateStorage.forPath(absoluteDirectory);
        storage.verify(absoluteDirectory, true);

        Path configFile = absoluteDirectory.resolve(CONFIG_FILE);
        if (Files.notExists(configFile, NOFOLLOW_LINKS)) {
            throw new IOException("Installation directory is incomplete: installation.properties is missing");
        }
        requireRegularFile(configFile);
        storage.verify(configFile, false);
        Properties properties = new StrictProperties();
        try (
            FileChannel channel = FileChannel.open(configFile, StandardOpenOption.READ, NOFOLLOW_LINKS);
            Reader reader = Channels.newReader(channel, StandardCharsets.UTF_8)
        ) {
            properties.load(reader);
        } catch (IllegalArgumentException ex) {
            throw new IOException("Installation properties are malformed or contain duplicate keys");
        }
        if (!properties.stringPropertyNames().equals(PROPERTY_NAMES)) {
            throw new IOException("Installation properties have unexpected or missing keys");
        }
        if (!FORMAT_VERSION.equals(properties.getProperty("formatVersion"))) {
            throw new IOException("Installation properties format version is unsupported");
        }
        UUID id = parseInstallationId(properties.getProperty("installationId"));
        Path compose = parseComposeFile(properties.getProperty("composeFile"));
        String database = postgresName(properties, "postgresDatabase");
        String user = postgresName(properties, "postgresUser");
        String password = properties.getProperty("postgresPassword");
        String jwt = properties.getProperty("jwtSecret");
        validateSecret(password, "postgresPassword", 32, Base64.getUrlDecoder(), Base64.getUrlEncoder().withoutPadding());
        validateSecret(jwt, "jwtSecret", 64, Base64.getDecoder(), Base64.getEncoder());
        return new InstallationConfig(absoluteDirectory, id, compose, database, user, password, jwt);
    }

    public Path installationDirectory() {
        return installationDirectory;
    }

    public UUID installationId() {
        return installationId;
    }

    public Path composeFile() {
        return composeFile;
    }

    public String composeProjectName() {
        return "vault-" + installationId;
    }

    public String postgresDatabase() {
        return postgresDatabase;
    }

    public String postgresUser() {
        return postgresUser;
    }

    public String postgresPassword() {
        return postgresPassword;
    }

    public String jwtSecret() {
        return jwtSecret;
    }

    public InstallationLock acquireLock() throws IOException {
        requireDirectories(installationDirectory);
        PrivateStorage storage = PrivateStorage.forPath(installationDirectory);
        storage.verify(installationDirectory, true);
        Path lockFile = installationDirectory.toRealPath(NOFOLLOW_LINKS).resolve(LOCK_FILE);
        return InstallationLock.acquire(lockFile, storage);
    }

    private void write(PrivateStorage storage) throws IOException {
        Properties properties = new Properties();
        properties.setProperty("formatVersion", FORMAT_VERSION);
        properties.setProperty("installationId", installationId.toString());
        properties.setProperty("composeFile", composeFile.toString());
        properties.setProperty("postgresDatabase", postgresDatabase);
        properties.setProperty("postgresUser", postgresUser);
        properties.setProperty("postgresPassword", postgresPassword);
        properties.setProperty("jwtSecret", jwtSecret);

        Path temporaryFile = Files.createTempFile(installationDirectory, ".installation-", ".tmp", storage.initialAttributes(false));
        storage.verify(temporaryFile, false);
        try (
            FileChannel channel = FileChannel.open(temporaryFile, StandardOpenOption.WRITE, NOFOLLOW_LINKS);
            Writer writer = Channels.newWriter(channel, StandardCharsets.UTF_8)
        ) {
            properties.store(writer, null);
            writer.flush();
            channel.force(true);
        }
        // A hard link publishes the complete file atomically and fails if the destination already exists.
        // ATOMIC_MOVE alone does not guarantee that an existing destination will be preserved.
        Path configFile = installationDirectory.resolve(CONFIG_FILE);
        try {
            Files.createLink(configFile, temporaryFile);
        } catch (UnsupportedOperationException ex) {
            throw new IOException("The installation filesystem does not support atomic publication without replacement");
        }
        requireRegularFile(configFile);
        storage.verify(configFile, false);
        Files.delete(temporaryFile);
    }

    private static UUID parseInstallationId(String value) throws IOException {
        try {
            UUID id = UUID.fromString(value);
            if (id.toString().equals(value)) {
                return id;
            }
        } catch (IllegalArgumentException ex) {
            // Report the property name without including its contents.
        }
        throw new IOException("Installation properties contain an invalid installationId");
    }

    private static Path parseComposeFile(String value) throws IOException {
        try {
            Path path = Path.of(value);
            validateComposeFile(path);
            return path;
        } catch (IOException | InvalidPathException ex) {
            throw new IOException("Installation properties contain an invalid or unavailable composeFile");
        }
    }

    private static void validateComposeFile(Path path) throws IOException {
        if (!path.isAbsolute() || !path.equals(path.normalize()) || path.getParent() == null) {
            throw new IOException("The Compose file must be specified by an absolute, normalized file path");
        }
        requireDirectories(path.getParent());
        requireRegularFile(path);
    }

    private static void requireDirectories(Path path) throws IOException {
        Path component = path.getRoot();
        for (Path name : path) {
            component = component.resolve(name);
            BasicFileAttributes attributes = Files.readAttributes(component, BasicFileAttributes.class, NOFOLLOW_LINKS);
            if (!attributes.isDirectory() || attributes.isOther() || attributes.isSymbolicLink()) {
                throw new IOException("Directory paths cannot contain links, filesystem redirects, or non-directory entries");
            }
        }
    }

    static void requireRegularFile(Path path) throws IOException {
        BasicFileAttributes attributes = Files.readAttributes(path, BasicFileAttributes.class, NOFOLLOW_LINKS);
        if (!attributes.isRegularFile() || attributes.isOther() || attributes.isSymbolicLink()) {
            throw new IOException("Expected a regular file without links or filesystem redirects");
        }
    }

    private static String postgresName(Properties properties, String key) throws IOException {
        String value = properties.getProperty(key);
        if (!value.matches("[a-z_][a-z0-9_]{0,62}")) {
            throw new IOException("Installation properties contain an invalid " + key);
        }
        return value;
    }

    private static String randomSecret(int length, Base64.Encoder encoder) {
        byte[] bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return encoder.encodeToString(bytes);
    }

    private static void validateSecret(String value, String key, int length, Base64.Decoder decoder, Base64.Encoder encoder)
        throws IOException {
        try {
            byte[] decoded = decoder.decode(value);
            if (decoded.length == length && encoder.encodeToString(decoded).equals(value)) {
                return;
            }
        } catch (IllegalArgumentException ex) {
            // The decoder error may include details about the secret.
        }
        throw new IOException("Installation properties contain an invalid " + key);
    }

    private static final class StrictProperties extends Properties {

        @Override
        public synchronized Object put(Object key, Object value) {
            if (containsKey(key)) {
                throw new IllegalArgumentException("Duplicate installation property");
            }
            return super.put(key, value);
        }
    }

    record PrivateStorage(UserPrincipal owner, boolean posix) {
        private static final Set<PosixFilePermission> DIRECTORY_PERMISSIONS = Set.copyOf(PosixFilePermissions.fromString("rwx------"));
        private static final Set<PosixFilePermission> FILE_PERMISSIONS = Set.copyOf(PosixFilePermissions.fromString("rw-------"));

        static PrivateStorage forPath(Path path) throws IOException {
            var fileStore = Files.getFileStore(path);
            boolean posix = fileStore.supportsFileAttributeView(PosixFileAttributeView.class);
            if (!posix && !fileStore.supportsFileAttributeView(AclFileAttributeView.class)) {
                throw new IOException("The installation filesystem cannot enforce private file permissions");
            }
            UserPrincipal owner = path
                .getFileSystem()
                .getUserPrincipalLookupService()
                .lookupPrincipalByName(System.getProperty("user.name"));
            return new PrivateStorage(owner, posix);
        }

        FileAttribute<?> initialAttributes(boolean directory) {
            if (posix) {
                return PosixFilePermissions.asFileAttribute(directory ? DIRECTORY_PERMISSIONS : FILE_PERMISSIONS);
            }
            return new FileAttribute<List<AclEntry>>() {
                @Override
                public String name() {
                    return "acl:acl";
                }

                @Override
                public List<AclEntry> value() {
                    return ownerOnlyAcl();
                }
            };
        }

        void verify(Path path, boolean directory) throws IOException {
            if (posix) {
                var attributes = Files.readAttributes(path, PosixFileAttributes.class, NOFOLLOW_LINKS);
                if (
                    attributes.owner().equals(owner) &&
                    attributes.permissions().equals(directory ? DIRECTORY_PERMISSIONS : FILE_PERMISSIONS)
                ) {
                    return;
                }
            } else {
                AclFileAttributeView view = Files.getFileAttributeView(path, AclFileAttributeView.class, NOFOLLOW_LINKS);
                if (view != null && view.getOwner().equals(owner) && view.getAcl().equals(ownerOnlyAcl())) {
                    return;
                }
            }
            throw new IOException("The installation requires permissions restricted to the current user");
        }

        private List<AclEntry> ownerOnlyAcl() {
            return List.of(
                AclEntry.newBuilder()
                    .setType(AclEntryType.ALLOW)
                    .setPrincipal(owner)
                    .setPermissions(EnumSet.allOf(AclEntryPermission.class))
                    .build()
            );
        }
    }
}
