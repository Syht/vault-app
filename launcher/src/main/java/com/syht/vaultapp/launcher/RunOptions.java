package com.syht.vaultapp.launcher;

import java.nio.file.Path;

record RunOptions(Path installationDirectory, Path composeFile) {
    static RunOptions parse(String[] args) {
        if (args.length == 0 || !args[0].equals("run")) {
            throw invalid();
        }
        Path directory = null;
        Path composeFile = null;
        boolean init = false;
        for (int index = 1; index < args.length; index++) {
            switch (args[index]) {
                case "--init" -> {
                    if (init) {
                        throw invalid();
                    }
                    init = true;
                }
                case "--installation-dir" -> {
                    if (directory != null) {
                        throw invalid();
                    }
                    directory = path(args, ++index);
                }
                case "--compose-file" -> {
                    if (composeFile != null) {
                        throw invalid();
                    }
                    composeFile = path(args, ++index);
                }
                default -> throw invalid();
            }
        }
        if (directory == null || init != (composeFile != null)) {
            throw invalid();
        }
        return new RunOptions(directory, composeFile);
    }

    private static Path path(String[] args, int index) {
        if (index >= args.length || args[index].isBlank() || args[index].startsWith("--")) {
            throw invalid();
        }
        try {
            return Path.of(args[index]).toAbsolutePath().normalize();
        } catch (IllegalArgumentException | SecurityException ex) {
            throw invalid();
        }
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Unsupported arguments. Use --help for usage.");
    }
}
