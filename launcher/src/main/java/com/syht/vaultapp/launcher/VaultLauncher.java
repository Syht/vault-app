package com.syht.vaultapp.launcher;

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
        if (args.length == 0 || (args.length == 1 && "--help".equals(args[0]))) {
            out.println("Usage: java -jar <launcher-jar> [--help]");
            out.println("  --help  Show this help message.");
            out.println("  Planned local session commands (currently disabled):");
            out.println("    run --init --installation-dir <path> --compose-file <path>");
            out.println("    run --installation-dir <path>");
            return 0;
        }

        try {
            RunOptions.parse(args);
        } catch (IllegalArgumentException ex) {
            err.println(ex.getMessage());
            return 2;
        }
        err.println("The run command is disabled until interactive session support is available.");
        return 1;
    }
}
