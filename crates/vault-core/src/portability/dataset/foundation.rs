use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, Transaction};

use crate::profiles::foundation::{
    FoundationError, PersonalChange, SagaChange, SortKey, SortScope, apply_personal, apply_saga,
    read_sort,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::{DatasetError, parse_uuid, row_uuid};

impl From<FoundationError> for DatasetError {
    fn from(error: FoundationError) -> Self {
        Self::Foundation(error)
    }
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct PortableFoundation {
    pub(super) sagas: Vec<PortableSaga>,
    comments: Vec<PortableComment>,
    collections: Vec<PortableCollection>,
    collection_members: Vec<PortableMembership>,
    sorts: Vec<PortableSort>,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct PortableSaga {
    id: String,
    name: String,
    works: Vec<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableComment {
    entry: String,
    profile: String,
    text: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableCollection {
    id: String,
    profile: String,
    name: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableMembership {
    collection: String,
    entry: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableSort {
    profile: String,
    scope: SortScope,
    keys: Vec<SortKey>,
}

impl PortableFoundation {
    pub(super) fn capture(connection: &Connection) -> Result<Self, DatasetError> {
        let mut saga_members = connection
            .prepare("SELECT media_id FROM saga_member WHERE saga_id = ?1 ORDER BY position")?;
        let sagas = connection
            .prepare("SELECT id, name FROM saga ORDER BY id")?
            .query_map([], |row| {
                let id: [u8; 16] = row.get(0)?;
                let works = saga_members
                    .query_map([id.as_slice()], |row| row_uuid(row, 0))?
                    .collect::<Result<_, _>>()?;
                Ok(PortableSaga {
                    id: Uuid::from_bytes(id).to_string(),
                    name: row.get(1)?,
                    works,
                })
            })?
            .collect::<Result<_, _>>()?;
        let comments = connection
            .prepare(
                "SELECT id, profile_id, personal_comment FROM library_entry
                 WHERE personal_comment IS NOT NULL ORDER BY id",
            )?
            .query_map([], |row| {
                Ok(PortableComment {
                    entry: row_uuid(row, 0)?,
                    profile: row_uuid(row, 1)?,
                    text: row.get(2)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        let collections = connection
            .prepare("SELECT id, profile_id, name FROM personal_collection ORDER BY id")?
            .query_map([], |row| {
                Ok(PortableCollection {
                    id: row_uuid(row, 0)?,
                    profile: row_uuid(row, 1)?,
                    name: row.get(2)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        let collection_members = connection
            .prepare("SELECT collection_id, entry_id FROM collection_member ORDER BY collection_id, entry_id")?
            .query_map([], |row| {
                Ok(PortableMembership { collection: row_uuid(row, 0)?, entry: row_uuid(row, 1)? })
            })?
            .collect::<Result<_, _>>()?;
        let sorts = connection
            .prepare(
                "SELECT DISTINCT profile_id, scope FROM profile_sort_criterion ORDER BY profile_id, scope",
            )?
            .query_map([], |row| {
                let profile = Uuid::from_bytes(row.get(0)?);
                let scope = SortScope::from_code(row.get_ref(1)?.as_str()?)?;
                let keys = read_sort(connection, profile, scope)?;
                Ok(PortableSort { profile: profile.to_string(), scope, keys })
            })?
            .collect::<Result<_, _>>()?;
        Ok(Self {
            sagas,
            comments,
            collections,
            collection_members,
            sorts,
        })
    }

    pub(super) fn populate(&self, transaction: &Transaction<'_>) -> Result<(), DatasetError> {
        for saga in &self.sagas {
            let id = parse_uuid(&saga.id)?;
            apply_saga(
                transaction,
                SagaChange::Create {
                    id,
                    name: saga.name.clone(),
                },
            )?;
            let works = saga
                .works
                .iter()
                .map(|work| parse_uuid(work))
                .collect::<Result<_, _>>()?;
            apply_saga(transaction, SagaChange::ReplaceMembers { saga: id, works })?;
        }
        let mut comments = BTreeSet::new();
        for comment in &self.comments {
            let entry = parse_uuid(&comment.entry)?;
            if !comments.insert(entry) || comment.text.trim().is_empty() {
                return Err(DatasetError::Invalid);
            }
            apply_personal(
                transaction,
                parse_uuid(&comment.profile)?,
                PersonalChange::SetComment {
                    entry,
                    comment: Some(comment.text.clone()),
                },
            )?;
        }
        let mut owners = BTreeMap::new();
        for collection in &self.collections {
            let id = parse_uuid(&collection.id)?;
            let profile = parse_uuid(&collection.profile)?;
            apply_personal(
                transaction,
                profile,
                PersonalChange::CreateCollection {
                    id,
                    name: collection.name.clone(),
                },
            )?;
            owners.insert(id, profile);
        }
        for membership in &self.collection_members {
            let collection = parse_uuid(&membership.collection)?;
            let profile = *owners.get(&collection).ok_or(DatasetError::Invalid)?;
            apply_personal(
                transaction,
                profile,
                PersonalChange::SetMembership {
                    collection,
                    entry: parse_uuid(&membership.entry)?,
                    included: true,
                },
            )?;
        }
        let mut sorts = BTreeSet::new();
        for sort in &self.sorts {
            let profile = parse_uuid(&sort.profile)?;
            if sort.keys.is_empty() || !sorts.insert((profile, sort.scope)) {
                return Err(DatasetError::Invalid);
            }
            apply_personal(
                transaction,
                profile,
                PersonalChange::ReplaceSort {
                    scope: sort.scope,
                    keys: sort.keys.clone(),
                },
            )?;
        }
        Ok(())
    }
}
