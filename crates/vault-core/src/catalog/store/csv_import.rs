use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use super::{external, media_id, read_media, save_catalog_in_transaction};
use crate::{
    catalog::{
        CatalogError, MediaDetails, MediaInput, MediaType, PartialDate, identity, normalize_title,
    },
    covers::CoverChange,
    csv_transfer::{CsvWork, ParsedRow},
    discovery::{
        ExternalError, ExternalFieldCode, ExternalNamespace, ExternalOfferedFields,
        ExternalProvider, ExternalReference, ExternalSource,
        enrichment::{self, EnrichmentDifference, EnrichmentMode, EnrichmentSelection},
        source_rights_allowed,
    },
    profiles::foundation::{SagaChange, SagaSummary, apply_saga, matching_sagas, normalized_name},
};

#[derive(Debug, Serialize)]
pub struct CsvCandidate {
    pub id: String,
    pub title: String,
    pub release_date: Option<PartialDate>,
    pub fields: Vec<CsvField>,
    pub identity_matches: Vec<CsvIdentityMatch>,
}

#[derive(Debug, Serialize)]
pub struct CsvIdentityMatch {
    pub id: String,
    pub title: String,
    pub release_date: Option<PartialDate>,
}

const MAX_REVIEW_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct CsvField {
    pub field: String,
    pub current: Value,
    pub proposed: Value,
    pub complement: Option<Vec<String>>,
    pub difference: EnrichmentDifference,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CsvSelection {
    pub field: String,
    pub mode: EnrichmentMode,
}

#[derive(Debug, Serialize)]
pub struct CsvSaga {
    pub name: String,
    pub candidates: Vec<SagaSummary>,
}

#[derive(Debug, Serialize)]
pub struct CsvReviewRow {
    pub line: u64,
    pub error: Option<String>,
    pub input: Option<MediaInput>,
    pub candidates: Vec<CsvCandidate>,
    pub reference_owner: Option<String>,
    pub source_issue: Option<&'static str>,
    pub sources: Vec<ExternalSource>,
    pub sagas: Vec<CsvSaga>,
    pub batch_duplicate: bool,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CsvDecision {
    pub line: u64,
    pub action: CsvAction,
    pub keep_sources: bool,
    pub confirm_identity: bool,
    pub sagas: Vec<CsvSagaDecision>,
    pub omitted_sagas: Vec<usize>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CsvAction {
    Create,
    Enrich {
        target: String,
        fields: Vec<CsvSelection>,
    },
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CsvSagaDecision {
    pub index: usize,
    pub target: Option<String>,
}

pub struct CsvPlan {
    rows: Vec<ParsedRow>,
    facts: Vec<[u8; 32]>,
}

fn invalid(field: &'static str) -> CatalogError {
    CatalogError::InvalidField(field)
}

fn external_error(error: ExternalError) -> CatalogError {
    match error {
        ExternalError::Catalog(error) => error,
        ExternalError::ReferenceConflict => invalid("vault_transfer"),
        ExternalError::InvalidInput(field) => invalid(field),
        _ => invalid("csv"),
    }
}

fn source_is_valid(work: &CsvWork, source: &ExternalSource) -> bool {
    let offered = ExternalOfferedFields::from_input(&work.input);
    let mut fields = HashSet::new();
    let media_type = work.input.details.media_type();
    let compatible = match source.reference.namespace {
        ExternalNamespace::TmdbMovie => media_type == MediaType::Film,
        ExternalNamespace::TmdbTv => media_type == MediaType::Series,
        ExternalNamespace::MalAnime => media_type == MediaType::Anime,
        ExternalNamespace::MalManga => media_type == MediaType::Manga,
        _ => true,
    };
    compatible
        && ExternalProvider::available_for(media_type).contains(&source.reference.provider)
        && source
            .verified_at
            .as_deref()
            .is_some_and(|date| OffsetDateTime::parse(date, &Rfc3339).is_ok())
        && source_rights_allowed(source)
        && source.attributions.iter().all(|credit| {
            fields.insert(credit.field.code())
                && (offered.value(credit.field).is_some()
                    || (credit.modified && offered.supports_field(credit.field)))
        })
}

fn extra_values(input: &MediaInput) -> Vec<(&'static str, Value)> {
    let mut fields = vec![("description", json!(input.description))];
    match &input.details {
        MediaDetails::Series {
            creators,
            episode_duration,
            ..
        } => {
            fields.push((
                "creators",
                if creators.is_empty() {
                    Value::Null
                } else {
                    json!(creators)
                },
            ));
            fields.push(("episode_duration", json!(episode_duration)));
        }
        MediaDetails::Anime {
            seasons_count,
            episode_duration,
            ..
        } => {
            fields.push(("seasons_count", json!(seasons_count)));
            fields.push(("episode_duration", json!(episode_duration)));
        }
        _ => {}
    }
    fields
}

fn compare(current: &MediaInput, incoming: &MediaInput) -> Result<Vec<CsvField>, CatalogError> {
    let offered = ExternalOfferedFields::from_input(incoming);
    let mut fields: Vec<_> = enrichment::compare(current, &offered)
        .map_err(external_error)?
        .into_iter()
        .map(|field| CsvField {
            field: field.field.code().into(),
            current: field.current,
            proposed: field.proposed,
            complement: field.complement,
            difference: field.difference,
        })
        .collect();
    for ((field, current), (_, proposed)) in extra_values(current)
        .into_iter()
        .zip(extra_values(incoming))
    {
        if current.is_null() && proposed.is_null() {
            continue;
        }
        let complement = match (&current, &proposed) {
            (_, Value::Array(values)) if field == "creators" => {
                let names = |items: &[Value]| -> Vec<String> {
                    items
                        .iter()
                        .filter_map(|item| item.as_str().map(str::to_owned))
                        .collect()
                };
                let original = current
                    .as_array()
                    .map_or_else(Vec::new, |items| names(items));
                Some(enrichment::complement_names(&original, &names(values)))
            }
            _ => None,
        };
        let difference = if proposed.is_null() {
            EnrichmentDifference::Unavailable
        } else if current.is_null() {
            EnrichmentDifference::Missing
        } else if current == proposed {
            EnrichmentDifference::Identical
        } else if complement.as_ref().is_some_and(|values| {
            current
                .as_array()
                .is_some_and(|old| values.len() > old.len())
        }) {
            EnrichmentDifference::Complementary
        } else {
            EnrichmentDifference::Conflicting
        };
        fields.push(CsvField {
            field: field.into(),
            current,
            proposed,
            complement,
            difference,
        });
    }
    Ok(fields)
}

fn select_fields(
    draft: &mut MediaInput,
    incoming: &MediaInput,
    selections: &[CsvSelection],
) -> Result<Vec<EnrichmentSelection>, CatalogError> {
    let offered = ExternalOfferedFields::from_input(incoming);
    let extra: HashMap<_, _> = extra_values(incoming).into_iter().collect();
    let mut seen = HashSet::new();
    let mut shared = Vec::new();
    for selection in selections {
        let field = selection.field.as_str();
        if !seen.insert(field) {
            return Err(invalid("csv_fields"));
        }
        if let Some(value) = extra.get(field) {
            if value.is_null()
                || (selection.mode == EnrichmentMode::Complement && field != "creators")
            {
                return Err(invalid("csv_fields"));
            }
            match (field, &mut draft.details, &incoming.details) {
                ("description", _, _) => draft.description.clone_from(&incoming.description),
                (
                    "creators",
                    MediaDetails::Series { creators: old, .. },
                    MediaDetails::Series { creators: new, .. },
                ) => {
                    if selection.mode == EnrichmentMode::Complement {
                        *old = enrichment::complement_names(old, new);
                    } else {
                        old.clone_from(new);
                    }
                }
                (
                    "episode_duration",
                    MediaDetails::Series {
                        episode_duration: old,
                        ..
                    },
                    MediaDetails::Series {
                        episode_duration: new,
                        ..
                    },
                )
                | (
                    "episode_duration",
                    MediaDetails::Anime {
                        episode_duration: old,
                        ..
                    },
                    MediaDetails::Anime {
                        episode_duration: new,
                        ..
                    },
                ) => *old = *new,
                (
                    "seasons_count",
                    MediaDetails::Anime {
                        seasons_count: old, ..
                    },
                    MediaDetails::Anime {
                        seasons_count: new, ..
                    },
                ) => *old = *new,
                _ => return Err(invalid("csv_fields")),
            }
        } else {
            shared.push(EnrichmentSelection {
                field: ExternalFieldCode::from_code(field).ok_or_else(|| invalid("csv_fields"))?,
                mode: selection.mode,
            });
        }
    }
    enrichment::select(draft, &offered, &shared).map_err(external_error)
}

fn review_row(
    db: &Connection,
    row: &ParsedRow,
    batch_duplicate: bool,
) -> Result<(CsvReviewRow, [u8; 32]), CatalogError> {
    let mut view = CsvReviewRow {
        line: row.line,
        error: None,
        input: None,
        candidates: Vec::new(),
        reference_owner: None,
        source_issue: row.invalid_transfer.then_some("invalid"),
        sources: Vec::new(),
        sagas: Vec::new(),
        batch_duplicate,
    };
    let Ok(work) = &row.work else {
        view.error = row.work.as_ref().err().map(|error| error.column.clone());
        return Ok((view, [0; 32]));
    };
    let input = &work.input;
    let kind = input.details.media_type();
    let mut seen = Vec::new();
    let mut owners = Vec::new();
    for source in &work.sources {
        if seen.contains(&&source.reference) || !source_is_valid(work, source) {
            view.source_issue = Some("invalid");
        }
        seen.push(&source.reference);
        match external::reference_owner(db, &source.reference, kind) {
            Ok(Some(owner)) if !owners.contains(&owner) => owners.push(owner),
            Ok(_) => {}
            Err(ExternalError::ReferenceConflict) => view.source_issue = Some("conflict"),
            Err(error) => return Err(external_error(error)),
        }
    }
    match owners.as_slice() {
        [owner] => view.reference_owner = Some(owner.to_string()),
        [] => {}
        _ => view.source_issue = Some("conflict"),
    }

    let mut ids = owners;
    for candidate in identity::candidates(
        db,
        kind,
        &input.title,
        input.original_title.as_deref(),
        input.release_date.as_ref(),
        None,
        None,
    )? {
        let id = media_id(&candidate.id)?;
        if !ids.contains(&id) {
            ids.push(id);
        }
    }
    let mut state = Vec::new();
    let mut bytes = 0;
    for &id in &ids {
        let current = read_media(db, id)?;
        let fields = compare(&current.input, input)?;
        let mut identity_matches: Vec<_> = identity::candidates(
            db,
            kind,
            &current.input.title,
            current.input.original_title.as_deref(),
            current.input.release_date.as_ref(),
            Some(&current.id),
            None,
        )?
        .into_iter()
        .map(|candidate| CsvIdentityMatch {
            id: candidate.id,
            title: candidate.title,
            release_date: candidate.release_date,
        })
        .collect();
        for related in &ids {
            if *related != id
                && !identity_matches
                    .iter()
                    .any(|candidate| candidate.id == related.to_string())
            {
                let related = read_media(db, *related)?;
                identity_matches.push(CsvIdentityMatch {
                    id: related.id,
                    title: related.input.title,
                    release_date: related.input.release_date,
                });
            }
        }
        let candidate = CsvCandidate {
            id: current.id,
            title: current.input.title.clone(),
            release_date: current.input.release_date,
            fields,
            identity_matches,
        };
        count_review_bytes(&mut bytes, &candidate)?;
        view.candidates.push(candidate);
        state.push(identity::fingerprint(&(
            current.input,
            external::read_sources(db, id)?,
        ))?);
    }

    let mut saga_names = HashSet::new();
    for name in &work.sagas {
        if !saga_names.insert(normalized_name(name)) {
            continue;
        }
        let Ok(candidates) = matching_sagas(db, name) else {
            view.error = Some("sagas".into());
            break;
        };
        view.sagas.push(CsvSaga {
            name: name.clone(),
            candidates,
        });
    }
    view.input = Some(input.clone());
    view.sources = work.sources.clone();
    let facts = identity::fingerprint(&(&view, &state))?;
    Ok((view, facts))
}

fn review(
    db: &Connection,
    rows: &[ParsedRow],
) -> Result<Vec<(CsvReviewRow, [u8; 32])>, CatalogError> {
    let mut names = HashMap::new();
    let mut references = HashMap::new();
    for row in rows {
        if let Ok(work) = &row.work {
            for name in names_for(&work.input) {
                *names.entry(name).or_insert(0_u32) += 1;
            }
            for source in &work.sources {
                *references
                    .entry(reference_key(&source.reference))
                    .or_insert(0_u32) += 1;
            }
        }
    }
    let mut bytes = 0;
    rows.iter()
        .map(|row| {
            let duplicate = row.work.as_ref().is_ok_and(|work| {
                names_for(&work.input).any(|name| names[&name] > 1)
                    || work
                        .sources
                        .iter()
                        .any(|source| references[&reference_key(&source.reference)] > 1)
            });
            let result = review_row(db, row, duplicate)?;
            count_review_bytes(&mut bytes, &result.0)?;
            Ok(result)
        })
        .collect()
}

fn count_review_bytes(bytes: &mut usize, value: &impl Serialize) -> Result<(), CatalogError> {
    let size = serde_json::to_vec(value).map_err(|_| invalid("csv"))?.len();
    *bytes = bytes.saturating_add(size);
    if *bytes > MAX_REVIEW_BYTES {
        return Err(invalid("csv_review_limit"));
    }
    Ok(())
}

fn names_for(input: &MediaInput) -> impl Iterator<Item = (&'static str, String)> {
    let title = normalize_title(&input.title);
    let alternate = input
        .original_title
        .as_deref()
        .map(normalize_title)
        .filter(|value| !value.is_empty() && *value != title);
    let kind = input.details.media_type().code();
    std::iter::once((kind, title)).chain(alternate.map(|name| (kind, name)))
}

fn reference_key(reference: &ExternalReference) -> (&'static str, &'static str, &str) {
    (
        reference.provider.code(),
        reference.namespace.code(),
        &reference.external_id,
    )
}

pub(crate) fn prepare(
    connection: &mut Connection,
    rows: Vec<ParsedRow>,
) -> Result<(CsvPlan, Vec<CsvReviewRow>), CatalogError> {
    let db = connection.transaction()?;
    let (review, facts) = review(&db, &rows)?.into_iter().unzip();
    db.commit()?;
    Ok((CsvPlan { rows, facts }, review))
}

pub(crate) fn confirm(
    connection: &mut Connection,
    plan: &CsvPlan,
    decisions: Vec<CsvDecision>,
) -> Result<u32, CatalogError> {
    let db = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let mut selected: HashMap<_, _> = HashMap::new();
    let count = u32::try_from(decisions.len()).map_err(|_| invalid("csv"))?;
    for decision in decisions {
        if selected.insert(decision.line, decision).is_some() {
            return Err(invalid("csv"));
        }
    }
    let reviewed = review(&db, &plan.rows)?;
    let mut targets = HashSet::new();
    for (row, ((view, current), expected)) in
        plan.rows.iter().zip(reviewed.into_iter().zip(&plan.facts))
    {
        let Some(decision) = selected.remove(&row.line) else {
            continue;
        };
        if current != *expected {
            return Err(CatalogError::ReviewExpired);
        }
        if view.error.is_some() || (decision.keep_sources && view.source_issue.is_some()) {
            return Err(invalid("csv"));
        }
        let work = row.work.as_ref().map_err(|_| invalid("csv"))?;
        let mut saga_choices = HashSet::new();
        if decision
            .sagas
            .iter()
            .map(|saga| saga.index)
            .chain(decision.omitted_sagas.iter().copied())
            .any(|index| index >= view.sagas.len() || !saga_choices.insert(index))
            || view.sagas.iter().enumerate().any(|(index, candidate)| {
                candidate.candidates.len() > 1 && !saga_choices.contains(&index)
            })
        {
            return Err(invalid("sagas"));
        }
        let (target, draft, previous, applied) = match decision.action {
            CsvAction::Create => {
                if !decision.confirm_identity {
                    let input = &work.input;
                    if !view.candidates.is_empty()
                        || view.batch_duplicate
                        || !identity::candidates(
                            &db,
                            input.details.media_type(),
                            &input.title,
                            input.original_title.as_deref(),
                            input.release_date.as_ref(),
                            None,
                            None,
                        )?
                        .is_empty()
                    {
                        return Err(CatalogError::ReviewRequired);
                    }
                }
                (None, work.input.clone(), None, Vec::new())
            }
            CsvAction::Enrich { target, fields } => {
                let candidate = view
                    .candidates
                    .iter()
                    .find(|candidate| candidate.id == target)
                    .ok_or_else(|| invalid("csv_target"))?;
                if !targets.insert(target.clone()) {
                    return Err(invalid("csv_target"));
                }
                let current = read_media(&db, media_id(&target)?)?.input;
                let mut draft = current.clone();
                let applied = select_fields(&mut draft, &work.input, &fields)?;
                if compare(&current, &draft)?.iter().any(|change| {
                    change.current != change.proposed
                        && !fields
                            .iter()
                            .any(|selection| selection.field == change.field)
                }) {
                    return Err(invalid("csv_fields"));
                }
                let facts = identity::facts(
                    &db,
                    &identity::IdentityAction::Edit { id: target.clone() },
                    &draft,
                    None,
                )?;
                if facts.candidates.iter().any(|match_now| {
                    !candidate
                        .identity_matches
                        .iter()
                        .any(|known| known.id == match_now.id)
                }) {
                    return Err(CatalogError::ReviewExpired);
                }
                if !facts.removed_fields.is_empty()
                    || (!facts.candidates.is_empty() && !decision.confirm_identity)
                {
                    return Err(CatalogError::ReviewRequired);
                }
                (Some(target), draft, Some(current), applied)
            }
        };
        let id = match (&target, &previous) {
            (Some(id), Some(current)) if *current == draft => media_id(id)?,
            _ => {
                let media = save_catalog_in_transaction(
                    &db,
                    target.as_deref(),
                    draft.clone(),
                    CoverChange::Keep,
                )?;
                media_id(&media.id)?
            }
        };
        apply_sources(
            &db,
            id,
            work,
            &draft,
            previous.as_ref(),
            decision.keep_sources,
            &applied,
        )?;
        for saga in decision.sagas {
            let offered = view.sagas.get(saga.index).ok_or_else(|| invalid("sagas"))?;
            let id_saga = match saga.target {
                Some(target)
                    if offered
                        .candidates
                        .iter()
                        .any(|candidate| candidate.id == target) =>
                {
                    media_id(&target)?
                }
                None if offered.candidates.is_empty() => {
                    // A previous row may have created this saga in the same transaction.
                    match matching_sagas(&db, &offered.name)
                        .map_err(|_| invalid("sagas"))?
                        .as_slice()
                    {
                        [saga] => media_id(&saga.id)?,
                        [] => {
                            let id = Uuid::new_v4();
                            apply_saga(
                                &db,
                                SagaChange::Create {
                                    id,
                                    name: offered.name.clone(),
                                },
                            )
                            .map_err(|_| invalid("sagas"))?;
                            id
                        }
                        _ => return Err(invalid("sagas")),
                    }
                }
                _ => return Err(invalid("sagas")),
            };
            apply_saga(
                &db,
                SagaChange::AppendMembers {
                    saga: id_saga,
                    works: vec![id],
                },
            )
            .map_err(|_| invalid("sagas"))?;
        }
    }
    if !selected.is_empty() || count == 0 {
        return Err(invalid("csv"));
    }
    db.commit()?;
    Ok(count)
}

fn apply_sources(
    db: &Connection,
    id: Uuid,
    work: &CsvWork,
    input: &MediaInput,
    previous: Option<&MediaInput>,
    keep: bool,
    applied: &[EnrichmentSelection],
) -> Result<(), CatalogError> {
    let old = previous.map(ExternalOfferedFields::from_input);
    for selection in applied {
        if selection.mode == EnrichmentMode::Replace
            || old
                .as_ref()
                .is_some_and(|fields| fields.value(selection.field).is_none())
        {
            db.execute(
                "DELETE FROM field_attribution WHERE field_code = ?2 AND reference_id IN
                 (SELECT id FROM external_reference WHERE media_id = ?1)",
                (id.as_bytes().as_slice(), selection.field.code()),
            )?;
        }
    }
    if !keep {
        return Ok(());
    }
    let current = ExternalOfferedFields::from_input(input);
    let incoming = ExternalOfferedFields::from_input(&work.input);
    for source in &work.sources {
        let reference = &source.reference;
        let reference_id = db
            .query_row(
                "SELECT id, media_id FROM external_reference
             WHERE provider = ?1 AND namespace = ?2 AND external_id = ?3",
                reference_key(reference),
                |row| Ok((row.get::<_, i64>(0)?, row.get::<_, [u8; 16]>(1)?)),
            )
            .optional()?;
        let reference_id = match reference_id {
            Some((reference_id, owner)) if owner == *id.as_bytes() => reference_id,
            Some(_) => return Err(invalid("vault_transfer")),
            None => external::insert_reference(db, id, source).map_err(external_error)?,
        };
        for credit in &source.attributions {
            let selection = applied
                .iter()
                .find(|selection| selection.field == credit.field);
            if previous.is_some() && selection.is_none() {
                continue;
            }
            let merged =
                selection.is_some_and(|selection| selection.mode == EnrichmentMode::Complement);
            let exact = incoming.value(credit.field) == current.value(credit.field);
            external::write_attribution(
                db,
                reference_id,
                credit,
                credit.modified || (merged && !exact),
            )
            .map_err(external_error)?;
        }
    }
    Ok(())
}
