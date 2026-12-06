package com.syht.vaultapp.launcher;

import java.io.IOException;
import java.net.URI;

final class LauncherStartup {

    private final DockerPrerequisites prerequisites;
    private final Readiness readiness;

    LauncherStartup() {
        this(new DockerPrerequisites(), port -> new ReadinessProbe().awaitReady(port));
    }

    LauncherStartup(DockerPrerequisites prerequisites, Readiness readiness) {
        this.prerequisites = prerequisites;
        this.readiness = readiness;
    }

    Session start(RunOptions options) throws Failure {
        return start(options, () -> {});
    }

    Session start(RunOptions options, Runnable beforeRollback) throws Failure {
        InstallationConfig installation;
        try {
            installation = options.composeFile() == null
                ? InstallationConfig.load(options.installationDirectory())
                : InstallationConfig.init(options.installationDirectory(), options.composeFile());
        } catch (IOException | RuntimeException ex) {
            throw Stage.CONFIGURATION.failure(null);
        }

        InstallationLock lock;
        try {
            lock = installation.acquireLock();
        } catch (IOException | RuntimeException ex) {
            throw Stage.LOCK.failure(null);
        }

        DockerCompose compose = null;
        boolean started = false;
        Stage stage = Stage.PREREQUISITES;
        try {
            checkInterrupted();
            var docker = prerequisites.verify(installation.installationDirectory());
            stage = Stage.STARTUP;
            compose = new DockerCompose(docker, installation);
            compose.start(beforeRollback);
            started = true;
            stage = Stage.PORT;
            checkInterrupted();
            int port = compose.discoverAppPort();
            stage = Stage.READINESS;
            if (!readiness.awaitReady(port)) {
                throw stage.failure(null);
            }
            checkInterrupted();
            return new Session(URI.create("http://127.0.0.1:" + port + "/"), compose, lock);
        } catch (DockerPrerequisites.Failure ex) {
            throw abort(stage.failure(ex.problem().name()), null, lock, beforeRollback);
        } catch (DockerCompose.Failure ex) {
            if (ex.problem() == DockerCompose.Problem.INVALID_CONFIGURATION) {
                stage = Stage.COMPOSE_CONFIGURATION;
            }
            throw abort(composeFailure(stage, ex), started ? compose : null, lock, beforeRollback);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw abort(stage.failure("The operation was interrupted."), started ? compose : null, lock, beforeRollback);
        } catch (Failure ex) {
            throw abort(ex, started ? compose : null, lock, beforeRollback);
        } catch (RuntimeException ex) {
            throw abort(stage.failure(null), started ? compose : null, lock, beforeRollback);
        } catch (Error error) {
            throw abort(error, started ? compose : null, lock, beforeRollback);
        }
    }

    private static void checkInterrupted() throws InterruptedException {
        if (Thread.currentThread().isInterrupted()) {
            throw new InterruptedException();
        }
    }

    private static <T extends Throwable> T abort(T failure, DockerCompose startedCompose, InstallationLock lock, Runnable beforeRollback)
        throws Failure {
        try {
            if (startedCompose != null) {
                beforeRollback.run();
                stop(startedCompose);
            }
        } catch (Failure stopFailure) {
            failure.addSuppressed(stopFailure);
        } finally {
            release(lock, failure);
        }
        return failure;
    }

    private static void stop(DockerCompose compose) throws Failure {
        // The known started project can be stopped after a cancelled read-only check.
        // Restore the original interruption even if the bounded stop itself fails.
        boolean interrupted = Thread.interrupted();
        try {
            compose.stop();
        } catch (DockerCompose.Failure ex) {
            throw composeFailure(Stage.STOP, ex);
        } catch (RuntimeException ex) {
            throw Stage.STOP.failure("The Docker state may be uncertain.");
        } finally {
            if (interrupted) {
                Thread.currentThread().interrupt();
            }
        }
    }

    private static void release(InstallationLock lock, Throwable primary) throws Failure {
        try {
            lock.close();
        } catch (IOException | RuntimeException ex) {
            Failure failure = Stage.LOCK.failure("The installation lock could not be released.");
            if (primary == null) {
                throw failure;
            }
            primary.addSuppressed(failure);
        }
    }

    private static Failure composeFailure(Stage stage, DockerCompose.Failure ex) {
        // Compose failures contain only a problem code and optional safe project recovery guidance.
        Failure failure = stage.failure(ex.getMessage());
        for (Throwable suppressed : ex.getSuppressed()) {
            if (suppressed instanceof DockerCompose.Failure cleanupFailure) {
                failure.addSuppressed(Stage.STOP.failure(cleanupFailure.getMessage()));
            }
        }
        return failure;
    }

    @FunctionalInterface
    interface Readiness {
        boolean awaitReady(int port) throws InterruptedException;
    }

    enum Stage {
        CONFIGURATION("Could not initialize or load the installation. Use --init only for a new installation."),
        LOCK("Could not access the installation lock."),
        PREREQUISITES("Docker prerequisites could not be verified."),
        COMPOSE_CONFIGURATION("The Compose configuration could not be validated."),
        STARTUP("Could not start the Compose project."),
        PORT("Could not discover the local application port."),
        READINESS("The application did not become ready."),
        STOP("Could not stop the Compose project.");

        private final String message;

        Stage(String message) {
            this.message = message;
        }

        Failure failure(String detail) {
            return new Failure(this, detail == null ? message : message + " " + detail);
        }
    }

    static final class Failure extends Exception {

        private final Stage stage;

        private Failure(Stage stage, String message) {
            super(message);
            this.stage = stage;
        }

        Stage stage() {
            return stage;
        }
    }

    static final class Session implements AutoCloseable {

        private final URI url;
        private final DockerCompose compose;
        private final InstallationLock lock;
        private boolean closed;

        private Session(URI url, DockerCompose compose, InstallationLock lock) {
            this.url = url;
            this.compose = compose;
            this.lock = lock;
        }

        URI url() {
            return url;
        }

        @Override
        public synchronized void close() throws Failure {
            if (closed) {
                return;
            }
            closed = true;
            Throwable primary = null;
            try {
                stop(compose);
            } catch (Failure | Error ex) {
                primary = ex;
                throw ex;
            } finally {
                release(lock, primary);
            }
        }
    }
}
