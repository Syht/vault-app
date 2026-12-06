package com.syht.vaultapp.launcher;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;
import org.junit.jupiter.api.io.TempDir;

@Timeout(15)
class ProcessRunnerTest {

    private static final Duration COMMAND_TIMEOUT = Duration.ofSeconds(5);
    private static final String TEST_VALUE = "test-value-with spaces & | < > ; $HOME *";
    private static final String STDOUT_TEXT = "stdout-content";
    private static final String STDERR_TEXT = "stderr-content";

    @TempDir
    Path directory;

    @Test
    void passesArgumentsAndEnvironmentDirectlyAndClosesStdin() throws Exception {
        Path workingDirectory = Files.createDirectory(directory.resolve("working directory"));
        ProcessRunner.Result result = new ProcessRunner(4096).run(
            command("inspect", TEST_VALUE, "second argument"),
            workingDirectory,
            Map.of("PROCESS_RUNNER_TEST_VALUE", TEST_VALUE),
            COMMAND_TIMEOUT
        );

        assertEquals(ProcessRunner.Status.SUCCESS, result.status());
        assertEquals(OptionalInt.of(0), result.exitCode());
        assertEquals(
            List.of(TEST_VALUE, "second argument", TEST_VALUE, "path absent", "stdin closed"),
            result.stdout().text().lines().limit(5).toList()
        );
        assertTrue(Files.isSameFile(workingDirectory, Path.of(result.stdout().text().lines().skip(5).findFirst().orElseThrow())));
        assertEquals(STDERR_TEXT, result.stderr().text());
        assertTrue(result.stdout().complete());
        assertTrue(result.stderr().complete());
        assertFalse(result.stdout().truncated());
        assertFalse(result.stderr().truncated());
        assertFalse(result.toString().contains(TEST_VALUE));
        assertFalse(result.toString().contains(STDERR_TEXT));
    }

    @Test
    @EnabledOnOs(OS.WINDOWS)
    void rejectsBatchFilesAndPreQuotedExecutablesOnWindows() throws IOException {
        ProcessRunner runner = new ProcessRunner(4096);
        Path java = Path.of(System.getProperty("java.home"), "bin", "java.exe");
        assertEquals(
            ProcessRunner.Status.SUCCESS,
            runner.run(List.of(java.toString(), "-version"), directory, Map.of(), COMMAND_TIMEOUT).status()
        );
        Path cmd = Files.writeString(directory.resolve("probe.CmD"), "@exit /b 0\r\n");
        Path bat = Files.writeString(directory.resolve("probe.BaT"), "@exit /b 0\r\n");
        for (String executable : List.of(cmd.toString(), bat.toString(), "\"" + cmd + "\"", "\"" + java + "\"")) {
            assertEquals(
                ProcessRunner.Status.START_FAILED,
                runner.run(List.of(executable, "-version"), directory, Map.of(), COMMAND_TIMEOUT).status()
            );
        }
    }

    @Test
    void drainsBothStreamsBeyondTheCaptureLimit() throws Exception {
        ProcessRunner.Result result = new ProcessRunner(129).run(command("flood"), directory, Map.of(), COMMAND_TIMEOUT);

        assertEquals(ProcessRunner.Status.SUCCESS, result.status());
        assertEquals("x".repeat(129), result.stdout().text());
        assertEquals("y".repeat(129), result.stderr().text());
        assertTrue(result.stdout().truncated());
        assertTrue(result.stderr().truncated());
        assertTrue(result.stdout().complete());
        assertTrue(result.stderr().complete());
    }

    @Test
    void distinguishesNonZeroExitFromStartupFailure() throws Exception {
        ProcessRunner runner = new ProcessRunner(4096);
        ProcessRunner.Result failedCommand = runner.run(command("fail"), directory, Map.of(), COMMAND_TIMEOUT);
        ProcessRunner.Result failedStart = runner.run(
            List.of(directory.resolve("missing-launcher-test-executable").toString(), TEST_VALUE),
            directory,
            Map.of("PROCESS_RUNNER_TEST_VALUE", TEST_VALUE),
            COMMAND_TIMEOUT
        );

        assertEquals(ProcessRunner.Status.NON_ZERO_EXIT, failedCommand.status());
        assertEquals(OptionalInt.of(23), failedCommand.exitCode());
        assertEquals(STDOUT_TEXT, failedCommand.stdout().text());
        assertEquals(STDERR_TEXT, failedCommand.stderr().text());
        assertEquals(ProcessRunner.Status.START_FAILED, failedStart.status());
        assertTrue(failedStart.exitCode().isEmpty());
        assertTrue(failedStart.stdout().text().isEmpty());
        assertTrue(failedStart.stderr().text().isEmpty());
        assertFalse(failedStart.toString().contains(TEST_VALUE));
        assertFalse(failedStart.toString().contains(directory.toString()));
    }

    @Test
    void terminatesTheProcessAndItsDescendantAfterTimeout() throws Exception {
        ProcessRunner.Result result = new ProcessRunner(4096).run(command("spawn"), directory, Map.of(), Duration.ofSeconds(3));

        assertEquals(ProcessRunner.Status.TIMED_OUT, result.status());
        assertTrue(result.exitCode().isEmpty());
        List<Long> processIds = result.stdout().text().lines().map(Long::parseLong).toList();
        assertEquals(2, processIds.size());
        processIds.forEach(ProcessRunnerTest::assertProcessStopped);
    }

    @Test
    void completesWhenALivingDescendantStillHoldsThePipes() throws Exception {
        ProcessRunner.Result result = new ProcessRunner(4096).run(command("spawn", "detach"), directory, Map.of(), COMMAND_TIMEOUT);
        List<Long> processIds = result.stdout().text().lines().map(Long::parseLong).toList();
        assertEquals(2, processIds.size());
        ProcessHandle descendant = ProcessHandle.of(processIds.getLast()).orElseThrow();
        try {
            assertEquals(ProcessRunner.Status.SUCCESS, result.status());
            assertTrue(descendant.isAlive());
            assertFalse(result.stdout().complete());
            assertFalse(result.stderr().complete());
        } finally {
            descendant.destroyForcibly();
        }
    }

    @Test
    void terminatesTheProcessAndRestoresTheInterruptFlag() throws Exception {
        Path pidFile = directory.resolve("pid");
        List<String> command = command("publish-pid", pidFile.toString());
        FutureTask<Boolean> execution = new FutureTask<>(() -> {
            ProcessRunner.Result result = new ProcessRunner(1024).run(command, directory, Map.of(), Duration.ofSeconds(30));
            assertEquals(ProcessRunner.Status.INTERRUPTED, result.status());
            assertTrue(result.exitCode().isEmpty());
            return Thread.currentThread().isInterrupted();
        });
        Thread runnerThread = Thread.ofPlatform().daemon().start(execution);
        try {
            long pid = awaitPid(pidFile);
            runnerThread.interrupt();

            assertTrue(execution.get(5, TimeUnit.SECONDS));
            assertProcessStopped(pid);
        } finally {
            runnerThread.interrupt();
        }
    }

    private static long awaitPid(Path pidFile) throws IOException, InterruptedException {
        long start = System.nanoTime();
        while (System.nanoTime() - start < COMMAND_TIMEOUT.toNanos()) {
            if (Files.exists(pidFile)) {
                String pid = Files.readString(pidFile);
                if (pid.endsWith("\n")) {
                    return Long.parseLong(pid.strip());
                }
            }
            Thread.sleep(25);
        }
        throw new AssertionError("The test process did not publish its PID.");
    }

    private static void assertProcessStopped(long pid) {
        assertFalse(ProcessHandle.of(pid).filter(ProcessHandle::isAlive).isPresent());
    }

    private static List<String> command(String... arguments) throws URISyntaxException {
        Path java = Path.of(System.getProperty("java.home"), "bin", "java");
        Path windowsJava = java.resolveSibling("java.exe");
        Path testClasses = Path.of(ProcessProbe.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        List<String> command = new ArrayList<>(
            List.of(
                (Files.exists(windowsJava) ? windowsJava : java).toString(),
                "-cp",
                testClasses.toString(),
                ProcessProbe.class.getName()
            )
        );
        command.addAll(List.of(arguments));
        return command;
    }

    public static final class ProcessProbe {

        private ProcessProbe() {}

        public static void main(String[] args) throws Exception {
            switch (args[0]) {
                case "inspect" -> {
                    System.out.println(args[1]);
                    System.out.println(args[2]);
                    System.out.println(System.getenv("PROCESS_RUNNER_TEST_VALUE"));
                    System.out.println(System.getenv("PATH") == null ? "path absent" : "path present");
                    System.out.println(System.in.read() == -1 ? "stdin closed" : "stdin open");
                    System.out.println(Path.of("").toAbsolutePath());
                    System.err.print(STDERR_TEXT);
                }
                case "flood" -> {
                    byte[] stdout = "x".repeat(4096).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    byte[] stderr = "y".repeat(4096).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    for (int i = 0; i < 256; i++) {
                        System.out.write(stdout);
                        System.err.write(stderr);
                    }
                }
                case "fail" -> {
                    System.out.print(STDOUT_TEXT);
                    System.err.print(STDERR_TEXT);
                    System.exit(23);
                }
                case "spawn" -> {
                    Process child = new ProcessBuilder(command("sleep")).inheritIO().start();
                    System.out.println(ProcessHandle.current().pid());
                    System.out.println(child.pid());
                    if (args.length > 1 && args[1].equals("detach")) {
                        Thread.sleep(300);
                    } else {
                        child.waitFor();
                    }
                }
                case "publish-pid" -> {
                    Files.writeString(Path.of(args[1]), ProcessHandle.current().pid() + "\n");
                    Thread.sleep(Duration.ofSeconds(30));
                }
                case "sleep" -> Thread.sleep(Duration.ofSeconds(30));
                default -> throw new IllegalArgumentException("Unknown test command.");
            }
        }
    }
}
