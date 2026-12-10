//! Local profile operations serialized by the SQLite connection owner.

mod schema;
mod store;
#[cfg(test)]
mod tests;

use std::{
    path::PathBuf,
    sync::{
        Mutex, TryLockError,
        mpsc::{self, SyncSender, TrySendError},
    },
    thread::{self, JoinHandle},
};

use tokio::sync::oneshot;

use store::{Mutation, Store};

// Keep short bursts useful while bounding wait time and memory under contention.
const QUEUE_CAPACITY: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProfileError {
    Busy,
    Unavailable,
    Incompatible,
    Corrupt,
    InvalidName,
    InvalidProfileId,
    MissingProfile,
    LastProfile,
    ConfirmationRequired,
    StaleContext,
    Internal,
}

impl From<rusqlite::Error> for ProfileError {
    fn from(error: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode;
        match error.sqlite_error_code() {
            Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => Self::Busy,
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => Self::Corrupt,
            Some(
                ErrorCode::CannotOpen
                | ErrorCode::ReadOnly
                | ErrorCode::PermissionDenied
                | ErrorCode::SystemIoFailure
                | ErrorCode::DiskFull,
            ) => Self::Unavailable,
            _ => Self::Internal,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileContext {
    pub profile_id: String,
    pub generation: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileState {
    pub profiles: Vec<Profile>,
    pub active: Option<ProfileContext>,
}

type Reply = Result<ProfileState, ProfileError>;
type Worker = JoinHandle<Result<(), ProfileError>>;

enum Request {
    Get,
    Mutate {
        expected: Option<ProfileContext>,
        mutation: Mutation,
    },
    #[cfg(test)]
    Pause {
        entered: mpsc::Sender<()>,
        resume: mpsc::Receiver<()>,
    },
}

struct Job {
    request: Request,
    reply: oneshot::Sender<Reply>,
}

pub struct Profiles {
    sender: Mutex<Option<SyncSender<Job>>>,
    worker: Mutex<Option<Worker>>,
}

impl Profiles {
    /// Starts the SQLite owner and waits for schema validation. Call from a blocking context.
    pub fn start(path: PathBuf) -> Result<Self, ProfileError> {
        let (sender, jobs) = mpsc::sync_channel::<Job>(QUEUE_CAPACITY);
        let (ready, startup) = mpsc::sync_channel(0);
        let worker = thread::Builder::new()
            .name("vault-sqlite".into())
            .spawn(move || {
                let mut store = match Store::open(&path) {
                    Ok(store) => store,
                    Err(error) => {
                        let _ = ready.send(Err(error));
                        return Err(error);
                    }
                };
                if ready.send(Ok(())).is_ok() {
                    for Job { request, reply } in jobs {
                        let result = match request {
                            Request::Get => store.get(),
                            Request::Mutate { expected, mutation } => {
                                store.mutate(expected.as_ref(), mutation)
                            }
                            #[cfg(test)]
                            Request::Pause { entered, resume } => {
                                let _ = entered.send(());
                                let _ = resume.recv();
                                store.get()
                            }
                        };
                        let _ = reply.send(result);
                    }
                }
                store.close()
            })
            .map_err(|_| ProfileError::Unavailable)?;

        match startup.recv().unwrap_or(Err(ProfileError::Internal)) {
            Ok(()) => Ok(Self {
                sender: Mutex::new(Some(sender)),
                worker: Mutex::new(Some(worker)),
            }),
            Err(error) => {
                let _ = worker.join();
                Err(error)
            }
        }
    }

    pub async fn get(&self) -> Result<ProfileState, ProfileError> {
        self.request(Request::Get).await
    }

    pub async fn create(
        &self,
        name: String,
        expected: Option<ProfileContext>,
    ) -> Result<ProfileState, ProfileError> {
        self.request(Request::Mutate {
            expected,
            mutation: Mutation::Create(name),
        })
        .await
    }

    pub async fn select(
        &self,
        profile_id: String,
        expected: Option<ProfileContext>,
    ) -> Result<ProfileState, ProfileError> {
        self.request(Request::Mutate {
            expected,
            mutation: Mutation::Select(profile_id),
        })
        .await
    }

    pub async fn delete(
        &self,
        profile_id: String,
        expected: Option<ProfileContext>,
        confirmed: bool,
    ) -> Result<ProfileState, ProfileError> {
        self.request(Request::Mutate {
            expected,
            mutation: Mutation::Delete {
                profile_id,
                confirmed,
            },
        })
        .await
    }

    /// Closes admission and drains queued operations before joining the SQLite owner.
    /// Call from a blocking context.
    pub fn shutdown(&self) -> Result<(), ProfileError> {
        let mut worker = self.worker.lock().map_err(|_| ProfileError::Internal)?;
        {
            let mut sender = self.sender.lock().map_err(|_| ProfileError::Internal)?;
            sender.take();
        }
        if let Some(worker) = worker.take() {
            worker.join().map_err(|_| ProfileError::Internal)??;
        }
        Ok(())
    }

    async fn request(&self, request: Request) -> Reply {
        self.submit(request)?
            .await
            .map_err(|_| ProfileError::Internal)?
    }

    fn submit(&self, request: Request) -> Result<oneshot::Receiver<Reply>, ProfileError> {
        let (reply, result) = oneshot::channel();
        let sender = self.sender.try_lock().map_err(|error| match error {
            TryLockError::WouldBlock => ProfileError::Busy,
            TryLockError::Poisoned(_) => ProfileError::Internal,
        })?;
        sender
            .as_ref()
            .ok_or(ProfileError::Unavailable)?
            .try_send(Job { request, reply })
            .map_err(|error| match error {
                TrySendError::Full(_) => ProfileError::Busy,
                TrySendError::Disconnected(_) => ProfileError::Unavailable,
            })?;
        Ok(result)
    }
}
