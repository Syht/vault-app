package com.syht.vaultapp.launcher;

import java.awt.Desktop;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.net.URI;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

final class InteractiveRun {

    private final LauncherStartup startup;
    private final Browser browser;
    private final Function<Thread, Runnable> registerHook;

    InteractiveRun() {
        this(new LauncherStartup(), InteractiveRun::browse, hook -> {
            var runtime = Runtime.getRuntime();
            runtime.addShutdownHook(hook);
            return () -> runtime.removeShutdownHook(hook);
        });
    }

    InteractiveRun(LauncherStartup startup, Browser browser, Function<Thread, Runnable> registerHook) {
        this.startup = startup;
        this.browser = browser;
        this.registerHook = registerHook;
    }

    int execute(RunOptions options, InputStream input, PrintStream out, PrintStream err) {
        var shutdown = new Shutdown(Thread.currentThread(), err);
        Runnable removeHook;
        try {
            removeHook = registerHook.apply(new Thread(shutdown::onShutdown, "vault-shutdown"));
        } catch (IllegalStateException | SecurityException ex) {
            err.println("Could not register the shutdown hook. Vault was not started.");
            return 1;
        }

        try (var session = startup.start(options, shutdown::startupFinished)) {
            try {
                shutdown.startupFinished();
                if (!shutdown.stopRequested() && !Thread.currentThread().isInterrupted()) {
                    out.println("Vault is ready at " + session.url());
                    out.println("Press Enter or Ctrl+C to stop Vault.");
                    openBrowser(session.url(), err, shutdown);
                    watchInput(input, shutdown);
                    shutdown.stop.await();
                    if (shutdown.inputFailed) {
                        err.println("Could not read the terminal input. Vault is stopping.");
                        return 1;
                    }
                }
                return Thread.currentThread().isInterrupted() ? 130 : 0;
            } finally {
                shutdown.startupFinished();
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            // A failed close is suppressed by try-with-resources when waiting was interrupted.
            return reportSuppressed(ex, err) ? 1 : 130;
        } catch (LauncherStartup.Failure ex) {
            err.println(ex.getMessage());
            boolean cleanupFailed = reportSuppressed(ex, err);
            return !cleanupFailed && ex.stage() != LauncherStartup.Stage.STOP && Thread.currentThread().isInterrupted() ? 130 : 1;
        } finally {
            shutdown.finished.countDown();
            try {
                removeHook.run();
            } catch (IllegalStateException ex) {
                // The JVM has already started shutdown.
            }
        }
    }

    private static boolean reportSuppressed(Throwable failure, PrintStream err) {
        boolean reported = false;
        for (Throwable suppressed : failure.getSuppressed()) {
            if (suppressed instanceof LauncherStartup.Failure safeFailure) {
                err.println(safeFailure.getMessage());
                reported = true;
            }
        }
        return reported;
    }

    private void openBrowser(URI url, PrintStream err, Shutdown shutdown) {
        // Desktop integrations can block inside native code. They never own the session.
        Thread.ofPlatform()
            .daemon()
            .name("vault-browser")
            .start(() -> {
                if (shutdown.stopRequested()) {
                    return;
                }
                try {
                    browser.open(url);
                } catch (IOException | RuntimeException ex) {
                    err.println("Could not open the browser automatically. Open " + url + " manually.");
                }
            });
    }

    private static void watchInput(InputStream input, Shutdown shutdown) {
        // A terminal read need not respond to interruption, so the session owner waits on a latch.
        Thread.ofPlatform()
            .daemon()
            .name("vault-console")
            .start(() -> {
                try {
                    for (int value; (value = input.read()) != -1;) {
                        if (value == '\n' || value == '\r') {
                            break;
                        }
                    }
                } catch (IOException ex) {
                    shutdown.inputFailed = true;
                } finally {
                    shutdown.stop.countDown();
                }
            });
    }

    private static void browse(URI url) throws IOException {
        if (!Desktop.isDesktopSupported()) {
            throw new UnsupportedOperationException();
        }
        var desktop = Desktop.getDesktop();
        if (!desktop.isSupported(Desktop.Action.BROWSE)) {
            throw new UnsupportedOperationException();
        }
        desktop.browse(url);
    }

    @FunctionalInterface
    interface Browser {
        void open(URI url) throws IOException;
    }

    private static final class Shutdown {

        private final Thread owner;
        private final PrintStream err;
        private final CountDownLatch stop = new CountDownLatch(1);
        private final CountDownLatch finished = new CountDownLatch(1);
        private boolean starting = true;
        private volatile boolean inputFailed;

        private Shutdown(Thread owner, PrintStream err) {
            this.owner = owner;
            this.err = err;
        }

        private boolean stopRequested() {
            return stop.getCount() == 0;
        }

        private synchronized void startupFinished() {
            starting = false;
        }

        private void onShutdown() {
            synchronized (this) {
                stop.countDown();
                if (starting && finished.getCount() != 0) {
                    owner.interrupt();
                }
            }
            try {
                // Allow a 15-second ownership check and 45-second stop, with time for process cleanup.
                if (!finished.await(70, TimeUnit.SECONDS)) {
                    err.println("The launcher did not finish shutting down in time. The Docker project state may be uncertain.");
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                err.println("Shutdown was interrupted. The Docker project state may be uncertain.");
            }
        }
    }
}
