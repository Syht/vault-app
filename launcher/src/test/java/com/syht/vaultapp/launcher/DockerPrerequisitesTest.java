package com.syht.vaultapp.launcher;

import static com.syht.vaultapp.launcher.DockerPrerequisites.Platform.LINUX;
import static com.syht.vaultapp.launcher.DockerPrerequisites.Platform.WINDOWS;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class DockerPrerequisitesTest {

    private static final String UNIX_ENDPOINT = "unix:///run/user/1000/docker.sock";
    private static final String DESKTOP_PIPE = "npipe:////./pipe/dockerDesktopLinuxEngine";
    private static final Path DIRECTORY = Path.of(".");
    private static final String HELP =
        """
          --no-build     Don't build images
          --pull string  Pull image before running
                         ("always"|"missing"|"never")
          --wait         Wait for services
          --wait-timeout int  Maximum waiting time
        """;

    @Test
    void letsTheInstalledCliResolveTheActiveContextAndOverrides() throws Exception {
        List<Map<String, String>> selections = List.of(
            Map.of(),
            Map.of("DOCKER_CONTEXT", "rootless"),
            Map.of("DOCKER_HOST", UNIX_ENDPOINT),
            Map.of("DOCKER_CONTEXT", "rootless", "DOCKER_HOST", UNIX_ENDPOINT)
        );
        for (Map<String, String> selection : selections) {
            FakeDocker docker = new FakeDocker(UNIX_ENDPOINT);
            docker.verify(LINUX, selection);
            Invocation discovery = docker.invocations.get(1);
            assertEquals(List.of("docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"), discovery.command());
            selection.forEach((name, value) -> assertEquals(value, discovery.environment().get(name)));
            assertEquals(1, docker.invocations.stream().filter(call -> call.command().contains("context")).count());
            docker.assertPinned("docker", UNIX_ENDPOINT);
        }
    }

    @Test
    void respectsCliReportedHostOverrideEvenWithLocalExplicitContext() {
        FakeDocker docker = new FakeDocker("tcp://localhost:2375");
        docker.assertFailure(
            DockerPrerequisites.Problem.ENDPOINT_INCOMPATIBLE,
            WINDOWS,
            Map.of("DOCKER_CONTEXT", "desktop-linux", "DOCKER_HOST", "tcp://localhost:2375")
        );
        assertEquals(2, docker.invocations.size());
    }

    @ParameterizedTest
    @ValueSource(strings = { DESKTOP_PIPE, "npipe:////./pipe/docker_engine" })
    void pinsLocalDesktopAndDefaultPipesAndSanitizesEveryChildEnvironment(String pipe) throws Exception {
        FakeDocker docker = new FakeDocker(pipe);
        DockerPrerequisites.VerifiedDocker verified = docker.verify(
            WINDOWS,
            Map.of(
                "Path",
                "inherited",
                "DOCKER_CONFIG",
                "settings",
                "DOCKER_CONTEXT",
                "desktop-linux",
                "DOCKER_TLS_VERIFY",
                "1",
                "DOCKER_API_VERSION",
                "1.12",
                "DOCKER_CERT_PATH",
                "certs",
                "compose_env_files",
                "unexpected.env",
                "COMPOSE_PROJECT_NAME",
                "other",
                "VAULT_JWT_SECRET",
                "inherited-secret"
            )
        );

        assertEquals("29.9.3", verified.engineVersion());
        assertEquals("5.7.0", verified.composeVersion());
        Map<String, String> expected = Map.of("Path", "inherited", "DOCKER_CONFIG", "settings", "COMPOSE_DISABLE_ENV_FILE", "1");
        assertEquals("desktop-linux", docker.invocations.get(1).environment().get("DOCKER_CONTEXT"));
        assertEquals("1", docker.invocations.get(1).environment().get("DOCKER_TLS_VERIFY"));
        assertEquals("certs", docker.invocations.get(1).environment().get("DOCKER_CERT_PATH"));
        docker.invocations.stream().skip(2).forEach(call -> assertEquals(expected, call.environment()));
        verified.execution().runCompose(List.of("ps"), DIRECTORY, Map.of("VAULT_JWT_SECRET", "per-command-secret"), Duration.ofSeconds(2));
        verified.execution().runCompose(List.of("ps"), DIRECTORY, Map.of(), Duration.ofSeconds(2));
        docker.assertPinned("docker.exe", pipe);
        assertEquals("per-command-secret", docker.invocations.reversed().get(1).environment().get("VAULT_JWT_SECRET"));
        assertEquals(expected, docker.invocations.getLast().environment());
        assertThrows(IllegalArgumentException.class, () ->
            verified.execution().runCompose(List.of("ps"), DIRECTORY, Map.of("DOCKER_HOST", "other"), Duration.ofSeconds(2))
        );
    }

    @ParameterizedTest
    @ValueSource(
        strings = {
            "tcp://localhost:2375",
            "tcp://remote:2376",
            "ssh://example.invalid",
            "unix://server/var/run/docker.sock",
            "unix:////server/var/run/docker.sock",
            "unix:///var/run/docker.sock ",
            "unix:///one\nunix:///two",
            "npipe:////./pipe/docker_engine",
            "unix://",
            "<no value>",
            "",
        }
    )
    void rejectsNonLocalOrAmbiguousLinuxEndpointsBeforeConnecting(String endpoint) {
        FakeDocker docker = new FakeDocker(endpoint);
        docker.assertFailure(DockerPrerequisites.Problem.ENDPOINT_INCOMPATIBLE, LINUX, Map.of());
        assertEquals(2, docker.invocations.size());
    }

    @ParameterizedTest
    @ValueSource(strings = { "npipe:////remote/pipe/docker_engine", "npipe:////./pipe/../other", UNIX_ENDPOINT, "tcp://127.0.0.1:2375" })
    void rejectsIncompatibleWindowsEndpoints(String endpoint) {
        FakeDocker docker = new FakeDocker(endpoint);
        docker.assertFailure(DockerPrerequisites.Problem.ENDPOINT_INCOMPATIBLE, WINDOWS, Map.of());
        assertEquals(2, docker.invocations.size());
    }

    @Test
    void distinguishesMissingClientUnreachableEngineAndMissingCompose() {
        assertCommandFailure("--version", failure(ProcessRunner.Status.START_FAILED), DockerPrerequisites.Problem.CLIENT_UNAVAILABLE);
        assertCommandFailure("version", failure(ProcessRunner.Status.NON_ZERO_EXIT), DockerPrerequisites.Problem.ENGINE_UNAVAILABLE);
        assertCommandFailure("version", success(""), DockerPrerequisites.Problem.ENGINE_UNAVAILABLE);
        assertCommandFailure("--short", failure(ProcessRunner.Status.NON_ZERO_EXIT), DockerPrerequisites.Problem.COMPOSE_UNAVAILABLE);
        assertCommandFailure("--short", success("1.29.2"), DockerPrerequisites.Problem.COMPOSE_UNAVAILABLE);
        assertCommandFailure("context", failure(ProcessRunner.Status.NON_ZERO_EXIT), DockerPrerequisites.Problem.ENDPOINT_INCOMPATIBLE);
        assertCommandFailure("version", failure(ProcessRunner.Status.TIMED_OUT), DockerPrerequisites.Problem.TIMED_OUT);
        assertCommandFailure("version", failure(ProcessRunner.Status.INTERRUPTED), DockerPrerequisites.Problem.INTERRUPTED);
    }

    @Test
    void requiresEngine28AndDistinguishesMalformedOutput() throws Exception {
        assertCommandFailure("version", success("27.99.0"), DockerPrerequisites.Problem.ENGINE_VERSION_UNSUPPORTED);
        assertCommandFailure("version", success("28.0.0-rc.1"), DockerPrerequisites.Problem.ENGINE_VERSION_UNSUPPORTED);
        assertCommandFailure("version", success("not-a-version"), DockerPrerequisites.Problem.INVALID_OUTPUT);
        assertCommandFailure("--short", success("not-a-version"), DockerPrerequisites.Problem.INVALID_OUTPUT);
        FakeDocker docker = new FakeDocker(UNIX_ENDPOINT);
        docker.override = call -> call.command().contains("version") && !call.command().contains("compose") ? success("28.0") : null;
        assertEquals("28.0", docker.verify(LINUX, Map.of()).engineVersion());
    }

    @ParameterizedTest
    @ValueSource(strings = { "--wait ", "--wait-timeout ", "--no-build ", "--pull ", "\"never\"" })
    void requiresEveryComposeFeature(String missing) {
        assertCommandFailure("--help", success(HELP.replace(missing, "")), DockerPrerequisites.Problem.COMPOSE_FEATURE_UNAVAILABLE);
    }

    @Test
    void missingImageIsBasedOnSuccessfulLocalLookup() {
        for (String image : List.of("vaultapp:latest", "postgres:16.4")) {
            FakeDocker docker = new FakeDocker(UNIX_ENDPOINT);
            docker.override = call -> call.command().contains("reference=" + image) ? success("") : null;
            assertEquals(image, docker.assertFailure(DockerPrerequisites.Problem.IMAGE_MISSING, LINUX, Map.of()).missingImage());
        }
        assertCommandFailure("ls", failure(ProcessRunner.Status.NON_ZERO_EXIT), DockerPrerequisites.Problem.ENGINE_UNAVAILABLE);
        assertCommandFailure("ls", success("unexpected:tag"), DockerPrerequisites.Problem.INVALID_OUTPUT);
    }

    @Test
    void refusesTruncatedAndIncompleteOutputsAndRedactsDiagnostics() {
        for (String command : List.of("context", "version", "--short", "--help", "ls")) {
            for (ProcessRunner.Output bad : List.of(
                new ProcessRunner.Output("sensitive-output", true, true),
                new ProcessRunner.Output("sensitive-output", false, false)
            )) {
                assertCommandFailure(command, result(ProcessRunner.Status.SUCCESS, bad), DockerPrerequisites.Problem.INVALID_OUTPUT);
            }
        }
        FakeDocker docker = new FakeDocker(UNIX_ENDPOINT);
        docker.override = call -> call.command().contains("context") ? success("ssh://sensitive-host") : null;
        DockerPrerequisites.Failure failure = docker.assertFailure(
            DockerPrerequisites.Problem.ENDPOINT_INCOMPATIBLE,
            LINUX,
            Map.of("DOCKER_HOST", "sensitive-host", "VAULT_POSTGRES_PASSWORD", "sensitive-password")
        );
        assertFalse(failure.toString().contains("sensitive"));
        assertEquals(0, failure.getSuppressed().length);
    }

    private static void assertCommandFailure(String argument, ProcessRunner.Result result, DockerPrerequisites.Problem problem) {
        FakeDocker docker = new FakeDocker(UNIX_ENDPOINT);
        docker.override = call -> call.command().contains(argument) ? result : null;
        docker.assertFailure(problem, LINUX, Map.of());
    }

    private static ProcessRunner.Result failure(ProcessRunner.Status status) {
        return result(status, new ProcessRunner.Output("sensitive-failure", false, true));
    }

    private static ProcessRunner.Result success(String value) {
        return result(ProcessRunner.Status.SUCCESS, new ProcessRunner.Output(value, false, true));
    }

    private static ProcessRunner.Result result(ProcessRunner.Status status, ProcessRunner.Output stdout) {
        return new ProcessRunner.Result(status, OptionalInt.empty(), stdout, new ProcessRunner.Output("sensitive-stderr", false, true));
    }

    private record Invocation(List<String> command, Map<String, String> environment) {}

    private static final class FakeDocker {

        private final List<Invocation> invocations = new ArrayList<>();
        private final String endpoint;
        private Function<Invocation, ProcessRunner.Result> override = invocation -> null;

        private FakeDocker(String endpoint) {
            this.endpoint = endpoint;
        }

        private DockerPrerequisites.VerifiedDocker verify(DockerPrerequisites.Platform platform, Map<String, String> environment)
            throws DockerPrerequisites.Failure {
            return new DockerPrerequisites(this::run, platform).verify(DIRECTORY, environment);
        }

        private DockerPrerequisites.Failure assertFailure(
            DockerPrerequisites.Problem problem,
            DockerPrerequisites.Platform platform,
            Map<String, String> environment
        ) {
            DockerPrerequisites.Failure failure = assertThrows(DockerPrerequisites.Failure.class, () -> verify(platform, environment));
            assertEquals(problem, failure.problem());
            assertFalse(failure.toString().contains("sensitive"));
            return failure;
        }

        private void assertPinned(String executable, String expected) {
            assertTrue(invocations.size() > 2);
            invocations
                .stream()
                .skip(2)
                .forEach(call -> {
                    assertEquals(List.of(executable, "--host", expected), call.command().subList(0, 3));
                    assertFalse(call.environment().containsKey("DOCKER_HOST"));
                    assertFalse(call.environment().containsKey("DOCKER_CONTEXT"));
                });
        }

        private ProcessRunner.Result run(List<String> command, Path directory, Map<String, String> environment, Duration timeout) {
            Invocation invocation = new Invocation(List.copyOf(command), Map.copyOf(environment));
            invocations.add(invocation);
            ProcessRunner.Result response = override.apply(invocation);
            if (response != null) {
                return response;
            }
            if (command.contains("--version")) {
                return success("Docker version 29.9.3");
            }
            if (command.contains("context")) {
                return success(endpoint + "\r\n");
            }
            if (command.contains("--short")) {
                return success("5.7.0");
            }
            if (command.contains("--help")) {
                return success(HELP);
            }
            if (command.contains("version")) {
                return success("29.9.3");
            }
            if (command.contains("ps")) {
                return success("");
            }
            return success(command.stream().filter(argument -> argument.startsWith("reference=")).findFirst().orElseThrow().substring(10));
        }
    }
}
