use std::{
    fs::{self, File},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

#[cfg(desktop)]
use std::fs::{OpenOptions, TryLockError};

pub(super) struct StartupStorage {
    #[cfg(desktop)]
    _lock: File,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum StorageError {
    Unavailable,
    #[cfg(desktop)]
    AlreadyRunning,
}

impl StartupStorage {
    pub(super) fn prepare(path: &Path) -> Result<Self, StorageError> {
        fs::create_dir_all(path).map_err(|_| StorageError::Unavailable)?;
        let canonical = path.canonicalize().map_err(|_| StorageError::Unavailable)?;

        #[cfg(desktop)]
        {
            // Keep the lock file in place so every launch locks the same file.
            let lock = OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .truncate(false)
                .open(canonical.join(".vault-instance.lock"))
                .map_err(|_| StorageError::Unavailable)?;
            lock.try_lock().map_err(|error| match error {
                TryLockError::WouldBlock => StorageError::AlreadyRunning,
                TryLockError::Error(_) => StorageError::Unavailable,
            })?;
            check_writable(&canonical)?;
            Ok(Self { _lock: lock })
        }

        #[cfg(not(desktop))]
        {
            check_writable(&canonical)?;
            Ok(Self {})
        }
    }
}

fn check_writable(path: &Path) -> Result<(), StorageError> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| StorageError::Unavailable)?
        .as_nanos();
    let probe = path.join(format!(".vault-write-{}-{timestamp}", std::process::id()));
    let file = File::create_new(&probe).map_err(|_| StorageError::Unavailable)?;
    drop(file);
    fs::remove_file(probe).map_err(|_| StorageError::Unavailable)
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Write},
        path::PathBuf,
        process::{Command, Stdio},
        sync::{
            Mutex,
            atomic::{AtomicUsize, Ordering},
        },
    };

    // A concurrent fork can briefly inherit another test's lock until exec closes it.
    static PROCESS_SPAWN_LOCK: Mutex<()> = Mutex::new(());

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            static NEXT_DIRECTORY: AtomicUsize = AtomicUsize::new(0);
            let id = NEXT_DIRECTORY.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir()
                .join(format!("vault-storage-test-{}-{id}", std::process::id()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn existing_lock_excludes_a_canonical_alias_but_not_another_directory() {
        let _guard = PROCESS_SPAWN_LOCK.lock().unwrap();
        let directory = TestDirectory::new();
        let separate = TestDirectory::new();
        let lock = StartupStorage::prepare(&directory.0).unwrap();

        assert!(matches!(
            StartupStorage::prepare(&directory.0.join(".")),
            Err(StorageError::AlreadyRunning)
        ));
        assert!(StartupStorage::prepare(&separate.0).is_ok());

        drop(lock);
        assert!(StartupStorage::prepare(&directory.0).is_ok());
    }

    #[test]
    fn file_in_place_of_data_directory_reports_unavailable() {
        let directory = TestDirectory::new();
        let file = directory.0.join("not-a-directory");
        File::create(&file).unwrap();
        assert!(matches!(
            StartupStorage::prepare(&file),
            Err(StorageError::Unavailable)
        ));
    }

    #[test]
    fn terminating_the_owner_process_releases_the_lock() {
        let _guard = PROCESS_SPAWN_LOCK.lock().unwrap();
        let directory = TestDirectory::new();
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "native::storage::tests::holds_lock_in_child",
                "--ignored",
                "--nocapture",
            ])
            .env("VAULT_TEST_LOCK_DIRECTORY", &directory.0)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let child_ready = BufReader::new(child.stdout.take().unwrap())
            .lines()
            .any(|line| line.is_ok_and(|value| value.contains("Lock acquired")));
        let concurrent_launch = StartupStorage::prepare(&directory.0);
        child.kill().unwrap();
        child.wait().unwrap();

        assert!(child_ready);
        assert!(matches!(
            concurrent_launch,
            Err(StorageError::AlreadyRunning)
        ));
        assert!(StartupStorage::prepare(&directory.0).is_ok());
    }

    #[test]
    #[ignore = "Subprocess fixture for the lock owner termination test"]
    fn holds_lock_in_child() {
        let Some(directory) = std::env::var_os("VAULT_TEST_LOCK_DIRECTORY") else {
            return;
        };
        let _lock = StartupStorage::prepare(Path::new(&directory)).unwrap();
        println!("Lock acquired");
        std::io::stdout().flush().unwrap();
        let _ = std::io::stdin().read_line(&mut String::new());
    }
}
