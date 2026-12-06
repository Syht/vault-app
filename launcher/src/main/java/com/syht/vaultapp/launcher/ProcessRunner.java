package com.syht.vaultapp.launcher;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

final class ProcessRunner {

    private static final long POLL_NANOS = TimeUnit.MILLISECONDS.toNanos(50);
    private static final long PIPE_POLL_MILLIS = 10;
    private static final Duration GRACEFUL_STOP_TIMEOUT = Duration.ofMillis(250);
    private static final Duration FORCED_STOP_TIMEOUT = Duration.ofMillis(500);
    private static final Duration FINAL_DRAIN_TIMEOUT = Duration.ofMillis(250);

    private final int maxOutputBytes;

    ProcessRunner(int maxOutputBytes) {
        if (maxOutputBytes < 0) {
            throw new IllegalArgumentException("The output limit must be non-negative.");
        }
        this.maxOutputBytes = maxOutputBytes;
    }

    /**
     * Captures the launched process's output through its exit and drains any bytes still available.
     * A descendant can outlive the launched process and keep an inherited pipe open.
     * Cancellation stops the launched process and the descendants observed through Java's process API.
     * Pass secrets through the environment because JDK tracing and Flight Recorder can record command arguments.
     */
    Result run(List<String> command, Path directory, Map<String, String> environment, Duration timeout) {
        Objects.requireNonNull(directory, "A working directory is required.");
        Objects.requireNonNull(timeout, "A timeout is required.");
        if (command.isEmpty() || timeout.isZero() || timeout.isNegative()) {
            throw new IllegalArgumentException("A command and a positive timeout are required.");
        }

        CaptureBuffer stdout = new CaptureBuffer(maxOutputBytes);
        CaptureBuffer stderr = new CaptureBuffer(maxOutputBytes);
        if (Thread.currentThread().isInterrupted()) {
            return result(Status.INTERRUPTED, OptionalInt.empty(), stdout, stderr);
        }

        Process process;
        long deadline = deadlineAfter(timeout);
        try {
            List<String> arguments = List.copyOf(command);
            if (isUnsupportedWindowsExecutable(arguments.getFirst())) {
                return result(Status.START_FAILED, OptionalInt.empty(), stdout, stderr);
            }
            ProcessBuilder builder = new ProcessBuilder(arguments).directory(directory.toFile());
            builder.environment().clear();
            builder.environment().putAll(Map.copyOf(environment));
            process = builder.start();
        } catch (IOException | IllegalArgumentException | SecurityException ignored) {
            return result(Status.START_FAILED, OptionalInt.empty(), stdout, stderr);
        }

        ProcessHandle root = process.toHandle();
        Set<ProcessHandle> descendants = new HashSet<>();
        CountDownLatch drained = new CountDownLatch(2);
        Thread stdoutReader = drain(process.getInputStream(), root, stdout, drained);
        Thread stderrReader = drain(process.getErrorStream(), root, stderr, drained);
        try {
            process.getOutputStream().close();
        } catch (IOException ignored) {
            // Stdin may already be closed by the child.
        }

        Status status;
        try {
            while (remainingNanos(deadline) > 0) {
                descendants.removeIf(handle -> !handle.isAlive());
                root.descendants().forEach(descendants::add);
                if (process.waitFor(Math.min(POLL_NANOS, remainingNanos(deadline)), TimeUnit.NANOSECONDS)) {
                    if (drained.await(remainingNanos(deadline), TimeUnit.NANOSECONDS)) {
                        int exitCode = process.exitValue();
                        boolean descendantsAlive = descendants.stream().anyMatch(ProcessHandle::isAlive);
                        return result(
                            exitCode == 0 ? Status.SUCCESS : Status.NON_ZERO_EXIT,
                            OptionalInt.of(exitCode),
                            stdout,
                            stderr,
                            !descendantsAlive
                        );
                    }
                    break;
                }
            }
            status = Status.TIMED_OUT;
        } catch (InterruptedException ignored) {
            status = Status.INTERRUPTED;
        }

        boolean interrupted = stop(root, descendants, drained, status == Status.INTERRUPTED);
        stdoutReader.interrupt();
        stderrReader.interrupt();
        if (interrupted) {
            status = Status.INTERRUPTED;
            Thread.currentThread().interrupt();
        }
        return result(status, OptionalInt.empty(), stdout, stderr);
    }

    private static boolean stop(ProcessHandle root, Set<ProcessHandle> descendants, CountDownLatch drained, boolean interrupted) {
        root.descendants().forEach(descendants::add);
        descendants.forEach(ProcessHandle::destroy);
        root.destroy();
        try {
            awaitExit(root, descendants, GRACEFUL_STOP_TIMEOUT);
        } catch (InterruptedException ignored) {
            interrupted = true;
        }

        // A surviving descendant may have spawned children during the grace period.
        Set<ProcessHandle> survivors = new HashSet<>(descendants);
        survivors.add(root);
        survivors.forEach(handle -> handle.descendants().forEach(descendants::add));
        descendants.forEach(ProcessHandle::destroyForcibly);
        root.destroyForcibly();
        try {
            awaitExit(root, descendants, FORCED_STOP_TIMEOUT);
            drained.await(FINAL_DRAIN_TIMEOUT.toNanos(), TimeUnit.NANOSECONDS);
        } catch (InterruptedException ignored) {
            interrupted = true;
        }
        return interrupted;
    }

    private static void awaitExit(ProcessHandle root, Set<ProcessHandle> descendants, Duration timeout) throws InterruptedException {
        long deadline = deadlineAfter(timeout);
        long remaining = remainingNanos(deadline);
        while (remaining > 0 && (root.isAlive() || descendants.stream().anyMatch(ProcessHandle::isAlive))) {
            TimeUnit.NANOSECONDS.sleep(Math.min(POLL_NANOS, remaining));
            remaining = remainingNanos(deadline);
        }
    }

    private static long deadlineAfter(Duration timeout) {
        return System.nanoTime() + TimeUnit.NANOSECONDS.convert(timeout);
    }

    private static long remainingNanos(long deadline) {
        return Math.max(0, deadline - System.nanoTime());
    }

    private static boolean isUnsupportedWindowsExecutable(String executable) {
        if (File.separatorChar != '\\') {
            return false;
        }
        String path = executable.toLowerCase(Locale.ROOT);
        return path.contains("\"") || path.endsWith(".cmd") || path.endsWith(".bat");
    }

    private static Thread drain(InputStream stream, ProcessHandle root, CaptureBuffer capture, CountDownLatch drained) {
        return Thread.ofPlatform()
            .name("launcher-process-drain")
            .daemon()
            .start(() -> {
                try (stream) {
                    byte[] buffer = new byte[8192];
                    while (!Thread.currentThread().isInterrupted()) {
                        boolean rootExited = !root.isAlive();
                        // Reading an empty pipe can block even after the root exits if a descendant inherited it.
                        int available = stream.available();
                        if (available == 0) {
                            if (rootExited) {
                                capture.finish();
                                return;
                            }
                            Thread.sleep(PIPE_POLL_MILLIS);
                            continue;
                        }
                        int count = stream.read(buffer, 0, Math.min(available, buffer.length));
                        if (count < 0) {
                            capture.finish();
                            return;
                        }
                        capture.append(buffer, count);
                    }
                } catch (IOException | InterruptedException ignored) {} finally {
                    drained.countDown();
                }
            });
    }

    private static Result result(Status status, OptionalInt exitCode, CaptureBuffer stdout, CaptureBuffer stderr) {
        return result(status, exitCode, stdout, stderr, true);
    }

    private static Result result(Status status, OptionalInt exitCode, CaptureBuffer stdout, CaptureBuffer stderr, boolean complete) {
        return new Result(status, exitCode, stdout.snapshot(complete), stderr.snapshot(complete));
    }

    enum Status {
        SUCCESS,
        NON_ZERO_EXIT,
        START_FAILED,
        TIMED_OUT,
        INTERRUPTED,
    }

    record Result(Status status, OptionalInt exitCode, Output stdout, Output stderr) {}

    record Output(String text, boolean truncated, boolean complete) {
        @Override
        public String toString() {
            return "Output[truncated=" + truncated + ", complete=" + complete + "]";
        }
    }

    private static final class CaptureBuffer {

        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private final int limit;
        private boolean truncated;
        private boolean complete;

        private CaptureBuffer(int limit) {
            this.limit = limit;
        }

        private synchronized void append(byte[] source, int count) {
            int retained = Math.min(count, limit - bytes.size());
            bytes.write(source, 0, retained);
            truncated |= retained < count;
        }

        private synchronized void finish() {
            complete = true;
        }

        private synchronized Output snapshot(boolean completeAllowed) {
            return new Output(bytes.toString(StandardCharsets.UTF_8), truncated, complete && completeAllowed);
        }
    }
}
