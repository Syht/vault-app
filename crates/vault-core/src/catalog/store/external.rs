use rusqlite::{Connection, OptionalExtension, Transaction};
use uuid::Uuid;

pub(crate) mod enrichment;

use super::{
    CatalogError, CoverChange, CoverScope, LibraryAddOutcome, MediaInput, MediaType, PreparedCover,
    attach_work, change_cover, ensure_media, media_id, read_code, read_media,
    save_catalog_in_transaction,
};
use crate::catalog::{
    PartialDate,
    identity::{self, IdentityDecision},
};
use crate::discovery::{
    ExternalAttribution, ExternalConfirmation, ExternalConfirmationResult, ExternalError,
    ExternalFieldCode, ExternalGranularity, ExternalLocalTarget, ExternalNamespace,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalPreview, ExternalProvider,
    ExternalReconfirmationReason, ExternalReference, ExternalResolution, ExternalSource,
    VerifiedPreview,
};
use crate::profiles::foundation::{
    FoundationError, SagaChange, apply_saga, matching_sagas, normalized_name,
};

fn saga_error(error: FoundationError) -> ExternalError {
    match error {
        FoundationError::Invalid | FoundationError::Missing => {
            ExternalError::InvalidInput("saga_id")
        }
        FoundationError::Profile(error) => error.into(),
        FoundationError::Sqlite(error) => error.into(),
    }
}

pub(crate) fn preview(
    connection: &Transaction<'_>,
    profile: Option<Uuid>,
    verified: VerifiedPreview,
) -> Result<ExternalPreview, ExternalError> {
    verified.validate_rights()?;
    let (_, resolution) = resolve(
        connection,
        profile,
        &verified,
        &verified.offered.title,
        verified.offered.original_title.as_deref(),
        verified.offered.release_date.as_ref(),
    )?;
    let mut preview = verified.resolve(resolution)?;
    bind_revision(&mut preview, None)?;
    Ok(preview)
}

pub(crate) fn confirm(
    connection: &Transaction<'_>,
    profile: Option<Uuid>,
    request: ExternalConfirmation,
    verified: VerifiedPreview,
    cover: Option<(CoverScope, PreparedCover)>,
) -> Result<ExternalConfirmationResult, ExternalError> {
    verified.validate_rights()?;
    let mut input = request.input;
    crate::catalog::validation::normalize_input(&mut input)?;
    let expected = request
        .expected_media_id
        .as_deref()
        .map(media_id)
        .transpose()?;
    let (linked, resolution) = resolve(
        connection,
        profile,
        &verified,
        &input.title,
        input.original_title.as_deref(),
        input.release_date.as_ref(),
    )?;
    let mut preview = verified.resolve(resolution)?;
    preview.preview_token = request.preview_token;
    let needs_choice = linked.is_none() && !preview.resolution.candidates.is_empty();
    bind_revision(&mut preview, needs_choice.then_some(&input))?;

    let reason = if request.revision.split_once('.').map(|parts| parts.0)
        != preview.revision.split_once('.').map(|parts| parts.0)
    {
        Some(ExternalReconfirmationReason::ProviderChanged)
    } else if request.revision != preview.revision
        || linked != expected
        || (needs_choice && request.decision.is_none())
    {
        Some(ExternalReconfirmationReason::LocalResolutionChanged)
    } else {
        None
    };
    if let Some(reason) = reason {
        return Ok(ExternalConfirmationResult::Reconfirm {
            preview: Box::new(preview),
            reason,
        });
    }
    let existing = match (linked, request.decision) {
        (Some(id), None) => Some(id),
        (Some(id), Some(IdentityDecision::Reuse { id: selected }))
            if media_id(&selected)? == id =>
        {
            Some(id)
        }
        (Some(_), Some(_)) => return Err(ExternalError::ReferenceConflict),
        (None, Some(IdentityDecision::Reuse { id })) => {
            if !preview
                .resolution
                .candidates
                .iter()
                .any(|candidate| candidate.id == id)
            {
                return Err(ExternalError::InvalidInput("decision"));
            }
            Some(media_id(&id)?)
        }
        (None, _) => None,
    };

    if let Some((scope, cover)) = &cover
        && let Some(provenance) = cover.provenance()
        && (*scope != CoverScope::Shared
            || !preview
                .sources
                .iter()
                .any(|source| source.reference == provenance.reference))
    {
        return Err(ExternalError::RightsUnavailable);
    }

    let mut work_sagas = request.sagas;
    let saga = match &preview.offered.details {
        ExternalOfferedDetails::Film {
            suggested_saga: Some(name),
            ..
        } => {
            let candidates = matching_sagas(connection, name).map_err(saga_error)?;
            match candidates.as_slice() {
                [] if request.saga_id.is_some() => {
                    return Err(ExternalError::InvalidInput("saga_id"));
                }
                [] => {
                    let pending = work_sagas.create.take();
                    let name = match pending {
                        Some(pending) if normalized_name(&pending) == normalized_name(name) => {
                            pending
                        }
                        other => {
                            work_sagas.create = other;
                            name.clone()
                        }
                    };
                    Some((Uuid::new_v4(), Some(name)))
                }
                [one]
                    if request
                        .saga_id
                        .as_ref()
                        .is_none_or(|selected| selected == &one.id) =>
                {
                    Some((media_id(&one.id)?, None))
                }
                many => {
                    let Some(chosen) = many
                        .iter()
                        .find(|candidate| Some(&candidate.id) == request.saga_id.as_ref())
                    else {
                        return Ok(ExternalConfirmationResult::ChooseSaga { candidates });
                    };
                    Some((media_id(&chosen.id)?, None))
                }
            }
        }
        _ => None,
    };

    let (id, outcome) = if let Some(id) = existing {
        (id, LibraryAddOutcome::Reused)
    } else {
        let saved =
            save_catalog_in_transaction(connection, None, input.clone(), CoverChange::Keep)?;
        (media_id(&saved.id)?, LibraryAddOutcome::Created)
    };
    save_sources(connection, id, &preview, &input, existing.is_none())?;
    crate::profiles::foundation::apply_work_sagas(connection, &id.to_string(), work_sagas)?;
    if let Some((saga, new_name)) = saga {
        if let Some(name) = new_name {
            apply_saga(connection, SagaChange::Create { id: saga, name }).map_err(saga_error)?;
        }
        apply_saga(
            connection,
            SagaChange::AppendMembers {
                saga,
                works: vec![id],
            },
        )
        .map_err(saga_error)?;
    }

    if let Some(profile) = profile {
        let result = attach_work(connection, profile, id, outcome, cover)?;
        return Ok(ExternalConfirmationResult::Saved {
            media: Box::new(result.media),
            outcome: result.outcome,
            cover_applied: result.cover_applied,
        });
    }
    let cover_applied =
        if let (LibraryAddOutcome::Created, Some((CoverScope::Shared, cover))) = (outcome, cover) {
            change_cover(
                connection,
                CoverScope::Shared,
                id,
                CoverChange::Replace(cover),
            )?;
            true
        } else {
            false
        };
    Ok(ExternalConfirmationResult::Saved {
        media: Box::new(read_media(connection, id)?),
        outcome,
        cover_applied,
    })
}

fn bind_revision(
    preview: &mut ExternalPreview,
    draft: Option<&MediaInput>,
) -> Result<(), ExternalError> {
    use std::fmt::Write as _;
    let digest = identity::fingerprint(&(&preview.revision, &preview.resolution, draft))?;
    preview.revision.push('.');
    for byte in digest {
        write!(preview.revision, "{byte:02x}")
            .map_err(|_| ExternalError::InvalidInput("revision"))?;
    }
    Ok(())
}

fn resolve(
    connection: &Connection,
    profile: Option<Uuid>,
    verified: &VerifiedPreview,
    title: &str,
    original_title: Option<&str>,
    release_date: Option<&PartialDate>,
) -> Result<(Option<Uuid>, ExternalResolution), ExternalError> {
    let (existing, new_references) = resolve_references(connection, verified)?;
    let candidates = if existing.is_none() {
        identity::candidates(
            connection,
            verified.media_type,
            title,
            original_title,
            release_date,
            None,
            profile,
        )?
    } else {
        Vec::new()
    };

    let target = existing
        .map(|id| -> Result<_, CatalogError> {
            let media = read_media(connection, id)?;
            let active = profile.as_ref().map(|id| id.as_bytes().as_slice());
            let in_my_library = connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM library_entry WHERE media_id = ?1 AND profile_id = ?2)",
                (id.as_bytes().as_slice(), active),
                |row| row.get(0),
            )?;
            Ok(ExternalLocalTarget {
                id: media.id,
                title: media.input.title,
                in_my_library,
                release_date: media.input.release_date,
                details: media.input.details,
                shared_cover: media.shared_cover,
            })
        })
        .transpose()?;
    Ok((
        existing,
        ExternalResolution {
            target,
            candidates,
            new_references,
        },
    ))
}

fn resolve_references(
    connection: &Connection,
    verified: &VerifiedPreview,
) -> Result<(Option<Uuid>, Vec<ExternalReference>), ExternalError> {
    let mut existing = None;
    let mut new_references = Vec::new();
    for reference in std::iter::once(&verified.reference).chain(
        verified
            .sources
            .iter()
            .map(|source| &source.reference)
            .filter(|reference| reference.namespace.granularity() == ExternalGranularity::Edition),
    ) {
        match reference_owner(connection, reference, verified.media_type)? {
            Some(owner) if existing.is_some_and(|existing| existing != owner) => {
                return Err(ExternalError::ReferenceConflict);
            }
            Some(owner) => existing = Some(owner),
            None => new_references.push(reference.clone()),
        }
    }
    Ok((existing, new_references))
}

pub(super) fn reference_owner(
    connection: &Connection,
    reference: &ExternalReference,
    expected_type: MediaType,
) -> Result<Option<Uuid>, ExternalError> {
    let found = connection
        .query_row(
            "SELECT r.media_id, m.media_type
         FROM external_reference r JOIN media m ON m.id = r.media_id
         WHERE r.provider = ?1 AND r.namespace = ?2 AND r.external_id = ?3",
            (
                reference.provider.code(),
                reference.namespace.code(),
                &reference.external_id,
            ),
            |row| {
                Ok((
                    Uuid::from_bytes(row.get(0)?),
                    read_code(row, "media_type", MediaType::from_code)?,
                ))
            },
        )
        .optional()?;
    match found {
        Some((_, media_type)) if media_type != expected_type => {
            Err(ExternalError::ReferenceConflict)
        }
        Some((id, _)) => Ok(Some(id)),
        None => Ok(None),
    }
}

fn save_sources(
    connection: &Connection,
    id: Uuid,
    preview: &ExternalPreview,
    input: &MediaInput,
    created: bool,
) -> Result<(), ExternalError> {
    let imported = created.then(|| ExternalOfferedFields::from_input(input));
    for source in &preview.sources {
        if !preview
            .resolution
            .new_references
            .contains(&source.reference)
        {
            continue;
        }
        let reference_id = insert_reference(connection, id, source)?;
        if let Some(imported) = &imported {
            for attribution in &source.attributions {
                if preview
                    .offered
                    .value(attribution.field)
                    .is_some_and(|offered| Some(offered) == imported.value(attribution.field))
                {
                    write_attribution(connection, reference_id, attribution, false)?;
                }
            }
        }
    }
    Ok(())
}

pub(super) fn insert_reference(
    connection: &Connection,
    id: Uuid,
    source: &ExternalSource,
) -> Result<i64, ExternalError> {
    let reference = &source.reference;
    Ok(connection.query_row(
            "INSERT INTO external_reference (media_id, provider, namespace, external_id, granularity, canonical_url, verified_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, coalesce(?7, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) RETURNING id",
            (
                id.as_bytes().as_slice(),
                reference.provider.code(),
                reference.namespace.code(),
                &reference.external_id,
                reference.namespace.granularity().code(),
                &source.canonical_url,
                &source.verified_at,
            ),
            |row| row.get(0),
        )?)
}

pub(super) fn write_attribution(
    connection: &Connection,
    reference_id: i64,
    attribution: &ExternalAttribution,
    modified: bool,
) -> Result<(), ExternalError> {
    connection.execute(
        "INSERT INTO field_attribution (reference_id, field_code, source_url, rights_policy, credit, modified)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(reference_id, field_code) DO UPDATE SET
           source_url = excluded.source_url, rights_policy = excluded.rights_policy,
           credit = excluded.credit, modified = excluded.modified",
        (reference_id, attribution.field.code(), &attribution.source_url, &attribution.rights_policy, &attribution.credit, modified),
    )?;
    Ok(())
}

pub(super) fn mark_modified(
    connection: &Connection,
    id: Uuid,
    input: &MediaInput,
) -> Result<(), CatalogError> {
    let fields = connection
        .prepare_cached(
            "SELECT DISTINCT a.field_code FROM field_attribution a
             JOIN external_reference r ON r.id = a.reference_id
             WHERE r.media_id = ?1 AND a.modified = 0",
        )?
        .query_map([id.as_bytes().as_slice()], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    if fields.is_empty() {
        return Ok(());
    }
    let current = read_media(connection, id)?;
    let before = ExternalOfferedFields::from_input(&current.input);
    let after = ExternalOfferedFields::from_input(input);
    let mut statement = connection.prepare_cached(
        "UPDATE field_attribution SET modified = 1 WHERE modified = 0 AND field_code = ?2
         AND reference_id IN (SELECT id FROM external_reference WHERE media_id = ?1)",
    )?;
    for field in fields
        .iter()
        .filter_map(|field| ExternalFieldCode::from_code(field))
    {
        if before.value(field) != after.value(field) {
            statement.execute((id.as_bytes().as_slice(), field.code()))?;
        }
    }
    Ok(())
}

pub(crate) fn list_sources(
    connection: &mut Connection,
    id: &str,
) -> Result<Vec<ExternalSource>, CatalogError> {
    let id = media_id(id)?;
    let transaction = connection.transaction()?;
    ensure_media(&transaction, id)?;
    let sources = read_sources(&transaction, id)?;
    transaction.commit()?;
    Ok(sources)
}

pub(crate) fn read_sources(
    connection: &Connection,
    id: Uuid,
) -> Result<Vec<ExternalSource>, CatalogError> {
    prepare_source_reader(connection)?(id)
}

pub(crate) fn prepare_source_reader(
    connection: &Connection,
) -> Result<impl FnMut(Uuid) -> Result<Vec<ExternalSource>, CatalogError> + '_, CatalogError> {
    let mut statement = connection.prepare(
        "SELECT r.id, r.provider, r.namespace, r.external_id, r.canonical_url, r.verified_at,
                    a.field_code, a.source_url, a.rights_policy, a.credit, a.modified
             FROM external_reference r LEFT JOIN field_attribution a ON a.reference_id = r.id
             WHERE r.media_id = ?1
             ORDER BY r.provider, r.granularity DESC, r.external_id, r.namespace, a.field_code",
    )?;
    Ok(move |id: Uuid| {
        let mut sources = Vec::new();
        let mut rows = statement.query([id.as_bytes().as_slice()])?;
        let mut current_id = None;
        while let Some(row) = rows.next()? {
            let reference_id: i64 = row.get("id")?;
            if current_id != Some(reference_id) {
                current_id = Some(reference_id);
                sources.push(ExternalSource {
                    reference: ExternalReference {
                        provider: read_code(row, "provider", ExternalProvider::from_code)?,
                        namespace: read_code(row, "namespace", ExternalNamespace::from_code)?,
                        external_id: row.get("external_id")?,
                    },
                    canonical_url: row.get("canonical_url")?,
                    verified_at: Some(row.get("verified_at")?),
                    attributions: Vec::new(),
                });
            }
            if let Some(source) = sources.last_mut()
                && let Some(field) =
                    super::read_optional_code(row, "field_code", ExternalFieldCode::from_code)?
            {
                source.attributions.push(ExternalAttribution {
                    field,
                    source_url: row.get("source_url")?,
                    rights_policy: row.get("rights_policy")?,
                    credit: row.get("credit")?,
                    modified: row.get("modified")?,
                });
            }
        }
        Ok(sources)
    })
}
