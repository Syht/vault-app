package com.syht.vaultapp.launcher;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Manages one launch session. The caller must hold the C2 lock for this installation
 * throughout each call and keep it across start and stop to reserve the project.
 */
final class DockerCompose {

    private static final Duration CHECK_TIMEOUT = Duration.ofSeconds(15);
    // Allow one full Compose wait window plus 30 seconds for setup and CLI exit.
    // This overall cap also applies when Compose gives separate windows to multiple waits.
    private static final Duration UP_TIMEOUT = Duration.ofSeconds(330);
    private static final Duration DOWN_TIMEOUT = Duration.ofSeconds(45);
    private static final Pattern CONTAINER_ID = Pattern.compile("[0-9a-f]{12}(?:[0-9a-f]{52})?");
    private static final Pattern APP_PORT = Pattern.compile("127\\.0\\.0\\.1:([0-9]{1,5})(?:\\r?\\n)?");
    private static final String APP_PORT_BINDINGS =
        "{{$first := true}}{{range $port, $bindings := .NetworkSettings.Ports}}{{range $binding := $bindings}}" +
        "{{if $first}}{{$first = false}}{{else}}{{println}}{{end}}{{$port}} {{$binding.HostIp}}:{{$binding.HostPort}}{{end}}{{end}}";

    private final DockerPrerequisites.Execution execution;
    private final InstallationConfig installation;
    private final String project;
    private final List<String> composeScope;
    private State state = State.IDLE;

    DockerCompose(DockerPrerequisites.VerifiedDocker docker, InstallationConfig installation) {
        this.execution = docker.execution();
        this.installation = installation;
        this.project = installation.composeProjectName();
        this.composeScope = List.of("--file", installation.composeFile().toString(), "--project-name", project);
    }

    synchronized void start() throws Failure {
        start(() -> {});
    }

    synchronized void start(Runnable beforeRollback) throws Failure {
        if (state == State.UNCERTAIN) {
            throw failure(Problem.START_UNCERTAIN, true);
        }
        if (state == State.STARTED) {
            throw failure(Problem.PROJECT_PREEXISTING, false);
        }

        requireSuccess(compose(CHECK_TIMEOUT, "config", "--quiet"), Problem.INVALID_CONFIGURATION);
        var imageList = compose(CHECK_TIMEOUT, "config", "--images");
        requireSuccess(imageList, Problem.INVALID_CONFIGURATION);
        List<String> images = lines(imageList.stdout(), Problem.INVALID_CONFIGURATION);
        if (images.size() != DockerPrerequisites.REQUIRED_IMAGES.size() || !images.containsAll(DockerPrerequisites.REQUIRED_IMAGES)) {
            throw failure(Problem.INVALID_CONFIGURATION, false);
        }
        if (hasProjectContainers()) {
            throw failure(Problem.PROJECT_PREEXISTING, true);
        }

        var result = compose(UP_TIMEOUT, "up", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "300");
        switch (result.status()) {
            case SUCCESS -> state = State.STARTED;
            case START_FAILED -> throw failure(Problem.START_FAILED, false);
            case TIMED_OUT, INTERRUPTED -> {
                state = State.UNCERTAIN;
                throw failure(Problem.START_UNCERTAIN, true);
            }
            case NON_ZERO_EXIT -> handleFailedStart(result, beforeRollback);
        }
    }

    synchronized void stop() throws Failure {
        if (state == State.UNCERTAIN) {
            throw failure(Problem.STOP_UNCERTAIN, true);
        }
        if (state == State.STARTED) {
            down();
        }
    }

    synchronized int discoverAppPort() throws Failure {
        if (state != State.STARTED) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        var result = compose(CHECK_TIMEOUT, "port", "app", "8080");
        requireSuccess(result, Problem.PORT_DISCOVERY_FAILED);
        int port = parseAppPort(result.stdout());

        // Compose port can report only the first binding. Require one app
        // container and confirm all its actual TCP bindings for port 8080.
        var app = compose(CHECK_TIMEOUT, "ps", "--all", "--quiet", "app");
        requireSuccess(app, Problem.PORT_DISCOVERY_FAILED);
        List<String> ids = lines(app.stdout(), Problem.PORT_DISCOVERY_FAILED);
        if (ids.size() != 1 || !CONTAINER_ID.matcher(ids.getFirst()).matches()) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        var bindings = execution.run(
            List.of("container", "inspect", "--format", APP_PORT_BINDINGS, ids.getFirst()),
            installation.installationDirectory(),
            CHECK_TIMEOUT
        );
        requireSuccess(bindings, Problem.PORT_DISCOVERY_FAILED);
        List<String> bindingLines = lines(bindings.stdout(), Problem.PORT_DISCOVERY_FAILED);
        if (bindingLines.stream().anyMatch(line -> !line.matches("[0-9]+/(?:tcp|udp|sctp) [^\\s]+"))) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        List<String> matching = bindingLines
            .stream()
            .filter(line -> line.startsWith("8080/tcp "))
            .map(line -> line.substring("8080/tcp ".length()))
            .toList();
        if (matching.size() != 1 || parseAppPort(new ProcessRunner.Output(matching.getFirst(), false, true)) != port) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        return port;
    }

    private int parseAppPort(ProcessRunner.Output output) throws Failure {
        var address = APP_PORT.matcher(output.text());
        if (!readable(output) || !address.matches()) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        int port = Integer.parseInt(address.group(1));
        if (port < 1 || port > 65535) {
            throw failure(Problem.PORT_DISCOVERY_FAILED, false);
        }
        return port;
    }

    private void handleFailedStart(ProcessRunner.Result result, Runnable beforeRollback) throws Failure {
        state = State.UNCERTAIN;
        if (!isTerminalHealthFailure(result)) {
            // A generic CLI failure may have lost contact with an operation still running in Docker.
            throw failure(Problem.START_FAILED, true);
        }
        // A terminal Compose health failure ends its wait. The exact project had no
        // containers beforehand, and the installation lock is still held.
        beforeRollback.run();
        boolean interrupted = Thread.interrupted();
        try {
            if (hasProjectContainers()) {
                down();
            } else {
                state = State.IDLE;
            }
        } catch (Failure cleanupFailure) {
            var failure = failure(Problem.SERVICE_NOT_HEALTHY, true);
            failure.addSuppressed(cleanupFailure);
            throw failure;
        } finally {
            if (interrupted) {
                Thread.currentThread().interrupt();
            }
        }
        throw failure(Problem.SERVICE_NOT_HEALTHY, false);
    }

    private boolean isTerminalHealthFailure(ProcessRunner.Result result) {
        // Recognize only known terminal diagnostics, never emit their raw content.
        if (result.exitCode().orElse(-1) != 1 || !readable(result.stderr())) {
            return false;
        }
        String terminalLine = result.stderr().text().stripTrailing().lines().reduce((previous, last) -> last).orElse("");
        return (
            terminalLine.equals("application not healthy after 5m0s") ||
            terminalLine.matches("(?:dependency failed to start: )?container " + Pattern.quote(project) + "-[a-zA-Z0-9_-]+ is unhealthy")
        );
    }

    private void down() throws Failure {
        switch (compose(DOWN_TIMEOUT, "down", "--timeout", "20").status()) {
            case SUCCESS -> state = State.IDLE;
            case TIMED_OUT, INTERRUPTED -> {
                state = State.UNCERTAIN;
                throw failure(Problem.STOP_UNCERTAIN, true);
            }
            case NON_ZERO_EXIT -> {
                state = State.UNCERTAIN;
                throw failure(Problem.STOP_FAILED, true);
            }
            case START_FAILED -> throw failure(Problem.STOP_FAILED, true);
        }
    }

    private boolean hasProjectContainers() throws Failure {
        var result = execution.run(
            List.of("container", "ls", "--all", "--quiet", "--filter", "label=com.docker.compose.project=" + project),
            installation.installationDirectory(),
            CHECK_TIMEOUT
        );
        requireSuccess(result, Problem.PROJECT_CHECK_FAILED);
        List<String> ids = lines(result.stdout(), Problem.PROJECT_CHECK_FAILED);
        if (ids.stream().anyMatch(id -> !CONTAINER_ID.matcher(id).matches())) {
            throw failure(Problem.PROJECT_CHECK_FAILED, false);
        }
        return !ids.isEmpty();
    }

    private ProcessRunner.Result compose(Duration timeout, String... arguments) {
        var scoped = new ArrayList<>(composeScope);
        scoped.addAll(List.of(arguments));
        return execution.runCompose(
            scoped,
            installation.installationDirectory(),
            Map.of(
                "VAULT_POSTGRES_DB",
                installation.postgresDatabase(),
                "VAULT_POSTGRES_USER",
                installation.postgresUser(),
                "VAULT_POSTGRES_PASSWORD",
                installation.postgresPassword(),
                "VAULT_JWT_SECRET",
                installation.jwtSecret()
            ),
            timeout
        );
    }

    private void requireSuccess(ProcessRunner.Result result, Problem problem) throws Failure {
        switch (result.status()) {
            case SUCCESS -> {}
            case TIMED_OUT -> throw failure(Problem.CHECK_TIMED_OUT, false);
            case INTERRUPTED -> throw failure(Problem.CHECK_INTERRUPTED, false);
            case NON_ZERO_EXIT, START_FAILED -> throw failure(problem, false);
        }
    }

    private List<String> lines(ProcessRunner.Output output, Problem problem) throws Failure {
        if (!readable(output)) {
            throw failure(problem, false);
        }
        return output.text().lines().toList();
    }

    private static boolean readable(ProcessRunner.Output output) {
        return output.complete() && !output.truncated();
    }

    private Failure failure(Problem problem, boolean recoveryNeeded) {
        return new Failure(problem, recoveryNeeded ? project : null);
    }

    private enum State {
        IDLE,
        STARTED,
        UNCERTAIN,
    }

    enum Problem {
        INVALID_CONFIGURATION,
        PROJECT_PREEXISTING,
        PROJECT_CHECK_FAILED,
        CHECK_TIMED_OUT,
        CHECK_INTERRUPTED,
        START_FAILED,
        SERVICE_NOT_HEALTHY,
        START_UNCERTAIN,
        STOP_FAILED,
        STOP_UNCERTAIN,
        PORT_DISCOVERY_FAILED,
    }

    static final class Failure extends Exception {

        private final Problem problem;

        private Failure(Problem problem, String recoveryProject) {
            super(
                recoveryProject == null
                    ? problem.name()
                    : problem.name() +
                    ". Wait until any previous operation has finished. Inspect containers for project " +
                    recoveryProject +
                    " on the verified Docker endpoint using the com.docker.compose.project label. " +
                    "If they belong to this installation, use Compose down --timeout 20 with the same endpoint, project name, " +
                    "Compose file and private installation environment. Keep the volumes and images."
            );
            this.problem = problem;
        }

        Problem problem() {
            return problem;
        }
    }
}
