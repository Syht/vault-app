package com.syht.vaultapp.launcher;

import static com.syht.vaultapp.launcher.LauncherStartup.Stage.*;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.*;
import static org.junit.jupiter.api.Assertions.*;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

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

    @ParameterizedTest
    @ValueSource(booleans = { true, false })
    void runsInteractivelyUntilEnterOrEof(boolean initialize) throws Exception {
        var console = new Console();
        if (!initialize) {
            InstallationConfig.init(directory, composeFile);
        }
        var browserAttempt = new CountDownLatch(1);
        var opened = new AtomicReference<URI>();
        var launcher = startup(port -> {
            operations.add("readiness");
            return true;
        });
        var args = new ArrayList<>(List.of("run", "--installation-dir", directory.toString()));
        if (initialize) {
            args.addAll(List.of("--init", "--compose-file", composeFile.toString()));
        }
        var input = new InputStream() {
            @Override
            public int read() throws IOException {
                try {
                    if (!(initialize ? browserAttempt : console.browserWarning).await(5, TimeUnit.SECONDS)) {
                        throw new IOException("Browser did not run");
                    }
                    return initialize ? '\n' : -1;
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new IOException(ex);
                }
            }
        };
        assertEquals(
            0,
            console.run(
                launcher,
                input,
                url -> {
                    assertEquals("readiness", operations.getLast());
                    opened.set(url);
                    browserAttempt.countDown();
                    if (!initialize) {
                        throw new UnsupportedOperationException("private fixture");
                    }
                },
                args.toArray(String[]::new)
            )
        );
        assertEquals(URI.create("http://127.0.0.1:12345/"), opened.get());
        assertTrue(console.output().contains("Press Enter or Ctrl+C"));
        assertTrue(console.output().contains(opened.get().toString()));
        assertEquals(!initialize, console.diagnostics().contains("Open " + opened.get() + " manually."));
        assertFalse(console.diagnostics().contains("private fixture"));
        assertTrue(operations.indexOf("readiness") < operations.indexOf("down"));
        assertUnlocked();
    }

    @Test
    void shutdownInterruptsReadinessAndWaitsForLockedRollback() throws Exception {
        var console = new Console();
        var launcher = startup(port -> {
            console.hook.get().start();
            if (!new CountDownLatch(1).await(5, TimeUnit.SECONDS)) {
                throw new AssertionError("Hook did not interrupt startup");
            }
            return true;
        });
        try {
            assertEquals(130, console.run(launcher, InputStream.nullInputStream(), url -> fail("Browser opened during startup")));
            assertTrue(Thread.currentThread().isInterrupted());
        } finally {
            Thread.interrupted();
        }
        console.joinHook();
        assertEquals(1, operations.stream().filter("down"::equals).count());
        assertUnlocked();
    }

    @Test
    void concurrentConsoleAndShutdownRequestsStopOnceAndReportUncertainStop() throws Exception {
        var console = new Console();
        failedOperation = "down";
        failedStatus = TIMED_OUT;
        var input = new InputStream() {
            @Override
            public int read() {
                console.hook.get().start();
                return '\n';
            }
        };
        assertEquals(1, console.run(startup(port -> true), input, url -> {}));
        console.joinHook();
        assertEquals(1, operations.stream().filter("down"::equals).count());
        assertTrue(console.diagnostics().contains("STOP_UNCERTAIN"));
        assertFalse(console.diagnostics().contains("private fixture"));
        assertUnlocked();
    }

    @Test
    void hookStopsActiveSessionWithoutWaitingForTerminalInput() throws Exception {
        var console = new Console();
        var releaseInput = new CountDownLatch(1);
        var input = new InputStream() {
            @Override
            public int read() throws IOException {
                try {
                    if (!releaseInput.await(5, TimeUnit.SECONDS)) {
                        throw new IOException("Terminal read remained blocked");
                    }
                    return -1;
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new IOException(ex);
                }
            }
        };
        try {
            assertEquals(0, console.run(startup(port -> true), input, url -> console.hook.get().start()));
        } finally {
            releaseInput.countDown();
        }
        console.joinHook();
        assertFalse(Thread.currentThread().isInterrupted());
        assertEquals(1, operations.stream().filter("down"::equals).count());
        assertUnlocked();
    }

    @Test
    void interactiveRunReportsUncertainStartupWithoutAttemptingStop() throws Exception {
        var console = new Console();
        failedOperation = "up";
        failedStatus = TIMED_OUT;
        assertEquals(1, console.run(startup(port -> true), InputStream.nullInputStream(), url -> fail("Browser opened during startup")));
        assertTrue(console.diagnostics().contains("START_UNCERTAIN"));
        assertFalse(console.diagnostics().contains("private fixture"));
        assertFalse(operations.contains("down"));
        assertUnlocked();
    }

    private final class Console {

        private final ByteArrayOutputStream out = new ByteArrayOutputStream();
        private final ByteArrayOutputStream err = new ByteArrayOutputStream();
        private final AtomicReference<Thread> hook = new AtomicReference<>();
        private final CountDownLatch browserWarning = new CountDownLatch(1);

        private int run(LauncherStartup launcher, InputStream input, InteractiveRun.Browser browser, String... args) {
            var interactive = new InteractiveRun(launcher, browser, thread -> {
                hook.set(thread);
                return () -> {};
            });
            String[] command = args.length == 0
                ? new String[] { "run", "--init", "--installation-dir", directory.toString(), "--compose-file", composeFile.toString() }
                : args;
            var diagnostics = new PrintStream(err, true, StandardCharsets.UTF_8) {
                @Override
                public void println(String message) {
                    super.println(message);
                    if (message.startsWith("Could not open the browser")) {
                        browserWarning.countDown();
                    }
                }
            };
            return VaultLauncher.execute(command, input, new PrintStream(out, true, StandardCharsets.UTF_8), diagnostics, interactive);
        }

        private void joinHook() throws InterruptedException {
            assertTrue(hook.get().join(java.time.Duration.ofSeconds(5)));
        }

        private String output() {
            return out.toString(StandardCharsets.UTF_8);
        }

        private String diagnostics() {
            return err.toString(StandardCharsets.UTF_8);
        }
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
        if (command.contains("inspect")) return respond("bindings", "8080/tcp 127.0.0.1:12345");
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
