use std::{
    collections::VecDeque,
    time::{Duration, Instant},
};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{covers::CoverRef, profiles::ProfileContext};

use super::{CatalogError, MediaDetails, MediaInput, PartialDate, store, titles::normalize_title};

const REVIEW_LIMIT: usize = 8;
const REVIEW_TTL: Duration = Duration::from_secs(30 * 60);
const INPUT_BYTES: usize = 512 * 1024;
const CANDIDATE_BYTES: usize = 1024 * 1024;
const REVIEW_BYTES: usize = 2 * 1024 * 1024 + 4096;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum IdentityAction {
    CreateCatalog,
    Edit { id: String },
    CreateLibrary,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum IdentityDecision {
    SaveDistinct,
    Reuse { id: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct IdentityCandidate {
    pub id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub release_date: Option<PartialDate>,
    pub details: MediaDetails,
    pub shared_cover: Option<CoverRef>,
    pub in_my_library: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct IdentityReview {
    pub token: String,
    pub candidates: Vec<IdentityCandidate>,
    pub removed_fields: Vec<String>,
}

#[derive(Serialize)]
pub(crate) struct ReviewFacts {
    pub(crate) candidates: Vec<IdentityCandidate>,
    pub(crate) removed_fields: Vec<String>,
    pub(crate) edited: Option<MediaInput>,
}

impl ReviewFacts {
    pub(crate) fn required(&self) -> bool {
        !self.candidates.is_empty() || !self.removed_fields.is_empty()
    }
}

struct PendingReview {
    token: Uuid,
    expires: Instant,
    fingerprint: [u8; 32],
}

#[derive(Default)]
pub(crate) struct Reviews(VecDeque<PendingReview>);

impl Reviews {
    pub(crate) fn issue(
        &mut self,
        action: &IdentityAction,
        input: &MediaInput,
        context: Option<&ProfileContext>,
        facts: ReviewFacts,
    ) -> Result<IdentityReview, CatalogError> {
        let fingerprint = review_fingerprint(action, input, context, &facts)?;
        self.0.retain(|entry| entry.expires > Instant::now());
        if self.0.len() >= REVIEW_LIMIT {
            self.0.pop_front();
        }
        let token = Uuid::new_v4();
        self.0.push_back(PendingReview {
            token,
            expires: Instant::now() + REVIEW_TTL,
            fingerprint,
        });
        Ok(IdentityReview {
            token: token.to_string(),
            candidates: facts.candidates,
            removed_fields: facts.removed_fields,
        })
    }

    pub(crate) fn verify(
        &self,
        token: &str,
        action: &IdentityAction,
        input: &MediaInput,
        context: Option<&ProfileContext>,
        facts: &ReviewFacts,
        decision: &IdentityDecision,
    ) -> Result<(), CatalogError> {
        let parsed = Uuid::parse_str(token).map_err(|_| CatalogError::ReviewExpired)?;
        let fingerprint = review_fingerprint(action, input, context, facts)?;
        if !self.0.iter().any(|entry| {
            entry.token == parsed
                && entry.expires > Instant::now()
                && entry.fingerprint == fingerprint
        }) {
            return Err(CatalogError::ReviewExpired);
        }
        if let IdentityDecision::Reuse { id } = decision
            && (matches!(action, IdentityAction::Edit { .. })
                || !facts.candidates.iter().any(|candidate| candidate.id == *id))
        {
            return Err(CatalogError::InvalidField("decision"));
        }
        Ok(())
    }

    pub(crate) fn consume(&mut self, token: &str) {
        if let Ok(parsed) = Uuid::parse_str(token) {
            self.0.retain(|entry| entry.token != parsed);
        }
    }
}

fn review_fingerprint(
    action: &IdentityAction,
    input: &MediaInput,
    context: Option<&ProfileContext>,
    facts: &ReviewFacts,
) -> Result<[u8; 32], CatalogError> {
    let identity_context = context.map(|context| (&context.profile_id, &context.generation));
    fingerprint(&(action, input, identity_context, facts))
}

pub(crate) fn check_input_size(input: &MediaInput) -> Result<(), CatalogError> {
    let encoded = serde_json::to_vec(input).map_err(|_| CatalogError::InvalidField("input"))?;
    if encoded.len() > INPUT_BYTES {
        return Err(CatalogError::InvalidField("input"));
    }
    Ok(())
}

pub(crate) fn fingerprint(value: &impl Serialize) -> Result<[u8; 32], CatalogError> {
    let data = serde_json::to_vec(value).map_err(|_| CatalogError::InvalidField("review"))?;
    if data.len() > REVIEW_BYTES {
        return Err(CatalogError::InvalidField("review"));
    }
    Ok(Sha256::digest(data).into())
}

pub(crate) fn facts(
    connection: &Connection,
    action: &IdentityAction,
    input: &MediaInput,
    profile: Option<Uuid>,
) -> Result<ReviewFacts, CatalogError> {
    let mut normalized = input.clone();
    super::validation::normalize_input(&mut normalized)?;
    let input = &normalized;
    let edited = if let IdentityAction::Edit { id } = action {
        Some(store::read_media(connection, store::media_id(id)?)?)
    } else {
        None
    };
    if edited
        .as_ref()
        .is_some_and(|current| current.input.details.media_type() != input.details.media_type())
    {
        return Err(CatalogError::ImmutableType);
    }
    let changed = edited.as_ref().is_none_or(|current| {
        normalize_title(&current.input.title) != normalize_title(&input.title)
            || normalized_optional(current.input.original_title.as_deref())
                != normalized_optional(input.original_title.as_deref())
            || current.input.release_date != input.release_date
    });
    let candidates = if changed {
        candidates(
            connection,
            input.details.media_type(),
            &input.title,
            input.original_title.as_deref(),
            input.release_date.as_ref(),
            edited.as_ref().map(|media| media.id.as_str()),
            profile,
        )?
    } else {
        Vec::new()
    };
    let removed_fields = edited
        .as_ref()
        .map_or_else(Vec::new, |current| removed_fields(&current.input, input));
    Ok(ReviewFacts {
        candidates,
        removed_fields,
        edited: edited.map(|media| media.input),
    })
}

pub(crate) fn contributor_key(name: &str) -> String {
    normalize_title(name)
}

fn normalized_optional(title: Option<&str>) -> Option<String> {
    title.map(normalize_title).filter(|title| !title.is_empty())
}

pub(crate) fn candidates(
    connection: &Connection,
    media_type: super::MediaType,
    title: &str,
    original_title: Option<&str>,
    date: Option<&PartialDate>,
    exclude: Option<&str>,
    profile: Option<Uuid>,
) -> Result<Vec<IdentityCandidate>, CatalogError> {
    let title = normalize_title(title);
    let original = normalized_optional(original_title);
    let ids = connection
        .prepare_cached(
            "SELECT id FROM media WHERE media_type = ?1 AND
         (normalized_title IN (?2, ?3) OR normalized_original_title IN (?2, ?3))
         ORDER BY normalized_title, id",
        )?
        .query_map((media_type.code(), title, original), |row| {
            row.get::<_, [u8; 16]>(0)
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut found = Vec::new();
    let mut payload_size = 0usize;
    for id in ids {
        let id = Uuid::from_bytes(id);
        if exclude.is_some_and(|exclude| exclude == id.to_string()) {
            continue;
        }
        let media = store::read_media(connection, id)?;
        let in_my_library = if let Some(profile) = profile {
            connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM library_entry WHERE media_id = ?1 AND profile_id = ?2)",
                (id.as_bytes().as_slice(), profile.as_bytes().as_slice()),
                |row| row.get(0),
            )?
        } else {
            false
        };
        let candidate = IdentityCandidate {
            id: media.id,
            title: media.input.title,
            original_title: media.input.original_title,
            release_date: media.input.release_date,
            details: media.input.details,
            shared_cover: media.shared_cover,
            in_my_library,
        };
        let encoded_size = serde_json::to_vec(&candidate)
            .map_err(|_| CatalogError::InvalidField("review"))?
            .len();
        payload_size = payload_size.saturating_add(encoded_size + 1);
        if payload_size > CANDIDATE_BYTES {
            return Err(CatalogError::InvalidField("review"));
        }
        found.push(candidate);
    }
    found.sort_by_key(|candidate| rank_dates(date, candidate.release_date.as_ref()));
    Ok(found)
}

fn rank_dates(left: Option<&PartialDate>, right: Option<&PartialDate>) -> u8 {
    match (left, right) {
        (Some(left), Some(right)) if left == right => 0,
        (Some(left), Some(right)) => match (left.bounds(), right.bounds()) {
            (Some((left_start, left_end)), Some((right_start, right_end)))
                if left_start <= right_end && right_start <= left_end =>
            {
                1
            }
            (Some(_), Some(_)) => 3,
            _ => 2,
        },
        _ => 2,
    }
}

fn removed_fields(before: &MediaInput, after: &MediaInput) -> Vec<String> {
    use super::MediaDetails;
    let mut removed = Vec::new();
    if before.end_date.is_some()
        && after.end_date.is_none()
        && !after.details.allows_end_date(after.release_state)
    {
        removed.push("end_date".to_owned());
    }
    if before.details.is_serialized() && !after.details.is_serialized() {
        if after.release_state.is_none()
            && !after.details.allows_release_state(before.release_state)
        {
            removed.push("release_state".to_owned());
        }
        if let MediaDetails::Manga { chapters_count, .. } = &before.details
            && chapters_count.is_some()
        {
            removed.push("chapters_count".to_owned());
        }
        if matches!(
            &before.details,
            MediaDetails::Manga {
                volume_count: Some(_),
                ..
            } | MediaDetails::Comics {
                volume_count: Some(_),
                ..
            }
        ) {
            removed.push("volume_count".to_owned());
        }
        removed.push("progress_dormant".to_owned());
    }
    removed
}

#[cfg(test)]
mod tests {
    use super::removed_fields;
    use crate::catalog::{MangaFormat, MediaDetails, PartialDate, ReleaseState, tests::input};

    #[test]
    fn warn_only_for_discarded_values_on_format_change() {
        let details = |format, count| MediaDetails::Manga {
            format,
            authors: vec![],
            illustrators: vec![],
            demographic: None,
            chapters_count: count,
            volume_count: count,
        };
        let mut before = input("Before", details(MangaFormat::Series, Some(0)));
        let mut after = input("After", details(MangaFormat::OneShot, None));
        before.release_state = Some(ReleaseState::Hiatus);
        assert_eq!(
            removed_fields(&before, &after),
            ["chapters_count", "volume_count", "progress_dormant"]
        );
        after.release_state = None;
        assert_eq!(
            removed_fields(&before, &after),
            [
                "release_state",
                "chapters_count",
                "volume_count",
                "progress_dormant"
            ]
        );
        before.details = details(MangaFormat::Series, None);
        before.release_state = None;
        assert_eq!(removed_fields(&before, &after), ["progress_dormant"]);
        before.end_date = Some(PartialDate::from_iso("2025").unwrap());
        assert_eq!(
            removed_fields(&before, &after),
            ["end_date", "progress_dormant"]
        );
        after.details = before.details.clone();
        assert!(removed_fields(&before, &after).is_empty());
    }
}
