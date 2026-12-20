//! SQLite connection owner for local profiles and the shared catalog.

pub mod foundation;
pub(crate) mod schema;
mod store;
#[cfg(test)]
mod tests;

use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex, TryLockError,
        atomic::{AtomicU64, Ordering},
        mpsc::{self, SyncSender, TrySendError},
    },
    thread::{self, JoinHandle},
};

use rusqlite::TransactionBehavior;
use tokio::sync::oneshot;

use crate::catalog::identity::{self, IdentityAction, IdentityDecision, IdentityReview, Reviews};
use crate::catalog::{
    CatalogError, CatalogPage, CatalogQuery, DashboardSummary, LibraryAddResult, LibraryQuery,
    Media, MediaInput, TrackingChange,
};
use crate::covers::{CoverChange, CoverScope, PreparedCover};
use crate::discovery::{
    EnrichmentConfirmation, EnrichmentResult, ExternalConfirmation, ExternalConfirmationResult,
    ExternalDestination, ExternalError, ExternalPreview, ExternalSource, PreviewLease,
    VerifiedPreview,
};
use crate::portability::{
    ArchiveError, BackupDirectory, BackupKind, ConfirmationLevel, PortableSnapshot,
    PreparedArchive, confirmation_level,
};

use foundation::{
    FoundationError, PersonalChange, SagaChange, SortKey, SortScope, WorkSagaChanges,
};
use store::{Mutation, Store};

// Keep short bursts useful while bounding wait time and memory under contention.
const QUEUE_CAPACITY: usize = 16;

pub enum IdentityCover {
    Catalog(CoverChange),
    Library(CoverScope, PreparedCover),
}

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

enum Job {
    Profile {
        request: Request,
        reply: oneshot::Sender<Reply>,
    },
    ChangeSaga(SagaChange, oneshot::Sender<Result<(), FoundationError>>),
    ListCollections(
        ProfileContext,
        Option<uuid::Uuid>,
        oneshot::Sender<Result<Vec<foundation::CollectionSummary>, FoundationError>>,
    ),
    ListSagas(
        Option<uuid::Uuid>,
        Option<String>,
        oneshot::Sender<Result<Vec<foundation::SagaSummary>, FoundationError>>,
    ),
    ReadSaga(uuid::Uuid, CatalogReply<foundation::SagaDetail>),
    ChangePersonal(
        ProfileContext,
        PersonalChange,
        oneshot::Sender<Result<(), FoundationError>>,
    ),
    ReadSort(
        ProfileContext,
        SortScope,
        oneshot::Sender<Result<Vec<SortKey>, FoundationError>>,
    ),
    CapturePortable(PathBuf, String, ArchiveReply<PortableSnapshot>),
    PreviewRestore(Arc<PreparedArchive>, ArchiveReply<RestorePreview>),
    Restore(Box<RestoreRequest>, ArchiveReply<ProfileState>),
    ListCatalog(CatalogQuery, CatalogReply<CatalogPage>),
    CaptureCsvCatalog(CatalogQuery, CatalogReply<crate::csv_transfer::CsvSnapshot>),
    ReviewCsv(
        Vec<crate::csv_transfer::ParsedRow>,
        CatalogReply<(
            crate::csv_transfer::CsvPlan,
            Vec<crate::csv_transfer::CsvReviewRow>,
        )>,
    ),
    ConfirmCsv(
        Arc<crate::csv_transfer::CsvPlan>,
        Vec<crate::csv_transfer::CsvDecision>,
        CatalogReply<u32>,
    ),
    PickCatalog(CatalogQuery, CatalogReply<Option<String>>),
    GetMedia(String, CatalogReply<Media>),
    ListExternalSources(String, CatalogReply<Vec<ExternalSource>>),
    ResolveExternal(
        Box<VerifiedPreview>,
        ExternalDestination,
        Option<Option<ProfileContext>>,
        Option<PreviewLease>,
        ExternalReply<ExternalPreview>,
    ),
    ConfirmExternal(
        Box<ExternalConfirmation>,
        Box<VerifiedPreview>,
        Option<(CoverScope, PreparedCover)>,
        Option<PreviewLease>,
        ExternalReply<ExternalConfirmationResult>,
    ),
    ConfirmEnrichment(
        Box<EnrichmentConfirmation>,
        Box<VerifiedPreview>,
        Option<PreparedCover>,
        PreviewLease,
        ExternalReply<EnrichmentResult>,
    ),
    SaveMedia(
        Option<String>,
        Box<MediaInput>,
        CoverChange,
        Option<Option<ProfileContext>>,
        WorkSagaChanges,
        CatalogReply<Media>,
    ),
    ReviewIdentity(
        IdentityAction,
        Box<MediaInput>,
        Option<ProfileContext>,
        CatalogReply<IdentityReview>,
    ),
    ConfirmIdentity(
        IdentityAction,
        Box<MediaInput>,
        Option<ProfileContext>,
        String,
        IdentityDecision,
        Option<IdentityCover>,
        WorkSagaChanges,
        CatalogReply<Media>,
    ),
    DeleteMedia(String, CatalogReply<()>),
    ListGenres(CatalogReply<Vec<String>>),
    Dashboard(ProfileContext, u32, CatalogReply<DashboardSummary>),
    ListLibrary(LibraryQuery, ProfileContext, CatalogReply<CatalogPage>),
    PickLibrary(LibraryQuery, ProfileContext, CatalogReply<Option<String>>),
    AddToLibrary(String, ProfileContext, CatalogReply<LibraryAddResult>),
    CreateAndAddToLibrary(
        Box<MediaInput>,
        ProfileContext,
        Option<(CoverScope, PreparedCover)>,
        WorkSagaChanges,
        CatalogReply<LibraryAddResult>,
    ),
    RemoveFromLibrary(String, ProfileContext, CatalogReply<()>),
    UpdateLibraryTracking(String, ProfileContext, TrackingChange, CatalogReply<Media>),
    SetPersonalCover(String, ProfileContext, CoverChange, CatalogReply<Media>),
    ReadCover(
        String,
        CoverScope,
        String,
        Option<ProfileContext>,
        CatalogReply<Vec<u8>>,
    ),
}

struct Submission {
    epoch: u64,
    job: Job,
}

type CatalogReply<T> = oneshot::Sender<Result<T, CatalogError>>;
type ExternalReply<T> = oneshot::Sender<Result<T, ExternalError>>;
type ArchiveReply<T> = oneshot::Sender<Result<T, ArchiveError>>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RestorePreview {
    pub confirmation: ConfirmationLevel,
    revision: u64,
}

struct RestoreRequest {
    archive: Arc<PreparedArchive>,
    preview: RestorePreview,
    confirmed: ConfirmationLevel,
    backup_directory: PathBuf,
    exported_at: String,
}

impl Job {
    fn execute(self, store: &mut Store, reviews: &mut Reviews, epoch: &AtomicU64) {
        use crate::catalog::store as catalog;
        match self {
            Self::ChangeSaga(change, reply) => {
                let result = store.with_profile_context(
                    None,
                    TransactionBehavior::Immediate,
                    |transaction, _| foundation::apply_saga(transaction, change),
                );
                let _ = reply.send(result);
            }
            Self::ListCollections(context, entry, reply) => {
                let result = store.with_profile_context(
                    Some(Some(&context)),
                    TransactionBehavior::Deferred,
                    |transaction, profile| {
                        foundation::list_collections(
                            transaction,
                            profile.ok_or(ProfileError::StaleContext)?,
                            entry,
                        )
                    },
                );
                let _ = reply.send(result);
            }
            Self::ListSagas(work, search, reply) => {
                let result = store.with_profile_context(
                    None,
                    TransactionBehavior::Deferred,
                    |transaction, _| foundation::list_sagas(transaction, work, search.as_deref()),
                );
                let _ = reply.send(result);
            }
            Self::ReadSaga(saga, reply) => {
                let result = store.with_profile_context(
                    None,
                    TransactionBehavior::Deferred,
                    |transaction, _| foundation::read_saga(transaction, saga),
                );
                let _ = reply.send(result);
            }
            Self::ChangePersonal(context, change, reply) => {
                let result = store.with_profile_context(
                    Some(Some(&context)),
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        foundation::apply_personal(
                            transaction,
                            profile.ok_or(ProfileError::StaleContext)?,
                            change,
                        )
                    },
                );
                let _ = reply.send(result);
            }
            Self::ReadSort(context, scope, reply) => {
                let result = store.with_profile_context(
                    Some(Some(&context)),
                    TransactionBehavior::Deferred,
                    |transaction, profile| {
                        Ok(foundation::read_sort(
                            transaction,
                            profile.ok_or(ProfileError::StaleContext)?,
                            scope,
                        )?)
                    },
                );
                let _ = reply.send(result);
            }
            Self::CapturePortable(directory, exported_at, reply) => {
                let result =
                    PortableSnapshot::capture(&mut store.connection, &directory, exported_at);
                let _ = reply.send(result);
            }
            Self::PreviewRestore(archive, reply) => {
                let result = preview_restore(store, &archive);
                let _ = reply.send(result);
            }
            Self::Restore(request, reply) => {
                let result = restore(store, *request);
                if result.is_ok() {
                    *reviews = Reviews::default();
                    epoch.fetch_add(1, Ordering::Release);
                }
                let _ = reply.send(result);
            }
            Self::Profile { request, reply } => {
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
            Self::ListCatalog(query, reply) => {
                let _ = reply.send(catalog::list(&mut store.connection, query));
            }
            Self::CaptureCsvCatalog(query, reply) => {
                let _ = reply.send(catalog::capture_csv_catalog(&mut store.connection, query));
            }
            Self::ReviewCsv(rows, reply) => {
                let _ = reply.send(catalog::csv_import::prepare(&mut store.connection, rows));
            }
            Self::ConfirmCsv(plan, decisions, reply) => {
                let _ = reply.send(catalog::csv_import::confirm(
                    &mut store.connection,
                    &plan,
                    decisions,
                ));
            }
            Self::PickCatalog(query, reply) => {
                let _ = reply.send(catalog::pick_catalog(&mut store.connection, query));
            }
            Self::GetMedia(id, reply) => {
                let _ = reply.send(catalog::get(&mut store.connection, &id));
            }
            Self::ListExternalSources(id, reply) => {
                let _ = reply.send(catalog::external::list_sources(&mut store.connection, &id));
            }
            Self::ResolveExternal(verified, destination, context, lease, reply) => {
                if lease
                    .as_ref()
                    .is_some_and(|lease| lease.epoch() != epoch.load(Ordering::Acquire))
                {
                    let _ = reply.send(Err(ProfileError::StaleContext.into()));
                    return;
                }
                let result = store.with_external_destination(
                    &destination,
                    context.as_ref().map(Option::as_ref),
                    TransactionBehavior::Deferred,
                    |transaction, profile| {
                        if let ExternalDestination::Enrichment(id) = &destination {
                            catalog::external::enrichment::preview(transaction, id, *verified)
                        } else {
                            catalog::external::preview(transaction, profile, *verified)
                        }
                    },
                );
                if let (Ok(preview), Some(lease)) = (&result, lease) {
                    lease.rebind(destination, preview.revision.clone());
                }
                let _ = reply.send(result);
            }
            Self::ConfirmExternal(request, verified, cover, lease, reply) => {
                if lease
                    .as_ref()
                    .is_some_and(|lease| lease.epoch() != epoch.load(Ordering::Acquire))
                {
                    let _ = reply.send(Err(ProfileError::StaleContext.into()));
                    return;
                }
                let destination = request.destination.clone();
                let cover_context = request.cover_context.clone();
                let expected_context = lease.as_ref().map(PreviewLease::context).or_else(|| {
                    (cover.is_some() && destination == ExternalDestination::Catalog)
                        .then_some(cover_context.as_ref())
                });
                let result = store.with_external_destination(
                    &destination,
                    expected_context,
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        catalog::external::confirm(transaction, profile, *request, *verified, cover)
                    },
                );
                if let Some(lease) = lease {
                    match &result {
                        Ok(ExternalConfirmationResult::Saved { .. }) => lease.consume(),
                        Ok(ExternalConfirmationResult::Reconfirm { preview, .. }) => {
                            lease.renew(preview.revision.clone());
                        }
                        Ok(ExternalConfirmationResult::ChooseSaga { .. }) | Err(_) => drop(lease),
                    }
                }
                let _ = reply.send(result);
            }
            Self::ConfirmEnrichment(request, verified, cover, lease, reply) => {
                if lease.epoch() != epoch.load(Ordering::Acquire) {
                    let _ = reply.send(Err(ProfileError::StaleContext.into()));
                    return;
                }
                let result = store.with_profile_context(
                    Some(lease.context()),
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        catalog::external::enrichment::confirm(
                            transaction,
                            profile,
                            lease.context(),
                            &request,
                            *verified,
                            cover,
                            reviews,
                        )
                    },
                );
                if matches!(result, Ok(EnrichmentResult::Saved)) {
                    if let Some(token) = &request.identity_review {
                        reviews.consume(token);
                    }
                    lease.consume();
                }
                let _ = reply.send(result);
            }
            Self::SaveMedia(id, input, cover, expected, sagas, reply) => {
                let validate_context = store.cover_context_validator(expected);
                let result = (|| {
                    let transaction = store
                        .connection
                        .transaction_with_behavior(TransactionBehavior::Immediate)?;
                    validate_context(&transaction)?;
                    let action = id.clone().map_or(IdentityAction::CreateCatalog, |id| {
                        IdentityAction::Edit { id }
                    });
                    if identity::facts(&transaction, &action, &input, None)?.required() {
                        return Err(CatalogError::ReviewRequired);
                    }
                    let media = catalog::save_catalog_in_transaction(
                        &transaction,
                        id.as_deref(),
                        *input,
                        cover,
                    )?;
                    foundation::apply_work_sagas(&transaction, &media.id, sagas)?;
                    transaction.commit()?;
                    Ok(media)
                })();
                let _ = reply.send(result);
            }
            Self::ReviewIdentity(action, input, expected, reply) => {
                let result = store.with_profile_context(
                    Some(expected.as_ref()),
                    TransactionBehavior::Deferred,
                    |transaction, profile| {
                        if matches!(action, IdentityAction::CreateLibrary) && profile.is_none() {
                            return Err(ProfileError::StaleContext.into());
                        }
                        let facts = identity::facts(transaction, &action, &input, profile)?;
                        reviews.issue(&action, &input, expected.as_ref(), facts)
                    },
                );
                let _ = reply.send(result);
            }
            Self::ConfirmIdentity(
                action,
                input,
                expected,
                token,
                decision,
                cover,
                sagas,
                reply,
            ) => {
                let result = store.with_profile_context(
                    Some(expected.as_ref()),
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        let facts = identity::facts(transaction, &action, &input, profile)?;
                        reviews.verify(
                            &token,
                            &action,
                            &input,
                            expected.as_ref(),
                            &facts,
                            &decision,
                        )?;
                        let media = match (action, decision, cover) {
                            (
                                IdentityAction::CreateCatalog,
                                IdentityDecision::Reuse { id },
                                None,
                            ) => catalog::read_media(transaction, catalog::media_id(&id)?),
                            (
                                IdentityAction::CreateLibrary,
                                IdentityDecision::Reuse { id },
                                None,
                            ) => {
                                let profile = profile.ok_or(ProfileError::StaleContext)?;
                                Ok(catalog::add_to_library(transaction, profile, &id)?.media)
                            }
                            (
                                IdentityAction::CreateCatalog,
                                IdentityDecision::SaveDistinct,
                                cover,
                            ) => {
                                let change = match cover {
                                    None => CoverChange::Keep,
                                    Some(IdentityCover::Catalog(
                                        change @ CoverChange::Replace(_),
                                    )) => change,
                                    _ => return Err(CatalogError::InvalidField("cover")),
                                };
                                catalog::save_catalog_in_transaction(
                                    transaction,
                                    None,
                                    *input,
                                    change,
                                )
                            }
                            (
                                IdentityAction::Edit { id },
                                IdentityDecision::SaveDistinct,
                                cover,
                            ) => {
                                let change = match cover {
                                    None => CoverChange::Keep,
                                    Some(IdentityCover::Catalog(change)) => change,
                                    _ => return Err(CatalogError::InvalidField("cover")),
                                };
                                catalog::save_catalog_in_transaction(
                                    transaction,
                                    Some(&id),
                                    *input,
                                    change,
                                )
                            }
                            (
                                IdentityAction::CreateLibrary,
                                IdentityDecision::SaveDistinct,
                                cover,
                            ) => {
                                let profile = profile.ok_or(ProfileError::StaleContext)?;
                                let cover = match cover {
                                    None => None,
                                    Some(IdentityCover::Library(scope, image)) => {
                                        Some((scope, image))
                                    }
                                    _ => return Err(CatalogError::InvalidField("cover")),
                                };
                                Ok(catalog::create_and_add_to_library(
                                    transaction,
                                    profile,
                                    *input,
                                    cover,
                                )?
                                .media)
                            }
                            (_, IdentityDecision::Reuse { .. }, Some(_)) => {
                                Err(CatalogError::InvalidField("cover"))
                            }
                            _ => Err(CatalogError::InvalidField("decision")),
                        }?;
                        foundation::apply_work_sagas(transaction, &media.id, sagas)?;
                        Ok(media)
                    },
                );
                if result.is_ok() {
                    reviews.consume(&token);
                }
                let _ = reply.send(result);
            }
            Self::DeleteMedia(id, reply) => {
                let _ = reply.send(catalog::delete(&mut store.connection, &id));
            }
            Self::ListGenres(reply) => {
                let _ = reply.send(Ok(catalog::genres()));
            }
            Self::Dashboard(expected, limit, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Deferred,
                    |transaction, profile| catalog::dashboard(transaction, profile, limit),
                ));
            }
            Self::ListLibrary(query, expected, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Deferred,
                    |transaction, profile| catalog::list_library(transaction, query, profile),
                ));
            }
            Self::PickLibrary(query, expected, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Deferred,
                    |transaction, profile| catalog::pick_library(transaction, query, profile),
                ));
            }
            Self::AddToLibrary(id, expected, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Immediate,
                    |transaction, profile| catalog::add_to_library(transaction, profile, &id),
                ));
            }
            Self::CreateAndAddToLibrary(input, expected, cover, sagas, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        if identity::facts(
                            transaction,
                            &IdentityAction::CreateLibrary,
                            &input,
                            Some(profile),
                        )?
                        .required()
                        {
                            return Err(CatalogError::ReviewRequired);
                        }
                        let result = catalog::create_and_add_to_library(
                            transaction,
                            profile,
                            *input,
                            cover,
                        )?;
                        foundation::apply_work_sagas(transaction, &result.media.id, sagas)?;
                        Ok(result)
                    },
                ));
            }
            Self::RemoveFromLibrary(id, expected, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Immediate,
                    |transaction, profile| catalog::remove_from_library(transaction, profile, &id),
                ));
            }
            Self::UpdateLibraryTracking(id, expected, change, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        catalog::update_library_tracking(transaction, profile, &id, change)
                    },
                ));
            }
            Self::SetPersonalCover(id, expected, cover, reply) => {
                let _ = reply.send(store.with_library_context(
                    &expected,
                    TransactionBehavior::Immediate,
                    |transaction, profile| {
                        catalog::set_personal_cover(transaction, profile, &id, cover)
                    },
                ));
            }
            Self::ReadCover(id, scope, revision, expected, reply) => {
                let result = match scope {
                    CoverScope::Shared => {
                        catalog::read_cover(&store.connection, &id, &revision, None)
                    }
                    CoverScope::Personal => expected
                        .ok_or(CatalogError::Storage(ProfileError::StaleContext))
                        .and_then(|expected| {
                            store.with_library_context(
                                &expected,
                                TransactionBehavior::Deferred,
                                |transaction, profile| {
                                    catalog::read_cover(transaction, &id, &revision, Some(profile))
                                },
                            )
                        }),
                };
                let _ = reply.send(result);
            }
        }
    }
}

fn preview_restore(
    store: &mut Store,
    archive: &PreparedArchive,
) -> Result<RestorePreview, ArchiveError> {
    let revision = store.connection.total_changes();
    let transaction = store.connection.transaction()?;
    let mut statement = transaction.prepare("SELECT id FROM profile")?;
    let profiles = statement
        .query_map([], |row| Ok(uuid::Uuid::from_bytes(row.get(0)?)))?
        .collect::<Result<std::collections::BTreeSet<_>, _>>()?;
    let has_catalog = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM media UNION ALL SELECT 1 FROM saga)",
        [],
        |row| row.get(0),
    )?;
    let confirmation =
        confirmation_level(&profiles, has_catalog, &archive.dataset().profile_ids()?);
    drop(statement);
    transaction.commit()?;
    Ok(RestorePreview {
        confirmation,
        revision,
    })
}

fn restore(store: &mut Store, request: RestoreRequest) -> Result<ProfileState, ArchiveError> {
    if preview_restore(store, &request.archive)? != request.preview {
        return Err(ArchiveError::DestinationChanged);
    }
    if request.confirmed != request.preview.confirmation {
        return Err(ArchiveError::ConfirmationRequired);
    }
    // This job retains the worker through safety publication and replacement.
    let snapshot = PortableSnapshot::capture(
        &mut store.connection,
        &request.backup_directory,
        request.exported_at,
    )?;
    let safety = snapshot.publish_verified(&request.backup_directory, BackupKind::Safety)?;
    let restored = store.replace_from_archive(&request.archive)?;
    if BackupDirectory::open(request.backup_directory)
        .and_then(|backups| backups.prune_safety_except(&safety))
        .is_err()
    {
        eprintln!("Vault could not prune older safety backups.");
    }
    Ok(restored)
}

pub struct Profiles {
    sender: Mutex<Option<SyncSender<Submission>>>,
    worker: Mutex<Option<Worker>>,
    epoch: Arc<AtomicU64>,
}

impl Profiles {
    pub fn data_epoch(&self) -> u64 {
        self.epoch.load(Ordering::Acquire)
    }

    pub async fn change_saga(&self, change: SagaChange) -> Result<(), FoundationError> {
        self.catalog_request(|reply| Job::ChangeSaga(change, reply))
            .await
    }

    pub async fn list_collections(
        &self,
        expected: ProfileContext,
        entry: Option<uuid::Uuid>,
    ) -> Result<Vec<foundation::CollectionSummary>, FoundationError> {
        self.catalog_request(|reply| Job::ListCollections(expected, entry, reply))
            .await
    }

    pub async fn list_sagas(
        &self,
        work: Option<uuid::Uuid>,
        search: Option<String>,
    ) -> Result<Vec<foundation::SagaSummary>, FoundationError> {
        self.catalog_request(|reply| Job::ListSagas(work, search, reply))
            .await
    }

    pub async fn read_saga(
        &self,
        saga: uuid::Uuid,
    ) -> Result<foundation::SagaDetail, CatalogError> {
        self.catalog_request(|reply| Job::ReadSaga(saga, reply))
            .await
    }

    pub async fn change_personal(
        &self,
        context: ProfileContext,
        change: PersonalChange,
    ) -> Result<(), FoundationError> {
        self.catalog_request(|reply| Job::ChangePersonal(context, change, reply))
            .await
    }

    pub async fn read_sort(
        &self,
        context: ProfileContext,
        scope: SortScope,
    ) -> Result<Vec<SortKey>, FoundationError> {
        self.catalog_request(|reply| Job::ReadSort(context, scope, reply))
            .await
    }

    pub async fn capture_portable(
        &self,
        staging_directory: PathBuf,
        exported_at: String,
    ) -> Result<PortableSnapshot, ArchiveError> {
        self.catalog_request(|reply| Job::CapturePortable(staging_directory, exported_at, reply))
            .await
    }

    pub async fn preview_restore(
        &self,
        archive: Arc<PreparedArchive>,
    ) -> Result<RestorePreview, ArchiveError> {
        self.catalog_request(|reply| Job::PreviewRestore(archive, reply))
            .await
    }

    pub async fn restore_portable(
        &self,
        archive: Arc<PreparedArchive>,
        preview: RestorePreview,
        confirmed: ConfirmationLevel,
        backup_directory: PathBuf,
        exported_at: String,
    ) -> Result<ProfileState, ArchiveError> {
        self.catalog_request(|reply| {
            Job::Restore(
                Box::new(RestoreRequest {
                    archive,
                    preview,
                    confirmed,
                    backup_directory,
                    exported_at,
                }),
                reply,
            )
        })
        .await
    }

    /// Starts the SQLite owner and waits for schema validation. Call from a blocking context.
    pub fn start(path: PathBuf) -> Result<Self, ProfileError> {
        let (sender, jobs) = mpsc::sync_channel::<Submission>(QUEUE_CAPACITY);
        let (ready, startup) = mpsc::sync_channel(0);
        let epoch = Arc::new(AtomicU64::new(0));
        let worker_epoch = Arc::clone(&epoch);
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
                    let mut reviews = Reviews::default();
                    for submission in jobs {
                        if submission.epoch == worker_epoch.load(Ordering::Acquire) {
                            submission
                                .job
                                .execute(&mut store, &mut reviews, &worker_epoch);
                        }
                    }
                }
                store.close()
            })
            .map_err(|_| ProfileError::Unavailable)?;

        match startup.recv().unwrap_or(Err(ProfileError::Internal)) {
            Ok(()) => Ok(Self {
                sender: Mutex::new(Some(sender)),
                worker: Mutex::new(Some(worker)),
                epoch,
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

    pub async fn list_catalog(&self, query: CatalogQuery) -> Result<CatalogPage, CatalogError> {
        self.catalog_request(|reply| Job::ListCatalog(query, reply))
            .await
    }

    pub async fn capture_csv_catalog(
        &self,
        query: CatalogQuery,
    ) -> Result<crate::csv_transfer::CsvSnapshot, CatalogError> {
        self.catalog_request(|reply| Job::CaptureCsvCatalog(query, reply))
            .await
    }

    pub async fn review_csv(
        &self,
        rows: Vec<crate::csv_transfer::ParsedRow>,
    ) -> Result<
        (
            crate::csv_transfer::CsvPlan,
            Vec<crate::csv_transfer::CsvReviewRow>,
        ),
        CatalogError,
    > {
        self.catalog_request(|reply| Job::ReviewCsv(rows, reply))
            .await
    }

    pub async fn confirm_csv(
        &self,
        plan: Arc<crate::csv_transfer::CsvPlan>,
        decisions: Vec<crate::csv_transfer::CsvDecision>,
    ) -> Result<u32, CatalogError> {
        self.catalog_request(|reply| Job::ConfirmCsv(plan, decisions, reply))
            .await
    }

    pub async fn pick_catalog(&self, query: CatalogQuery) -> Result<Option<String>, CatalogError> {
        self.catalog_request(|reply| Job::PickCatalog(query, reply))
            .await
    }

    pub async fn get_media(&self, id: String) -> Result<Media, CatalogError> {
        self.catalog_request(|reply| Job::GetMedia(id, reply)).await
    }

    pub async fn list_external_sources(
        &self,
        id: String,
    ) -> Result<Vec<ExternalSource>, CatalogError> {
        self.catalog_request(|reply| Job::ListExternalSources(id, reply))
            .await
    }

    #[cfg(test)]
    pub(crate) async fn resolve_external(
        &self,
        verified: VerifiedPreview,
        destination: ExternalDestination,
    ) -> Result<ExternalPreview, ExternalError> {
        self.catalog_request(|reply| {
            Job::ResolveExternal(Box::new(verified), destination, None, None, reply)
        })
        .await
    }

    pub(crate) async fn resolve_external_for_context(
        &self,
        verified: VerifiedPreview,
        destination: ExternalDestination,
        context: Option<ProfileContext>,
        lease: Option<PreviewLease>,
    ) -> Result<ExternalPreview, ExternalError> {
        self.catalog_request(|reply| {
            Job::ResolveExternal(Box::new(verified), destination, Some(context), lease, reply)
        })
        .await
    }

    #[cfg(test)]
    pub(crate) async fn confirm_external(
        &self,
        request: ExternalConfirmation,
        verified: VerifiedPreview,
        cover: Option<(CoverScope, PreparedCover)>,
    ) -> Result<ExternalConfirmationResult, ExternalError> {
        self.confirm_prepared_external(request, verified, cover, None)
            .await
    }

    pub(crate) async fn confirm_prepared_external(
        &self,
        request: ExternalConfirmation,
        verified: VerifiedPreview,
        cover: Option<(CoverScope, PreparedCover)>,
        lease: Option<PreviewLease>,
    ) -> Result<ExternalConfirmationResult, ExternalError> {
        self.catalog_request(|reply| {
            Job::ConfirmExternal(Box::new(request), Box::new(verified), cover, lease, reply)
        })
        .await
    }

    pub async fn create_media(&self, input: MediaInput) -> Result<Media, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| {
            Job::SaveMedia(
                None,
                Box::new(input),
                CoverChange::Keep,
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .await
    }

    pub(crate) async fn confirm_enrichment(
        &self,
        request: EnrichmentConfirmation,
        verified: VerifiedPreview,
        cover: Option<PreparedCover>,
        lease: PreviewLease,
    ) -> Result<EnrichmentResult, ExternalError> {
        self.catalog_request(|reply| {
            Job::ConfirmEnrichment(Box::new(request), Box::new(verified), cover, lease, reply)
        })
        .await
    }

    pub async fn update_media(&self, id: String, input: MediaInput) -> Result<Media, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| {
            Job::SaveMedia(
                Some(id),
                Box::new(input),
                CoverChange::Keep,
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .await
    }

    pub async fn save_media_with_cover(
        &self,
        id: Option<String>,
        input: MediaInput,
        cover: CoverChange,
        expected: Option<ProfileContext>,
    ) -> Result<Media, CatalogError> {
        self.save_media_with_sagas(id, input, cover, Some(expected), WorkSagaChanges::default())
            .await
    }

    pub async fn save_media_with_sagas(
        &self,
        id: Option<String>,
        input: MediaInput,
        cover: CoverChange,
        expected: Option<Option<ProfileContext>>,
        sagas: WorkSagaChanges,
    ) -> Result<Media, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| {
            Job::SaveMedia(id, Box::new(input), cover, expected, sagas, reply)
        })
        .await
    }

    pub async fn review_identity(
        &self,
        action: IdentityAction,
        input: MediaInput,
        expected: Option<ProfileContext>,
    ) -> Result<IdentityReview, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| Job::ReviewIdentity(action, Box::new(input), expected, reply))
            .await
    }

    pub async fn confirm_identity(
        &self,
        action: IdentityAction,
        input: MediaInput,
        expected: Option<ProfileContext>,
        token: String,
        decision: IdentityDecision,
        cover: Option<IdentityCover>,
    ) -> Result<Media, CatalogError> {
        self.confirm_identity_with_sagas(
            action,
            input,
            expected,
            token,
            decision,
            (cover, WorkSagaChanges::default()),
        )
        .await
    }

    pub async fn confirm_identity_with_sagas(
        &self,
        action: IdentityAction,
        input: MediaInput,
        expected: Option<ProfileContext>,
        token: String,
        decision: IdentityDecision,
        (cover, sagas): (Option<IdentityCover>, WorkSagaChanges),
    ) -> Result<Media, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| {
            Job::ConfirmIdentity(
                action,
                Box::new(input),
                expected,
                token,
                decision,
                cover,
                sagas,
                reply,
            )
        })
        .await
    }

    pub async fn delete_media(&self, id: String) -> Result<(), CatalogError> {
        self.catalog_request(|reply| Job::DeleteMedia(id, reply))
            .await
    }

    pub async fn list_genres(&self) -> Result<Vec<String>, CatalogError> {
        self.catalog_request(Job::ListGenres).await
    }

    pub async fn dashboard(
        &self,
        expected: ProfileContext,
        limit: u32,
    ) -> Result<DashboardSummary, CatalogError> {
        self.catalog_request(|reply| Job::Dashboard(expected, limit, reply))
            .await
    }

    pub async fn list_library(
        &self,
        query: LibraryQuery,
        expected: ProfileContext,
    ) -> Result<CatalogPage, CatalogError> {
        self.catalog_request(|reply| Job::ListLibrary(query, expected, reply))
            .await
    }

    pub async fn pick_library(
        &self,
        query: LibraryQuery,
        expected: ProfileContext,
    ) -> Result<Option<String>, CatalogError> {
        self.catalog_request(|reply| Job::PickLibrary(query, expected, reply))
            .await
    }

    pub async fn add_to_library(
        &self,
        id: String,
        expected: ProfileContext,
    ) -> Result<LibraryAddResult, CatalogError> {
        self.catalog_request(|reply| Job::AddToLibrary(id, expected, reply))
            .await
    }

    pub async fn create_and_add_to_library(
        &self,
        input: MediaInput,
        expected: ProfileContext,
    ) -> Result<LibraryAddResult, CatalogError> {
        self.create_and_add_with_cover(input, expected, None).await
    }

    pub async fn create_and_add_with_cover(
        &self,
        input: MediaInput,
        expected: ProfileContext,
        cover: Option<(CoverScope, PreparedCover)>,
    ) -> Result<LibraryAddResult, CatalogError> {
        self.create_and_add_with_sagas(input, expected, cover, WorkSagaChanges::default())
            .await
    }

    pub async fn create_and_add_with_sagas(
        &self,
        input: MediaInput,
        expected: ProfileContext,
        cover: Option<(CoverScope, PreparedCover)>,
        sagas: WorkSagaChanges,
    ) -> Result<LibraryAddResult, CatalogError> {
        identity::check_input_size(&input)?;
        self.catalog_request(|reply| {
            Job::CreateAndAddToLibrary(Box::new(input), expected, cover, sagas, reply)
        })
        .await
    }

    pub async fn remove_from_library(
        &self,
        id: String,
        expected: ProfileContext,
    ) -> Result<(), CatalogError> {
        self.catalog_request(|reply| Job::RemoveFromLibrary(id, expected, reply))
            .await
    }

    pub async fn update_library_tracking(
        &self,
        entry_id: String,
        expected: ProfileContext,
        change: TrackingChange,
    ) -> Result<Media, CatalogError> {
        self.catalog_request(|reply| Job::UpdateLibraryTracking(entry_id, expected, change, reply))
            .await
    }

    pub async fn set_personal_cover(
        &self,
        entry_id: String,
        expected: ProfileContext,
        cover: CoverChange,
    ) -> Result<Media, CatalogError> {
        self.catalog_request(|reply| Job::SetPersonalCover(entry_id, expected, cover, reply))
            .await
    }

    pub async fn read_cover(
        &self,
        media_id: String,
        scope: CoverScope,
        revision: String,
        expected: Option<ProfileContext>,
    ) -> Result<Vec<u8>, CatalogError> {
        self.catalog_request(|reply| Job::ReadCover(media_id, scope, revision, expected, reply))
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
        let (reply, result) = oneshot::channel();
        let epoch = self.admit(Job::Profile { request, reply })?;
        result.await.map_err(|_| self.closed_reply(epoch))?
    }

    #[cfg(test)]
    fn submit(&self, request: Request) -> Result<oneshot::Receiver<Reply>, ProfileError> {
        let (reply, result) = oneshot::channel();
        self.admit(Job::Profile { request, reply })?;
        Ok(result)
    }

    async fn catalog_request<T, E: From<ProfileError>>(
        &self,
        build_job: impl FnOnce(oneshot::Sender<Result<T, E>>) -> Job,
    ) -> Result<T, E> {
        let (reply, result) = oneshot::channel();
        let epoch = self.admit(build_job(reply))?;
        result.await.map_err(|_| self.closed_reply(epoch))?
    }

    fn closed_reply(&self, epoch: u64) -> ProfileError {
        if self.epoch.load(Ordering::Acquire) == epoch {
            ProfileError::Internal
        } else {
            ProfileError::StaleContext
        }
    }

    fn admit(&self, job: Job) -> Result<u64, ProfileError> {
        let sender = self.sender.try_lock().map_err(|error| match error {
            TryLockError::WouldBlock => ProfileError::Busy,
            TryLockError::Poisoned(_) => ProfileError::Internal,
        })?;
        let epoch = self.epoch.load(Ordering::Acquire);
        sender
            .as_ref()
            .ok_or(ProfileError::Unavailable)?
            .try_send(Submission { job, epoch })
            .map_err(|error| match error {
                TrySendError::Full(_) => ProfileError::Busy,
                TrySendError::Disconnected(_) => ProfileError::Unavailable,
            })?;
        Ok(epoch)
    }
}
