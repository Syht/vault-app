package com.syht.vaultapp.launcher;

import static com.syht.vaultapp.launcher.DockerCompose.Problem.*;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.INTERRUPTED;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.NON_ZERO_EXIT;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.SUCCESS;
import static com.syht.vaultapp.launcher.ProcessRunner.Status.TIMED_OUT;
import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

class DockerComposeTest {

    private static final String ENDPOINT = "unix:///var/run/docker.sock";
    private static final String IMAGE_LIST = "postgres:16.4\r\nvaultapp:latest\r\n";
    private static final String CONTAINER = "0123456789ab\n";

    @TempDir
    Path root;

    private final List<Call> calls = new ArrayList<>();
    private Function<Call, ProcessRunner.Result> scenario;
    private InstallationConfig installation;
    private InstallationLock lock;
    private DockerCompose compose;

    @BeforeEach
    void prepare() throws Exception {
        Path file = Files.writeString(root.resolve("compose file.yml"), "services: {}\n");
        installation = InstallationConfig.init(root.resolve("installation"), file);
        var docker = new DockerPrerequisites(this::run, DockerPrerequisites.Platform.LINUX).verify(
            root,
            Map.of("DOCKER_CONTEXT", "ignored-by-fake", "COMPOSE_FILE", "other.yml", "VAULT_JWT_SECRET", "inherited", "PATH", "fixture")
        );
        lock = installation.acquireLock();
        compose = new DockerCompose(docker, installation);
    }

    @AfterEach
    void releaseLock() throws Exception {
        if (lock != null) {
            lock.close();
        }
    }

    @Test
    void startsAndStopsOnlyThePinnedProjectWithBoundedCommands() throws Exception {
        compose.start();
        compose.stop();

        assertEquals(5, calls.size());
        assertCompose(0, 15, "config", "--quiet");
        assertCompose(1, 15, "config", "--images");
        assertEquals(
            List.of(
                "docker",
                "--host",
                ENDPOINT,
                "container",
                "ls",
                "--all",
                "--quiet",
                "--filter",
                "label=com.docker.compose.project=" + installation.composeProjectName()
            ),
            calls.get(2).command()
        );
        assertEquals(Map.of("PATH", "fixture", "COMPOSE_DISABLE_ENV_FILE", "1"), calls.get(2).environment());
        assertEquals(installation.installationDirectory(), calls.get(2).directory());
        assertCompose(3, 330, "up", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "300");
        assertCompose(4, 45, "down", "--timeout", "20");
    }

    @Test
    void refusesToAdoptOrRemoveExistingContainers() throws Exception {
        scenario = call -> call.has("container") ? success(CONTAINER) : null;
        assertProblem(PROJECT_PREEXISTING, compose::start);
        compose.stop();
        assertEquals(3, calls.size());
    }

    @ParameterizedTest
    @ValueSource(strings = { "", "vaultapp:latest\npostgres:17", "vaultapp:latest\npostgres:16.4\nextra:latest" })
    void rejectsUnexpectedImagesBeforeLaunching(String images) {
        scenario = call -> call.has("--images") ? success(images) : null;
        assertProblem(INVALID_CONFIGURATION, compose::start);
        assertEquals(2, calls.size());
    }

    @Test
    void rejectsInvalidConfigWithoutDisclosingItsDiagnostics() {
        scenario = call -> result(NON_ZERO_EXIT, installation.jwtSecret(), installation.postgresPassword());
        assertProblem(INVALID_CONFIGURATION, compose::start);
        assertEquals(1, calls.size());
    }

    @ParameterizedTest
    @ValueSource(booleans = { true, false })
    void refusesTruncatedOrIncompleteProjectListings(boolean truncated) {
        scenario = call ->
            call.has("container")
                ? new ProcessRunner.Result(SUCCESS, OptionalInt.of(0), new ProcessRunner.Output("", truncated, truncated), output(""))
                : null;
        assertProblem(PROJECT_CHECK_FAILED, compose::start);
        assertEquals(3, calls.size());
    }

    @Test
    void doesNotCleanUpGenericNonZeroExitEvenWhenTheClientExited() {
        scenario = call -> call.has("up") ? result(NON_ZERO_EXIT, "", installation.jwtSecret()) : null;
        assertProblem(START_FAILED, compose::start);
        assertProblem(STOP_UNCERTAIN, compose::stop);
        assertEquals(4, calls.size());
    }

    @ParameterizedTest
    @EnumSource(value = ProcessRunner.Status.class, names = { "TIMED_OUT", "INTERRUPTED" })
    void forbidsCleanupAndFurtherMutationsAfterUncertainStartup(ProcessRunner.Status status) {
        scenario = call -> {
            if (!call.has("up")) {
                return null;
            }
            if (status == INTERRUPTED) {
                Thread.currentThread().interrupt();
            }
            return result(status, "", "");
        };
        try {
            assertProblem(START_UNCERTAIN, compose::start);
            assertEquals(status == INTERRUPTED, Thread.currentThread().isInterrupted());
            assertProblem(STOP_UNCERTAIN, compose::stop);
            assertProblem(START_UNCERTAIN, compose::start);
            assertEquals(4, calls.size());
        } finally {
            Thread.interrupted();
        }
    }

    @Test
    void cleansUpOnlyAfterRecognizedHealthFailureAndConfirmedProjectOwnership() {
        scenario = call -> {
            if (call.has("up")) {
                return result(NON_ZERO_EXIT, "", "application not healthy after 5m0s\n");
            }
            return call.has("container") && calls.size() == 5 ? success(CONTAINER) : null;
        };
        assertProblem(SERVICE_NOT_HEALTHY, compose::start);
        assertEquals(6, calls.size());
        assertCompose(5, 45, "down", "--timeout", "20");
    }

    @Test
    void reportsHealthFailureWithoutCleanupWhenNoProjectContainersAreFound() {
        scenario = call ->
            call.has("up")
                ? result(
                    NON_ZERO_EXIT,
                    "",
                    "dependency failed to start: container " + installation.composeProjectName() + "-postgresql-1 is unhealthy\n"
                )
                : null;
        assertProblem(SERVICE_NOT_HEALTHY, compose::start);
        assertEquals(5, calls.size());
    }

    @Test
    void doesNotActOnAnIncompleteHealthDiagnostic() {
        scenario = call ->
            call.has("up")
                ? new ProcessRunner.Result(
                    NON_ZERO_EXIT,
                    OptionalInt.of(1),
                    output(""),
                    new ProcessRunner.Output("application not healthy after 5m0s", true, true)
                )
                : null;
        assertProblem(START_FAILED, compose::start);
        assertEquals(4, calls.size());
    }

    @Test
    void refusesCleanupWhenTheOwnershipCheckFails() {
        scenario = call -> {
            if (call.has("up")) {
                return result(NON_ZERO_EXIT, "", "application not healthy after 5m0s");
            }
            return call.has("container") && calls.size() == 5 ? result(TIMED_OUT, "", "") : null;
        };
        var failure = assertProblem(SERVICE_NOT_HEALTHY, compose::start);
        assertEquals(CHECK_TIMED_OUT, ((DockerCompose.Failure) failure.getSuppressed()[0]).problem());
        assertProblem(STOP_UNCERTAIN, compose::stop);
        assertEquals(5, calls.size());
    }

    @ParameterizedTest
    @EnumSource(value = ProcessRunner.Status.class, names = { "TIMED_OUT", "NON_ZERO_EXIT" })
    void reportsStopFailureAndDoesNotRetryAnUncertainOperation(ProcessRunner.Status status) throws Exception {
        compose.start();
        scenario = call -> result(status, "", installation.jwtSecret());
        var expected = status == TIMED_OUT ? STOP_UNCERTAIN : STOP_FAILED;
        assertProblem(expected, compose::stop);
        assertProblem(STOP_UNCERTAIN, compose::stop);
        assertEquals(5, calls.size());
    }

    private DockerCompose.Failure assertProblem(DockerCompose.Problem problem, org.junit.jupiter.api.function.Executable action) {
        var failure = assertThrows(DockerCompose.Failure.class, action);
        assertEquals(problem, failure.problem());
        assertFalse(failure.toString().contains(installation.postgresPassword()));
        assertFalse(failure.toString().contains(installation.jwtSecret()));
        return failure;
    }

    private void assertCompose(int index, int seconds, String... tail) {
        Call call = calls.get(index);
        List<String> expected = new ArrayList<>(
            List.of(
                "docker",
                "--host",
                ENDPOINT,
                "compose",
                "--file",
                installation.composeFile().toString(),
                "--project-name",
                installation.composeProjectName()
            )
        );
        expected.addAll(List.of(tail));
        assertEquals(expected, call.command());
        assertEquals(installation.installationDirectory(), call.directory());
        assertEquals(Duration.ofSeconds(seconds), call.timeout());
        assertEquals(
            Map.of(
                "PATH",
                "fixture",
                "COMPOSE_DISABLE_ENV_FILE",
                "1",
                "VAULT_POSTGRES_DB",
                installation.postgresDatabase(),
                "VAULT_POSTGRES_USER",
                installation.postgresUser(),
                "VAULT_POSTGRES_PASSWORD",
                installation.postgresPassword(),
                "VAULT_JWT_SECRET",
                installation.jwtSecret()
            ),
            call.environment()
        );
    }

    private ProcessRunner.Result run(List<String> command, Path directory, Map<String, String> environment, Duration timeout) {
        if (directory.equals(root)) {
            if (command.contains("--version")) return success("Docker version 29.9.3");
            if (command.contains("context")) return success(ENDPOINT);
            if (command.contains("--short")) return success("5.7.0");
            if (command.contains("--help")) return success(" --wait\n --wait-timeout int\n --no-build\n --pull string never\n");
            if (command.contains("version")) return success("29.9.3");
            return success(command.stream().filter(arg -> arg.startsWith("reference=")).findFirst().orElseThrow().substring(10));
        }
        var call = new Call(command, directory, environment, timeout);
        calls.add(call);
        var overridden = scenario == null ? null : scenario.apply(call);
        return overridden != null ? overridden : success(call.has("--images") ? IMAGE_LIST : "");
    }

    private static ProcessRunner.Result success(String stdout) {
        return result(SUCCESS, stdout, "");
    }

    private static ProcessRunner.Result result(ProcessRunner.Status status, String stdout, String stderr) {
        return new ProcessRunner.Result(status, OptionalInt.of(status == SUCCESS ? 0 : 1), output(stdout), output(stderr));
    }

    private static ProcessRunner.Output output(String text) {
        return new ProcessRunner.Output(text, false, true);
    }

    private record Call(List<String> command, Path directory, Map<String, String> environment, Duration timeout) {
        boolean has(String argument) {
            return command.contains(argument);
        }
    }
}
