package com.syht.vaultapp.launcher;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class VaultLauncherTest {

    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();

    @Test
    void showsHelpWithNoArguments() {
        assertEquals(0, execute());
        assertTrue(out.toString(StandardCharsets.UTF_8).contains("Usage:"));
        assertEquals(0, err.size());
    }

    @Test
    void showsHelpWithHelpOption() {
        assertEquals(0, execute("--help"));
        assertTrue(out.toString(StandardCharsets.UTF_8).contains("--help"));
        assertEquals(0, err.size());
    }

    @Test
    void rejectsRunWithoutInstallationDirectory() {
        assertEquals(2, execute("run"));
        assertEquals(0, out.size());
        assertTrue(err.toString(StandardCharsets.UTF_8).contains("Unsupported arguments"));
    }

    @Test
    void rejectsAdditionalArgumentsWithHelpOption() {
        assertEquals(2, execute("--help", "--unknown"));
        assertEquals(0, out.size());
        assertTrue(err.toString(StandardCharsets.UTF_8).contains("--help"));
    }

    @Test
    void parsesBothRunForms() {
        var existing = RunOptions.parse(new String[] { "run", "--installation-dir", "local data" });
        assertEquals(Path.of("local data").toAbsolutePath(), existing.installationDirectory());
        assertNull(existing.composeFile());
        var initializing = RunOptions.parse(
            new String[] { "run", "--compose-file", "compose file.yml", "--init", "--installation-dir", "local data" }
        );
        assertEquals(existing.installationDirectory(), initializing.installationDirectory());
        assertEquals(Path.of("compose file.yml").toAbsolutePath(), initializing.composeFile());
    }

    @Test
    void validInitReportsConfigurationFailureWhenComposeFileIsMissing(@TempDir Path root) {
        Path installation = root.resolve("new installation");
        assertEquals(
            1,
            execute(
                "run",
                "--init",
                "--installation-dir",
                installation.toString(),
                "--compose-file",
                root.resolve("compose.yml").toString()
            )
        );
        assertFalse(Files.exists(installation));
        assertTrue(err.toString(StandardCharsets.UTF_8).contains("Could not initialize"));
    }

    @ParameterizedTest
    @ValueSource(
        strings = {
            "run --init --compose-file file",
            "run --init --installation-dir dir",
            "run --installation-dir dir --compose-file file",
            "run --installation-dir dir --installation-dir again",
            "run --init --init --installation-dir dir --compose-file file",
            "run --init --installation-dir dir --compose-file file --compose-file again",
            "run --installation-dir --compose-file",
            "run --installation-dir dir --unknown",
            "run --installation-dir dir extra",
            "run --installation-dir",
        }
    )
    void rejectsInvalidRunForms(String command) {
        assertEquals(2, execute(command.split(" ")));
        assertTrue(err.toString(StandardCharsets.UTF_8).contains("Unsupported arguments"));
    }

    private int execute(String... args) {
        try (
            PrintStream output = new PrintStream(out, false, StandardCharsets.UTF_8);
            PrintStream error = new PrintStream(err, false, StandardCharsets.UTF_8)
        ) {
            return VaultLauncher.execute(args, output, error);
        }
    }
}
