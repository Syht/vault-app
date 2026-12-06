package com.syht.vaultapp.launcher;

import static com.syht.vaultapp.launcher.LauncherStartup.Stage.*;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.*;
import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class LauncherStartupTest {

    @TempDir
    Path root;

    private Path directory;
    private Path composeFile;
    private final List<String> operations = new ArrayList<>();
    private String failedOperation;
    private ProcessRunner.Status failedStatus = NON_ZERO_EXIT;

    @BeforeEach
    void prepare() throws IOException {
        directory = root.resolve("installation");
        composeFile = Files.writeString(root.resolve("compose.yml"), "services: {}\n");
    }

    @Test
    void initializesThenTransfersTheLockToTheSessionAndStopsOnce() throws Exception {
        LauncherStartup startup = startup(port -> {
            operations.add("readiness");
            assertEquals(12345, port);
            assertLocked();
            return true;
        });
        var session = startup.start(new RunOptions(directory, composeFile));
        try (session) {
            assertEquals("http://127.0.0.1:12345/", session.url().toString());
            assertLocked();
            assertEquals(LOCK, assertThrows(LauncherStartup.Failure.class, () -> startup.start(load())).stage());
        }
        session.close();
        assertEquals(
            List.of(
                "client",
                "context",
                "engine",
                "compose",
                "features",
                "image",
                "image",
                "config",
                "images",
                "containers",
                "up",
                "port",
                "ps",
                "bindings",
                "readiness",
                "down"
            ),
            operations
        );
        assertUnlocked();
    }

    @Test
    void loadsWithoutChangingPersistentIdentityOrSecretsAndRefusesReinitialization() throws Exception {
        var previous = InstallationConfig.init(directory, composeFile);
        LauncherStartup startup = startup(port -> true);
        assertEquals(
            CONFIGURATION,
            assertThrows(LauncherStartup.Failure.class, () -> startup.start(new RunOptions(directory, composeFile))).stage()
        );
        assertTrue(operations.isEmpty());
        try (var session = startup.start(load())) {
            var current = InstallationConfig.load(directory);
            assertEquals(previous.installationId(), current.installationId());
            assertEquals(previous.jwtSecret(), current.jwtSecret());
        }
    }

    @Test
    void doesNotInitializeImplicitly() {
        assertEquals(CONFIGURATION, assertThrows(LauncherStartup.Failure.class, () -> startup(port -> true).start(load())).stage());
        assertFalse(Files.exists(directory));
        assertTrue(operations.isEmpty());
    }

    @ParameterizedTest
    @EnumSource(value = LauncherStartup.Stage.class, names = { "PREREQUISITES", "COMPOSE_CONFIGURATION", "STARTUP", "PORT", "READINESS" })
    void stopsOnlyAfterAConfirmedStartAndReleasesTheLock(LauncherStartup.Stage stage) throws Exception {
        failedOperation = switch (stage) {
            case PREREQUISITES -> "client";
            case COMPOSE_CONFIGURATION -> "config";
            case STARTUP -> "up";
            case PORT -> "port";
            default -> null;
        };
        var failure = assertThrows(LauncherStartup.Failure.class, () -> startup(port -> false).start(new RunOptions(directory, composeFile))
        );
        assertEquals(stage, failure.stage());
        assertEquals(stage == PORT || stage == READINESS, operations.contains("down"));
        assertFalse(failure.toString().contains("private fixture"));
        assertUnlocked();
    }

    @ParameterizedTest
    @EnumSource(value = ProcessRunner.Status.class, names = { "INTERRUPTED", "TIMED_OUT" })
    void neverStopsAnUncertainStart(ProcessRunner.Status status) throws Exception {
        failedOperation = "up";
        failedStatus = status;
        try {
            var failure = assertThrows(LauncherStartup.Failure.class, () ->
                startup(port -> true).start(new RunOptions(directory, composeFile))
            );
            assertEquals(STARTUP, failure.stage());
            assertTrue(failure.getMessage().contains("START_UNCERTAIN"));
            assertEquals(status == INTERRUPTED, Thread.currentThread().isInterrupted());
        } finally {
            Thread.interrupted();
        }
        assertFalse(operations.contains("down"));
        assertUnlocked();
    }

    @Test
    void stopsAfterReadinessInterruptionAndRestoresTheInterruptFlag() throws Exception {
        try {
            var failure = assertThrows(LauncherStartup.Failure.class, () ->
                startup(port -> {
                    throw new InterruptedException("private fixture");
                }).start(new RunOptions(directory, composeFile))
            );
            assertEquals(READINESS, failure.stage());
            assertFalse(failure.getMessage().contains("private fixture"));
            assertTrue(Thread.currentThread().isInterrupted());
        } finally {
            Thread.interrupted();
        }
        assertEquals("down", operations.getLast());
        assertUnlocked();
    }

    @Test
    void reportsCleanupFailureWithoutMaskingTheStartupFailure() throws Exception {
        failedOperation = "down";
        failedStatus = TIMED_OUT;
        var failure = assertThrows(LauncherStartup.Failure.class, () -> startup(port -> false).start(new RunOptions(directory, composeFile))
        );
        assertEquals(READINESS, failure.stage());
        var cleanup = assertInstanceOf(LauncherStartup.Failure.class, failure.getSuppressed()[0]);
        assertEquals(STOP, cleanup.stage());
        assertTrue(cleanup.getMessage().contains("STOP_UNCERTAIN"));
        assertUnlocked();
    }

    @Test
    void reportsAnUncertainStopAndClosesOnlyOnce() throws Exception {
        var session = startup(port -> true).start(new RunOptions(directory, composeFile));
        failedOperation = "down";
        failedStatus = TIMED_OUT;
        var failure = assertThrows(LauncherStartup.Failure.class, session::close);
        assertEquals(STOP, failure.stage());
        assertTrue(failure.getMessage().contains("STOP_UNCERTAIN"));
        session.close();
        assertEquals(1, operations.stream().filter("down"::equals).count());
        assertUnlocked();
    }

    private LauncherStartup startup(LauncherStartup.Readiness readiness) {
        var docker = new DockerPrerequisites(
            (command, workingDirectory, environment, timeout) -> run(command),
            DockerPrerequisites.Platform.LINUX
        );
        return new LauncherStartup(docker, readiness);
    }

    private ProcessRunner.Result run(List<String> command) {
        assertLocked();
        assertFalse(Thread.currentThread().isInterrupted());
        if (command.contains("--version")) return respond("client", "");
        if (command.contains("context")) return respond("context", "unix:///var/run/docker.sock");
        if (command.contains("--short")) return respond("compose", "5.7.0");
        if (command.contains("--help")) return respond("features", "  --no-build\n  --pull string never\n  --wait \n  --wait-timeout int");
        if (command.contains("version")) return respond("engine", "29.9.3");
        if (command.contains("image")) return respond("image", command.get(command.indexOf("--filter") + 1).substring(10));
        if (command.contains("--images")) return respond("images", "vaultapp:latest\npostgres:16.4");
        if (command.contains("config")) return respond("config", "");
        if (command.contains("ls")) return respond("containers", "");
        if (command.contains("up")) return respond("up", "");
        if (command.contains("port")) return respond("port", "127.0.0.1:12345");
        if (command.contains("ps")) return respond("ps", "0123456789ab");
        if (command.contains("inspect")) return respond("bindings", "127.0.0.1:12345");
        if (command.contains("down")) return respond("down", "");
        throw new AssertionError("Unexpected Docker command");
    }

    private ProcessRunner.Result respond(String operation, String output) {
        operations.add(operation);
        boolean failed = operation.equals(failedOperation);
        if (failed && failedStatus == INTERRUPTED) {
            Thread.currentThread().interrupt();
        }
        return new ProcessRunner.Result(
            failed ? failedStatus : SUCCESS,
            failed ? OptionalInt.empty() : OptionalInt.of(0),
            new ProcessRunner.Output(failed ? "private fixture" : output, false, true),
            new ProcessRunner.Output(failed ? "private fixture" : "", false, true)
        );
    }

    private RunOptions load() {
        return new RunOptions(directory, null);
    }

    private void assertLocked() {
        var installation = assertDoesNotThrow(() -> InstallationConfig.load(directory));
        assertThrows(IOException.class, () -> {
            try (var unexpected = installation.acquireLock()) {}
        });
    }

    private void assertUnlocked() throws IOException {
        try (var lock = InstallationConfig.load(directory).acquireLock()) {}
    }
}
