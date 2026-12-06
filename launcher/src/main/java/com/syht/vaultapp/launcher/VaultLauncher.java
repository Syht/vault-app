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
            return 0;
        }

        err.println("Unsupported arguments. Use --help for usage.");
        return 2;
    }
}
