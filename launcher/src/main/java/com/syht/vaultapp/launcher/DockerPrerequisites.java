package com.syht.vaultapp.launcher;

import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class DockerPrerequisites {

    private static final Duration CHECK_TIMEOUT = Duration.ofSeconds(15);
    private static final Pattern UNIX_SOCKET = Pattern.compile("unix:///(?!/)[^\\p{Cntrl}?#\\\\]+");
    private static final Pattern WINDOWS_PIPE = Pattern.compile("npipe:////\\./pipe/[a-zA-Z0-9._-]+");
    private static final Pattern VERSION = Pattern.compile(
        "v?([0-9]{1,9})\\.([0-9]{1,9})(?:\\.([0-9]{1,9}))?(-[a-zA-Z0-9.-]+)?(?:\\+[a-zA-Z0-9.-]+)?"
    );
    private static final Pattern PULL_OPTION = Pattern.compile("(?m)^\\h+--pull\\h+[^\\r\\n]*(?:\\R\\h++(?!-)[^\\r\\n]*)*");
    private static final Pattern NEVER_POLICY = Pattern.compile("\\bnever\\b");
    private static final List<String> REQUIRED_IMAGES = List.of("vaultapp:latest", "postgres:16.4");
    private static final Set<String> DISCOVERY_VARIABLES = Set.of(
        "DOCKER_CONTEXT",
        "DOCKER_HOST",
        "DOCKER_TLS",
        "DOCKER_TLS_VERIFY",
        "DOCKER_CERT_PATH"
    );
    private static final Set<String> INSTALLATION_VARIABLES = Set.of(
        "VAULT_POSTGRES_DB",
        "VAULT_POSTGRES_USER",
        "VAULT_POSTGRES_PASSWORD",
        "VAULT_JWT_SECRET"
    );

    private final CommandRunner runner;
    private final Platform platform;

    DockerPrerequisites() {
        this(new ProcessRunner(64 * 1024)::run, Platform.current());
    }

    DockerPrerequisites(CommandRunner runner, Platform platform) {
        this.runner = runner;
        this.platform = platform;
    }

    VerifiedDocker verify(Path directory) throws Failure {
        return verify(directory, System.getenv());
    }

    VerifiedDocker verify(Path directory, Map<String, String> inherited) throws Failure {
        String executable = platform == Platform.WINDOWS ? "docker.exe" : "docker";
        Map<String, String> environment = new HashMap<>();
        Map<String, String> selectors = new HashMap<>();
        inherited.forEach((name, value) -> {
            String canonical = name.toUpperCase(Locale.ROOT);
            if (DISCOVERY_VARIABLES.contains(canonical)) {
                selectors.put(name, value);
            } else if (
                !canonical.startsWith("COMPOSE_") &&
                !canonical.startsWith("VAULT_") &&
                (!canonical.startsWith("DOCKER_") || canonical.equals("DOCKER_CONFIG"))
            ) {
                environment.put(name, value);
            }
        });
        environment.put("COMPOSE_DISABLE_ENV_FILE", "1");
        requireSuccess(runner.run(List.of(executable, "--version"), directory, environment, CHECK_TIMEOUT), Problem.CLIENT_UNAVAILABLE);

        // Inspect without a context argument so the installed CLI applies its actual selection rules.
        // Context inspection reads CLI metadata and does not connect to the selected daemon.
        // TLS settings may change the default endpoint, so they apply during discovery only.
        Map<String, String> discovery = new HashMap<>(environment);
        discovery.putAll(selectors);
        String endpoint = output(
            runner.run(
                List.of(executable, "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
                directory,
                discovery,
                CHECK_TIMEOUT
            ),
            Problem.ENDPOINT_INCOMPATIBLE
        ).replaceFirst("\\r?\\n\\z", "");
        if (!endpoint.equals(endpoint.strip()) || !platform.accepts(endpoint)) {
            throw new Failure(Problem.ENDPOINT_INCOMPATIBLE);
        }

        Execution execution = new Execution(runner, executable, endpoint, environment);
        String serverVersion = output(
            execution.run(List.of("version", "--format", "{{if .Server}}{{.Server.Version}}{{end}}"), directory, CHECK_TIMEOUT),
            Problem.ENGINE_UNAVAILABLE
        ).strip();
        Matcher engine = VERSION.matcher(serverVersion);
        if (!engine.matches()) {
            throw new Failure(serverVersion.isEmpty() ? Problem.ENGINE_UNAVAILABLE : Problem.INVALID_OUTPUT);
        }
        int major = Integer.parseInt(engine.group(1));
        if (
            major < 28 ||
            (major == 28 &&
                Integer.parseInt(engine.group(2)) == 0 &&
                (engine.group(3) == null || Integer.parseInt(engine.group(3)) == 0) &&
                engine.group(4) != null)
        ) {
            throw new Failure(Problem.ENGINE_VERSION_UNSUPPORTED);
        }

        String composeVersion = output(
            execution.run(List.of("compose", "version", "--short"), directory, CHECK_TIMEOUT),
            Problem.COMPOSE_UNAVAILABLE
        ).strip();
        Matcher compose = VERSION.matcher(composeVersion);
        if (!compose.matches()) {
            throw new Failure(Problem.INVALID_OUTPUT);
        }
        if (Integer.parseInt(compose.group(1)) < 2) {
            throw new Failure(Problem.COMPOSE_UNAVAILABLE);
        }
        String help = output(
            execution.run(List.of("compose", "up", "--help"), directory, CHECK_TIMEOUT),
            Problem.COMPOSE_FEATURE_UNAVAILABLE
        );
        if (
            !hasOption(help, "--wait") ||
            !hasOption(help, "--wait-timeout") ||
            !hasOption(help, "--no-build") ||
            !PULL_OPTION.matcher(help).results().anyMatch(option -> NEVER_POLICY.matcher(option.group()).find())
        ) {
            throw new Failure(Problem.COMPOSE_FEATURE_UNAVAILABLE);
        }

        for (String image : REQUIRED_IMAGES) {
            String tags = output(
                execution.run(
                    List.of("image", "ls", "--filter", "reference=" + image, "--format", "{{.Repository}}:{{.Tag}}"),
                    directory,
                    CHECK_TIMEOUT
                ),
                Problem.ENGINE_UNAVAILABLE
            ).strip();
            if (tags.isEmpty()) {
                throw new Failure(Problem.IMAGE_MISSING, image);
            }
            if (!tags.lines().allMatch(image::equals)) {
                throw new Failure(Problem.INVALID_OUTPUT);
            }
        }
        return new VerifiedDocker(execution, serverVersion, composeVersion);
    }

    private static boolean hasOption(String help, String option) {
        return Pattern.compile("(?m)^\\h+(?:-[a-zA-Z],\\h+)?" + option + "(?:\\h|$)").matcher(help).find();
    }

    private static String output(ProcessRunner.Result result, Problem failure) throws Failure {
        requireSuccess(result, failure);
        ProcessRunner.Output output = result.stdout();
        if (!output.complete() || output.truncated()) {
            throw new Failure(Problem.INVALID_OUTPUT);
        }
        return output.text();
    }

    private static void requireSuccess(ProcessRunner.Result result, Problem failure) throws Failure {
        switch (result.status()) {
            case SUCCESS -> {}
            case INTERRUPTED -> throw new Failure(Problem.INTERRUPTED);
            case TIMED_OUT -> throw new Failure(Problem.TIMED_OUT);
            case START_FAILED -> throw new Failure(Problem.CLIENT_UNAVAILABLE);
            case NON_ZERO_EXIT -> throw new Failure(failure);
        }
    }

    @FunctionalInterface
    interface CommandRunner {
        ProcessRunner.Result run(List<String> command, Path directory, Map<String, String> environment, Duration timeout);
    }

    enum Platform {
        LINUX,
        WINDOWS,
        OTHER;

        static Platform current() {
            String name = System.getProperty("os.name").toLowerCase(Locale.ROOT);
            if (name.startsWith("windows")) {
                return WINDOWS;
            }
            return name.equals("linux") ? LINUX : OTHER;
        }

        boolean accepts(String endpoint) {
            return switch (this) {
                case LINUX -> UNIX_SOCKET.matcher(endpoint).matches();
                case WINDOWS -> WINDOWS_PIPE.matcher(endpoint).matches();
                case OTHER -> false;
            };
        }
    }

    enum Problem {
        CLIENT_UNAVAILABLE,
        ENDPOINT_INCOMPATIBLE,
        ENGINE_UNAVAILABLE,
        ENGINE_VERSION_UNSUPPORTED,
        COMPOSE_UNAVAILABLE,
        COMPOSE_FEATURE_UNAVAILABLE,
        IMAGE_MISSING,
        INVALID_OUTPUT,
        INTERRUPTED,
        TIMED_OUT,
    }

    static final class Failure extends Exception {

        private final Problem problem;
        private final String missingImage;

        private Failure(Problem problem) {
            this(problem, null);
        }

        private Failure(Problem problem, String missingImage) {
            super(problem.name());
            this.problem = problem;
            this.missingImage = missingImage;
        }

        Problem problem() {
            return problem;
        }

        String missingImage() {
            return missingImage;
        }
    }

    record VerifiedDocker(Execution execution, String engineVersion, String composeVersion) {}

    static final class Execution {

        private final CommandRunner runner;
        private final List<String> commandPrefix;
        private final Map<String, String> environment;

        private Execution(CommandRunner runner, String executable, String endpoint, Map<String, String> environment) {
            this.runner = runner;
            this.commandPrefix = List.of(executable, "--host", endpoint);
            this.environment = Map.copyOf(environment);
        }

        private ProcessRunner.Result run(List<String> arguments, Path directory, Duration timeout) {
            return run(arguments, directory, environment, timeout);
        }

        ProcessRunner.Result runCompose(
            List<String> arguments,
            Path directory,
            Map<String, String> installationEnvironment,
            Duration timeout
        ) {
            if (!INSTALLATION_VARIABLES.containsAll(installationEnvironment.keySet())) {
                throw new IllegalArgumentException("Only Vault installation variables may be added to the Compose environment.");
            }
            Map<String, String> composeEnvironment = new HashMap<>(environment);
            composeEnvironment.putAll(installationEnvironment);
            List<String> composeArguments = new ArrayList<>();
            composeArguments.add("compose");
            composeArguments.addAll(arguments);
            return run(composeArguments, directory, composeEnvironment, timeout);
        }

        private ProcessRunner.Result run(List<String> arguments, Path directory, Map<String, String> childEnvironment, Duration timeout) {
            List<String> command = new ArrayList<>(commandPrefix);
            command.addAll(arguments);
            return runner.run(command, directory, childEnvironment, timeout);
        }
    }
}
