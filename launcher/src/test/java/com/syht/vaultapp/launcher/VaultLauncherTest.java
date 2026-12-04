package com.syht.vaultapp.launcher;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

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
    void rejectsRunUntilItIsImplemented() {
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

    private int execute(String... args) {
        try (
            PrintStream output = new PrintStream(out, false, StandardCharsets.UTF_8);
            PrintStream error = new PrintStream(err, false, StandardCharsets.UTF_8)
        ) {
            return VaultLauncher.execute(args, output, error);
        }
    }
}
