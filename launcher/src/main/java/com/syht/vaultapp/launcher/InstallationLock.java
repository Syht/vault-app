package com.syht.vaultapp.launcher;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

public final class InstallationLock implements AutoCloseable {

    private static final Set<Object> HELD_LOCKS = ConcurrentHashMap.newKeySet();
    private static final String ALREADY_LOCKED = "The installation is already locked";

    private final Object identity;
    private final FileChannel channel;
    private final FileLock lock;

    private InstallationLock(Object identity, FileChannel channel, FileLock lock) {
        this.identity = identity;
        this.channel = channel;
        this.lock = lock;
    }

    static InstallationLock acquire(Path path, InstallationConfig.PrivateStorage storage) throws IOException {
        try {
            Files.createFile(path, storage.initialAttributes(false));
        } catch (FileAlreadyExistsException ex) {
            // The lock file persists across sessions so its identity remains stable.
        }
        InstallationConfig.requireRegularFile(path);
        storage.verify(path, false);
        Object fileKey = Files.readAttributes(path, BasicFileAttributes.class, NOFOLLOW_LINKS).fileKey();
        Object identity = fileKey == null ? path : fileKey;
        // Do not open a second channel for a lock already held in this JVM. On some systems,
        // closing that channel would also release the first channel's process-wide lock.
        if (!HELD_LOCKS.add(identity)) {
            throw new IOException(ALREADY_LOCKED);
        }
        FileChannel channel = null;
        try {
            channel = FileChannel.open(path, StandardOpenOption.WRITE, NOFOLLOW_LINKS);
            FileLock lock = channel.tryLock();
            if (lock == null) {
                throw new IOException(ALREADY_LOCKED);
            }
            return new InstallationLock(identity, channel, lock);
        } catch (OverlappingFileLockException ex) {
            IOException failure = new IOException(ALREADY_LOCKED);
            releaseAfterFailure(identity, channel, failure);
            throw failure;
        } catch (IOException | RuntimeException ex) {
            releaseAfterFailure(identity, channel, ex);
            throw ex;
        }
    }

    private static void releaseAfterFailure(Object identity, FileChannel channel, Exception failure) {
        try {
            if (channel != null) {
                channel.close();
            }
        } catch (IOException ex) {
            failure.addSuppressed(ex);
        } finally {
            HELD_LOCKS.remove(identity);
        }
    }

    @Override
    public synchronized void close() throws IOException {
        if (!channel.isOpen()) {
            return;
        }
        try (channel) {
            lock.release();
        } finally {
            HELD_LOCKS.remove(identity);
        }
    }
}
