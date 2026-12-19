use std::{fs::OpenOptions, io::ErrorKind, path::Path, time::Duration};

use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use sha2::{Digest, Sha256};

use super::ProfileError;
use crate::catalog::GENRES;

const SCHEMA_VERSION: i64 = 10;
const INITIAL_SCHEMA: &str = include_str!("schema.sql");
const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

pub(crate) fn open(path: &Path) -> Result<Connection, ProfileError> {
    // Reserve the file exclusively so an existing empty file is never mistaken for a new one.
    let new_file = match OpenOptions::new().write(true).create_new(true).open(path) {
        Ok(_) => true,
        Err(error) if error.kind() == ErrorKind::AlreadyExists => false,
        Err(_) => return Err(ProfileError::Unavailable),
    };
    open_database(path, new_file)
}

pub(crate) fn open_existing(path: &Path) -> Result<Connection, ProfileError> {
    open_database(path, false)
}

fn open_database(path: &Path, new_file: bool) -> Result<Connection, ProfileError> {
    let mut connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    if connection.is_readonly("main")? {
        return Err(ProfileError::Unavailable);
    }
    connection.busy_timeout(BUSY_TIMEOUT)?;
    connection.pragma_update(None, "foreign_keys", true)?;
    let foreign_keys: bool =
        connection.pragma_query_value(None, "foreign_keys", |row| row.get(0))?;
    if !foreign_keys {
        return Err(ProfileError::Internal);
    }

    let reference = Connection::open_in_memory()?;
    reference.execute_batch(INITIAL_SCHEMA)?;
    let expected = fingerprint(&reference)?;

    let behavior = if new_file {
        TransactionBehavior::Immediate
    } else {
        TransactionBehavior::Deferred
    };
    let transaction = connection.transaction_with_behavior(behavior)?;
    if new_file {
        transaction.execute_batch(INITIAL_SCHEMA)?;
        for code in GENRES {
            transaction.execute("INSERT INTO genre (code) VALUES (?1)", [code])?;
        }
        transaction.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    validate(&transaction, expected)?;
    transaction.commit()?;
    Ok(connection)
}

fn validate(connection: &Connection, expected: [u8; 32]) -> Result<(), ProfileError> {
    let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version != SCHEMA_VERSION || fingerprint(connection)? != expected {
        return Err(ProfileError::Incompatible);
    }

    let integrity: String =
        connection.pragma_query_value(None, "integrity_check", |row| row.get(0))?;
    if integrity != "ok" {
        return Err(ProfileError::Corrupt);
    }
    if connection
        .prepare("PRAGMA foreign_key_check")?
        .query([])?
        .next()?
        .is_some()
    {
        return Err(ProfileError::Corrupt);
    }
    let actual_genres = connection
        .prepare("SELECT code FROM genre")?
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<std::collections::BTreeSet<_>, _>>()?;
    if actual_genres.len() != GENRES.len()
        || !GENRES.iter().all(|code| actual_genres.contains(*code))
    {
        return Err(ProfileError::Corrupt);
    }
    Ok(())
}

fn fingerprint(connection: &Connection) -> Result<[u8; 32], ProfileError> {
    let mut statement = connection.prepare(
        "SELECT type, name, tbl_name, sql FROM main.sqlite_schema
         WHERE substr(name, 1, 7) COLLATE BINARY <> 'sqlite_'
         ORDER BY type COLLATE BINARY, name COLLATE BINARY",
    )?;
    let mut rows = statement.query([])?;
    let mut hash = Sha256::new();
    while let Some(row) = rows.next()? {
        for column in 0..4 {
            let field: Option<String> = row.get(column)?;
            match field {
                Some(field) => {
                    hash.update([1]);
                    hash.update((field.len() as u64).to_be_bytes());
                    hash.update(field.as_bytes());
                }
                None => hash.update([0]),
            }
        }
    }
    Ok(hash.finalize().into())
}
