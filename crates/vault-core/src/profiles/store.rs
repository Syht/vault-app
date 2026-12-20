use std::path::Path;

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior};
use uuid::{Uuid, Variant};

use crate::catalog::CatalogError;
use crate::discovery::{ExternalDestination, ExternalError};
use crate::portability::{ArchiveError, PreparedArchive};

use super::{Profile, ProfileContext, ProfileError, ProfileState, schema};

pub(super) enum Mutation {
    Create(String),
    Select(String),
    Delete { profile_id: String, confirmed: bool },
}

pub(super) struct Store {
    pub(super) connection: Connection,
    generation: u64,
}

impl Store {
    pub(super) fn replace_from_archive(
        &mut self,
        archive: &PreparedArchive,
    ) -> Result<ProfileState, ArchiveError> {
        let next_generation = self
            .generation
            .checked_add(1)
            .ok_or(ProfileError::Internal)?;
        let path = archive.database_path();
        let path = path.to_str().ok_or(ProfileError::Unavailable)?;
        self.connection
            .execute("ATTACH DATABASE ?1 AS prepared", [path])?;
        let result = (|| {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let previous = active_profile(&transaction)?;
            transaction.execute_batch(
                "DELETE FROM active_profile;
                 DELETE FROM profile;
                 DELETE FROM media;
                 DELETE FROM saga;
                 INSERT INTO profile SELECT * FROM prepared.profile;
                 INSERT INTO media SELECT * FROM prepared.media;
                 INSERT INTO media_contributor SELECT * FROM prepared.media_contributor;
                 INSERT INTO media_genre SELECT * FROM prepared.media_genre;
                 INSERT INTO library_entry SELECT * FROM prepared.library_entry;
                 INSERT INTO media_cover SELECT * FROM prepared.media_cover;
                 INSERT INTO personal_cover SELECT * FROM prepared.personal_cover;
                 INSERT INTO external_reference SELECT * FROM prepared.external_reference;
                 INSERT INTO field_attribution SELECT * FROM prepared.field_attribution;
                 INSERT INTO saga SELECT * FROM prepared.saga;
                 INSERT INTO saga_member SELECT * FROM prepared.saga_member;
                 INSERT INTO personal_collection SELECT * FROM prepared.personal_collection;
                 INSERT INTO collection_member SELECT * FROM prepared.collection_member;
                 INSERT INTO profile_sort_criterion SELECT * FROM prepared.profile_sort_criterion;",
            )?;
            let profiles = archive.dataset().profile_ids()?;
            let active = previous.filter(|id| profiles.contains(id)).or_else(|| {
                (profiles.len() == 1)
                    .then(|| profiles.first().copied())
                    .flatten()
            });
            if let Some(active) = active {
                set_active(&transaction, active)?;
            }
            let state = read_state(&transaction, context(active, next_generation))?;
            transaction.commit()?;
            Ok::<_, ArchiveError>(state)
        })();
        let detached = self.connection.execute_batch("DETACH DATABASE prepared");
        if result.is_ok() {
            self.generation = next_generation;
        } else {
            detached?;
        }
        result
    }

    pub(super) fn open(path: &Path) -> Result<Self, ProfileError> {
        let mut connection = schema::open(path)?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut generation = 0;
        if active_profile(&transaction)?.is_none() {
            let mut query = transaction.prepare("SELECT id FROM profile LIMIT 2")?;
            let mut rows = query.query([])?;
            if let Some(first) = rows.next()? {
                let id = Uuid::from_bytes(first.get(0)?);
                if rows.next()?.is_none() {
                    set_active(&transaction, id)?;
                    generation = 1;
                }
            }
        }
        transaction.commit()?;
        Ok(Self {
            connection,
            generation,
        })
    }

    pub(super) fn get(&mut self) -> Result<ProfileState, ProfileError> {
        let transaction = self.connection.transaction()?;
        let active = active_profile(&transaction)?;
        let state = read_state(&transaction, context(active, self.generation))?;
        transaction.commit()?;
        Ok(state)
    }

    pub(super) fn mutate(
        &mut self,
        expected: Option<&ProfileContext>,
        mutation: Mutation,
    ) -> Result<ProfileState, ProfileError> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let previous = check_context(&transaction, self.generation, expected)?;
        let active = apply(&transaction, previous, mutation)?;
        let generation = if previous == active {
            self.generation
        } else {
            self.generation
                .checked_add(1)
                .ok_or(ProfileError::Internal)?
        };
        let state = read_state(&transaction, context(active, generation))?;
        transaction.commit()?;
        self.generation = generation;
        Ok(state)
    }

    pub(super) fn close(self) -> Result<(), ProfileError> {
        self.connection.close().map_err(|(_, error)| error.into())
    }

    pub(super) fn with_library_context<T>(
        &mut self,
        expected: &ProfileContext,
        behavior: TransactionBehavior,
        run: impl FnOnce(&Transaction<'_>, Uuid) -> Result<T, CatalogError>,
    ) -> Result<T, CatalogError> {
        self.with_profile_context(Some(Some(expected)), behavior, |transaction, profile| {
            run(transaction, profile.ok_or(ProfileError::StaleContext)?)
        })
    }

    pub(super) fn with_external_destination<T>(
        &mut self,
        destination: &ExternalDestination,
        expected_context: Option<Option<&ProfileContext>>,
        behavior: TransactionBehavior,
        run: impl FnOnce(&Transaction<'_>, Option<Uuid>) -> Result<T, ExternalError>,
    ) -> Result<T, ExternalError> {
        match destination {
            ExternalDestination::Catalog | ExternalDestination::Enrichment(_) => self
                .with_profile_context(expected_context, behavior, |transaction, _| {
                    run(transaction, None)
                }),
            ExternalDestination::Library(expected) => {
                if expected_context.is_some_and(|context| context != Some(expected)) {
                    return Err(ProfileError::StaleContext.into());
                }
                self.with_profile_context(Some(Some(expected)), behavior, |transaction, profile| {
                    run(
                        transaction,
                        Some(profile.ok_or(ProfileError::StaleContext)?),
                    )
                })
            }
        }
    }

    pub(super) fn with_profile_context<T, E>(
        &mut self,
        expected: Option<Option<&ProfileContext>>,
        behavior: TransactionBehavior,
        run: impl FnOnce(&Transaction<'_>, Option<Uuid>) -> Result<T, E>,
    ) -> Result<T, E>
    where
        E: From<ProfileError> + From<rusqlite::Error>,
    {
        let transaction = self.connection.transaction_with_behavior(behavior)?;
        let profile = match expected {
            Some(expected) => check_context(&transaction, self.generation, expected)?,
            None => None,
        };
        let result = run(&transaction, profile)?;
        transaction.commit()?;
        Ok(result)
    }

    pub(super) fn cover_context_validator(
        &self,
        expected: Option<Option<ProfileContext>>,
    ) -> impl FnOnce(&Transaction<'_>) -> Result<(), ProfileError> + use<> {
        let generation = self.generation;
        move |transaction| {
            if let Some(expected) = expected {
                check_context(transaction, generation, expected.as_ref())?;
            }
            Ok(())
        }
    }
}

fn active_profile(connection: &Connection) -> Result<Option<Uuid>, ProfileError> {
    let active = connection
        .query_row("SELECT profile_id FROM active_profile", [], |row| {
            row.get(0)
        })
        .optional()?;
    Ok(active.map(Uuid::from_bytes))
}

fn check_context(
    connection: &Connection,
    generation: u64,
    expected: Option<&ProfileContext>,
) -> Result<Option<Uuid>, ProfileError> {
    let active = active_profile(connection)?;
    if context(active, generation).as_ref() != expected {
        return Err(ProfileError::StaleContext);
    }
    Ok(active)
}

fn context(active: Option<Uuid>, generation: u64) -> Option<ProfileContext> {
    active.map(|id| ProfileContext {
        profile_id: id.to_string(),
        generation: generation.to_string(),
    })
}

fn read_state(
    connection: &Connection,
    active: Option<ProfileContext>,
) -> Result<ProfileState, ProfileError> {
    let mut statement =
        connection.prepare("SELECT id, name, created_at FROM profile ORDER BY created_at, id")?;
    let profiles = statement
        .query_map([], |row| {
            Ok(Profile {
                id: Uuid::from_bytes(row.get(0)?).to_string(),
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(ProfileState { profiles, active })
}

fn set_active(connection: &Connection, profile_id: Uuid) -> Result<(), ProfileError> {
    connection.execute(
        "INSERT INTO active_profile (singleton, profile_id) VALUES (1, ?1)
         ON CONFLICT(singleton) DO UPDATE SET profile_id = excluded.profile_id",
        [profile_id.as_bytes().as_slice()],
    )?;
    Ok(())
}

fn existing_id(connection: &Connection, profile_id: &str) -> Result<Uuid, ProfileError> {
    let id = Uuid::parse_str(profile_id).map_err(|_| ProfileError::InvalidProfileId)?;
    if id.get_version_num() != 4
        || id.get_variant() != Variant::RFC4122
        || id.to_string() != profile_id
    {
        return Err(ProfileError::InvalidProfileId);
    }
    let exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM profile WHERE id = ?1)",
        [id.as_bytes().as_slice()],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(ProfileError::MissingProfile);
    }
    Ok(id)
}

fn apply(
    connection: &Connection,
    previous: Option<Uuid>,
    mutation: Mutation,
) -> Result<Option<Uuid>, ProfileError> {
    match mutation {
        Mutation::Create(name) => {
            let name = name.trim();
            if name.is_empty() || name.contains('\0') {
                return Err(ProfileError::InvalidName);
            }
            let id = Uuid::new_v4();
            connection.execute(
                "INSERT INTO profile (id, name) VALUES (?1, ?2)",
                (id.as_bytes().as_slice(), name),
            )?;
            set_active(connection, id)?;
            Ok(Some(id))
        }
        Mutation::Select(profile_id) => {
            let id = existing_id(connection, &profile_id)?;
            if previous != Some(id) {
                set_active(connection, id)?;
            }
            Ok(Some(id))
        }
        Mutation::Delete {
            profile_id,
            confirmed,
        } => {
            if !confirmed {
                return Err(ProfileError::ConfirmationRequired);
            }
            let id = existing_id(connection, &profile_id)?;
            let replacement = connection
                .query_row(
                    "SELECT id FROM profile WHERE id <> ?1 ORDER BY created_at, id LIMIT 1",
                    [id.as_bytes().as_slice()],
                    |row| row.get(0),
                )
                .optional()?
                .map(Uuid::from_bytes)
                .ok_or(ProfileError::LastProfile)?;
            let active = if previous == Some(id) {
                set_active(connection, replacement)?;
                Some(replacement)
            } else {
                previous
            };
            connection.execute(
                "DELETE FROM profile WHERE id = ?1",
                [id.as_bytes().as_slice()],
            )?;
            Ok(active)
        }
    }
}
