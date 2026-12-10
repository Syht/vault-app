use crate::contract::{CommandError, Entry, Profile};
use image::{ImageFormat, ImageReader, Limits};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{io::Cursor, path::Path, time::Duration};

pub const EXCHANGE_LIMIT: usize = 2 * 1024 * 1024;
const COVER_LIMIT: usize = 256 * 1024;
const ENTRY_LIMIT: usize = 32;

pub struct Library(Connection);

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Exchange {
    version: u8,
    profile: String,
    manga: Vec<PortableManga>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct PortableManga {
    title: String,
    progress: u32,
    cover: Option<Vec<u8>>,
}

impl Library {
    pub fn open(path: &Path) -> Result<Self, CommandError> {
        let mut connection = Connection::open(path)?;
        connection.busy_timeout(Duration::from_secs(2))?;
        connection.pragma_update(None, "foreign_keys", true)?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let version: u32 =
            transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
        match version {
            0 => transaction.execute_batch(include_str!("schema.sql"))?,
            1 => {}
            _ => {
                return Err(CommandError::new(
                    "storageVersion",
                    "Unknown database version.",
                ))
            }
        }
        transaction.commit()?;
        Ok(Self(connection))
    }

    pub fn profiles(&self) -> Result<Vec<Profile>, CommandError> {
        let mut query = self.0.prepare("SELECT id, name FROM profile ORDER BY id")?;
        let rows = query.query_map([], |row| {
            Ok(Profile {
                id: row.get::<_, i64>(0)?.to_string(),
                name: row.get(1)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn create_profile(&self, name: String) -> Result<Profile, CommandError> {
        let name = text(&name, 80)?;
        insert_profile(&self.0, name)
    }

    pub fn entries(&self, profile_id: String) -> Result<Vec<Entry>, CommandError> {
        let mut query = self.0.prepare(
            "SELECT e.id, m.title, e.progress, c.entry_id IS NOT NULL
             FROM entry e JOIN manga m ON m.id = e.manga_id
             LEFT JOIN cover c ON c.entry_id = e.id WHERE e.profile_id = ?1 ORDER BY e.id",
        )?;
        let rows = query.query_map([id(&profile_id)?], entry_from_row)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn create_manga(
        &mut self,
        profile_id: String,
        title: String,
        cover: Option<Vec<u8>>,
        fail_late: bool,
    ) -> Result<Entry, CommandError> {
        let profile_id = id(&profile_id)?;
        let manga = PortableManga {
            title,
            progress: 0,
            cover,
        };
        validate_manga(&manga)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let entry = insert_manga(&transaction, profile_id, &manga)?;
        if fail_late {
            transaction.rollback()?;
            return Err(CommandError::new(
                "rollbackDemo",
                "All writes were rolled back deliberately.",
            ));
        }
        transaction.commit()?;
        Ok(entry)
    }

    pub fn update_progress(
        &mut self,
        entry_id: String,
        progress: u32,
    ) -> Result<Entry, CommandError> {
        let entry_id = id(&entry_id)?;
        validate_progress(progress)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if transaction.execute(
            "UPDATE entry SET progress = ?2 WHERE id = ?1",
            params![entry_id, progress],
        )? == 0
        {
            return Err(CommandError::new(
                "notFound",
                "The library entry does not exist.",
            ));
        }
        let entry = transaction.query_row(
            "SELECT e.id, m.title, e.progress, c.entry_id IS NOT NULL
             FROM entry e JOIN manga m ON m.id = e.manga_id
             LEFT JOIN cover c ON c.entry_id = e.id WHERE e.id = ?1",
            [entry_id],
            entry_from_row,
        )?;
        transaction.commit()?;
        Ok(entry)
    }

    pub fn cover(&self, entry_id: String) -> Result<Option<Vec<u8>>, CommandError> {
        Ok(self
            .0
            .query_row(
                "SELECT image FROM cover WHERE entry_id = ?1",
                [id(&entry_id)?],
                |row| row.get(0),
            )
            .optional()?)
    }

    pub fn export(&mut self, profile_id: String) -> Result<Vec<u8>, CommandError> {
        let profile_id = id(&profile_id)?;
        let transaction = self.0.transaction()?;
        let profile = transaction
            .query_row(
                "SELECT name FROM profile WHERE id = ?1",
                [profile_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or_else(|| CommandError::new("notFound", "The profile does not exist."))?;
        let manga = {
            let mut query = transaction.prepare(
                "SELECT m.title, e.progress, c.image FROM entry e JOIN manga m ON m.id = e.manga_id
                 LEFT JOIN cover c ON c.entry_id = e.id WHERE e.profile_id = ?1 ORDER BY e.id LIMIT ?2",
            )?;
            let rows = query.query_map(params![profile_id, ENTRY_LIMIT as i64 + 1], |row| {
                Ok(PortableManga {
                    title: row.get(0)?,
                    progress: row.get(1)?,
                    cover: row.get(2)?,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        transaction.commit()?;
        if manga.len() > ENTRY_LIMIT {
            return Err(exchange_limit());
        }
        let bytes = serde_json::to_vec(&Exchange {
            version: 1,
            profile,
            manga,
        })
        .map_err(|_| invalid_exchange())?;
        if bytes.len() > EXCHANGE_LIMIT {
            return Err(exchange_limit());
        }
        Ok(bytes)
    }

    pub fn import(&mut self, bytes: Vec<u8>) -> Result<Profile, CommandError> {
        if bytes.len() > EXCHANGE_LIMIT {
            return Err(exchange_limit());
        }
        let exchange: Exchange = serde_json::from_slice(&bytes).map_err(|_| invalid_exchange())?;
        if exchange.version != 1 || exchange.manga.len() > ENTRY_LIMIT {
            return Err(invalid_exchange());
        }
        let name = text(&exchange.profile, 80)?;
        for manga in &exchange.manga {
            validate_manga(manga)?;
        }
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let profile = insert_profile(&transaction, name)?;
        let profile_id = transaction.last_insert_rowid();
        for manga in &exchange.manga {
            insert_manga(&transaction, profile_id, manga)?;
        }
        transaction.commit()?;
        Ok(profile)
    }
}

fn insert_profile(connection: &Connection, name: &str) -> Result<Profile, CommandError> {
    connection.execute("INSERT INTO profile(name) VALUES (?1)", [name])?;
    Ok(Profile {
        id: connection.last_insert_rowid().to_string(),
        name: name.into(),
    })
}

fn insert_manga(
    connection: &Connection,
    profile_id: i64,
    manga: &PortableManga,
) -> Result<Entry, CommandError> {
    let title = text(&manga.title, 160)?;
    connection.execute(
        "INSERT INTO manga(title) VALUES (?1) ON CONFLICT(title) DO NOTHING",
        [title],
    )?;
    let manga_id: i64 =
        connection.query_row("SELECT id FROM manga WHERE title = ?1", [title], |row| {
            row.get(0)
        })?;
    let rows = connection.execute(
        "INSERT INTO entry(profile_id, manga_id, progress) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile_id, manga_id) DO NOTHING",
        params![profile_id, manga_id, manga.progress],
    )?;
    if rows == 0 {
        return Err(CommandError::new(
            "duplicate",
            "This manga is already in the profile's library.",
        ));
    }
    let entry_id = connection.last_insert_rowid();
    if let Some(cover) = &manga.cover {
        connection.execute(
            "INSERT INTO cover(entry_id, image) VALUES (?1, ?2)",
            params![entry_id, cover],
        )?;
    }
    Ok(Entry {
        id: entry_id.to_string(),
        title: title.into(),
        progress: manga.progress,
        has_cover: manga.cover.is_some(),
    })
}

fn entry_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Entry> {
    Ok(Entry {
        id: row.get::<_, i64>(0)?.to_string(),
        title: row.get(1)?,
        progress: row.get(2)?,
        has_cover: row.get(3)?,
    })
}

pub fn text(value: &str, max_chars: usize) -> Result<&str, CommandError> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max_chars || value.chars().any(char::is_control)
    {
        return Err(CommandError::new(
            "invalidText",
            "Use non-empty text within the field's length limit.",
        ));
    }
    Ok(value)
}

fn id(value: &str) -> Result<i64, CommandError> {
    match value.parse::<i64>() {
        Ok(id) if id > 0 => Ok(id),
        _ => Err(CommandError::new("invalidId", "The identifier is invalid.")),
    }
}

fn validate_progress(progress: u32) -> Result<(), CommandError> {
    if progress > 10000 {
        return Err(CommandError::new(
            "invalidProgress",
            "Progress must be between 0 and 10000 chapters.",
        ));
    }
    Ok(())
}

fn validate_manga(manga: &PortableManga) -> Result<(), CommandError> {
    text(&manga.title, 160)?;
    validate_progress(manga.progress)?;
    if let Some(cover) = &manga.cover {
        validate_cover(cover)?;
    }
    Ok(())
}

fn validate_cover(cover: &[u8]) -> Result<(), CommandError> {
    let invalid = || {
        CommandError::new(
            "invalidCover",
            "Use a JPEG, PNG or WebP cover up to 256 KiB and 1024 × 1024 pixels.",
        )
    };
    if cover.is_empty() || cover.len() > COVER_LIMIT {
        return Err(invalid());
    }
    let format = image::guess_format(cover).map_err(|_| invalid())?;
    if !matches!(
        format,
        ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::WebP
    ) {
        return Err(invalid());
    }
    let mut reader = ImageReader::with_format(Cursor::new(cover), format);
    let mut limits = Limits::default();
    limits.max_image_width = Some(1024);
    limits.max_image_height = Some(1024);
    limits.max_alloc = Some(16 * 1024 * 1024);
    reader.limits(limits);
    reader.decode().map_err(|_| invalid())?;
    Ok(())
}

fn exchange_limit() -> CommandError {
    CommandError::new(
        "exchangeLimit",
        "Exchange files are limited to 2 MiB and 32 manga.",
    )
}

fn invalid_exchange() -> CommandError {
    CommandError::new(
        "invalidExchange",
        "The file is not a supported Vault prototype exchange.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat};

    fn png() -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        DynamicImage::new_rgba8(1, 1)
            .write_to(&mut bytes, ImageFormat::Png)
            .unwrap();
        bytes.into_inner()
    }

    #[test]
    fn late_failure_rolls_back_manga_entry_and_cover() {
        let mut library = Library::open(Path::new(":memory:")).unwrap();
        let profile = library.create_profile("Reader".into()).unwrap();

        let error = library
            .create_manga(profile.id, "Akira".into(), Some(png()), true)
            .unwrap_err();
        assert_eq!("rollbackDemo", error.code);
        for table in ["manga", "entry", "cover"] {
            let count: u32 = library
                .0
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(0, count, "{table}");
        }
    }

    #[test]
    fn persists_progress_and_cover_and_transfers_them_between_databases() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("vault.sqlite");
        let cover = png();
        let profile_id = {
            let mut library = Library::open(&path).unwrap();
            let profile = library.create_profile("Reader".into()).unwrap();
            let entry = library
                .create_manga(
                    profile.id.clone(),
                    "Akira".into(),
                    Some(cover.clone()),
                    false,
                )
                .unwrap();
            library.update_progress(entry.id, 12).unwrap();
            profile.id
        };
        let mut library = Library::open(&path).unwrap();
        let entries = library.entries(profile_id.clone()).unwrap();
        assert_eq!(12, entries[0].progress);
        assert_eq!(
            Some(cover.clone()),
            library.cover(entries[0].id.clone()).unwrap()
        );

        let mut destination = Library::open(Path::new(":memory:")).unwrap();
        let imported = destination
            .import(library.export(profile_id.clone()).unwrap())
            .unwrap();
        assert_eq!("Reader", imported.name);
        let entries = destination.entries(imported.id.clone()).unwrap();
        assert_eq!("Akira", entries[0].title);
        assert_eq!(
            Some(cover.clone()),
            destination.cover(entries[0].id.clone()).unwrap()
        );
        destination
            .update_progress(entries[0].id.clone(), 13)
            .unwrap();
        let reimported = library
            .import(destination.export(imported.id).unwrap())
            .unwrap();
        let entries = library.entries(reimported.id).unwrap();
        assert_eq!(13, entries[0].progress);
        assert_eq!(Some(cover), library.cover(entries[0].id.clone()).unwrap());
        assert_eq!(12, library.entries(profile_id).unwrap()[0].progress);
    }

    #[test]
    fn invalid_profile_and_duplicate_import_do_not_leave_partial_data() {
        let mut library = Library::open(Path::new(":memory:")).unwrap();
        assert!(library
            .create_manga("999".into(), "Akira".into(), None, false)
            .is_err());
        let duplicated = br#"{"version":1,"profile":"Reader","manga":[{"title":"Akira","progress":0,"cover":null},{"title":"Akira","progress":1,"cover":null}]}"#;
        assert_eq!(
            "duplicate",
            library.import(duplicated.to_vec()).unwrap_err().code
        );
        assert!(library.profiles().unwrap().is_empty());
        let count: u32 = library
            .0
            .query_row("SELECT count(*) FROM manga", [], |row| row.get(0))
            .unwrap();
        assert_eq!(0, count);
    }
}
