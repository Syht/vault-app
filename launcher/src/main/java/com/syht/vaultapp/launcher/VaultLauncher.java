package com.syht.vaultapp.launcher;

import java.io.InputStream;
import java.io.PrintStream;

public final class VaultLauncher {

    private VaultLauncher() {}

    public static void main(String[] args) {
        int exitCode = execute(args, System.out, System.err);
        if (exitCode != 0) {
            System.exit(exitCode);
        }
    }

    static int execute(String[] args, PrintStream out, PrintStream err) {
        return execute(args, System.in, out, err, new InteractiveRun());
    }

    static int execute(String[] args, InputStream in, PrintStream out, PrintStream err, InteractiveRun interactive) {
        if (args.length == 0 || (args.length == 1 && "--help".equals(args[0]))) {
            out.println("Usage: java -jar <launcher-jar> [--help]");
            out.println("  --help  Show this help message.");
            out.println("  Start a local session:");
            out.println("    run --init --installation-dir <path> --compose-file <path>");
            out.println("    run --installation-dir <path>");
            return 0;
        }

        RunOptions options;
        try {
            options = RunOptions.parse(args);
        } catch (IllegalArgumentException ex) {
            err.println(ex.getMessage());
            return 2;
        }
        return interactive.execute(options, in, out, err);
    }
}
