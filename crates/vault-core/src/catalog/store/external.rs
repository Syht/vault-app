use rusqlite::{Connection, OptionalExtension, Transaction};
use uuid::Uuid;

use super::{
    CatalogError, Columns, CoverChange, CoverScope, LibraryAddOutcome, MediaInput, MediaType,
    PreparedCover, attach_work, change_cover, ensure_media, exact_identity, media_id, read_code,
    read_media, save_work, title_key,
};
use crate::catalog::titles::normalize_title;
use crate::discovery::{
    ExternalAttribution, ExternalConfirmation, ExternalConfirmationResult, ExternalError,
    ExternalFieldCode, ExternalGranularity, ExternalLocalTarget, ExternalNamespace,
    ExternalOfferedFields, ExternalPreview, ExternalProvider, ExternalReconfirmationReason,
    ExternalReference, ExternalResolution, ExternalSource, VerifiedPreview,
};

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
        &normalize_title(&verified.offered.title),
        verified.offered.release_date.as_deref(),
    )?;
    verified.resolve(resolution)
}

pub(crate) fn confirm(
    connection: &Transaction<'_>,
    profile: Option<Uuid>,
    request: ExternalConfirmation,
    verified: VerifiedPreview,
    cover: Option<(CoverScope, PreparedCover)>,
) -> Result<ExternalConfirmationResult, ExternalError> {
    verified.validate_rights()?;
    let input = request.input;
    let normalized_title = title_key(&input)?;
    let details = Columns::from_details(&input.details)?;
    let expected = request
        .expected_media_id
        .as_deref()
        .map(media_id)
        .transpose()?;
    let (existing, resolution) = resolve(
        connection,
        profile,
        &verified,
        &normalized_title,
        input.release_date.as_deref(),
    )?;
    let mut preview = verified.resolve(resolution)?;
    preview.preview_token = request.preview_token;

    let renewed = if request.revision != preview.revision {
        Some(ExternalReconfirmationReason::ProviderChanged)
    } else if existing != expected {
        Some(ExternalReconfirmationReason::LocalResolutionChanged)
    } else {
        None
    };
    if let Some(reason) = renewed {
        return Ok(ExternalConfirmationResult::Reconfirm {
            preview: Box::new(preview),
            reason,
        });
    }

    let (id, outcome) = if let Some(id) = existing {
        (id, LibraryAddOutcome::Reused)
    } else {
        let id = Uuid::new_v4();
        save_work(connection, id, &input, &normalized_title, &details, false)?;
        (id, LibraryAddOutcome::Created)
    };
    save_sources(connection, id, &preview, &input, existing.is_none())?;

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

fn resolve(
    connection: &Connection,
    profile: Option<Uuid>,
    verified: &VerifiedPreview,
    normalized_title: &str,
    release_date: Option<&str>,
) -> Result<(Option<Uuid>, ExternalResolution), ExternalError> {
    let canonical = reference_owner(connection, &verified.reference, verified.media_type)?;
    let exact = exact_identity(
        connection,
        verified.media_type,
        normalized_title,
        release_date,
    )?;
    if matches!((canonical, exact), (Some(canonical), Some(exact)) if canonical != exact) {
        return Err(ExternalError::ReferenceConflict);
    }
    let existing = canonical.or(exact);
    let mut new_references = Vec::new();
    if canonical.is_none() {
        new_references.push(verified.reference.clone());
    }
    for source in &verified.sources {
        if source.reference.namespace.granularity() == ExternalGranularity::Edition {
            let edition = reference_owner(connection, &source.reference, verified.media_type)?;
            match edition {
                Some(edition) if Some(edition) != existing => {
                    return Err(ExternalError::ReferenceConflict);
                }
                Some(_) => (),
                None => new_references.push(source.reference.clone()),
            }
        }
    }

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
            new_references,
        },
    ))
}

fn reference_owner(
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
        let reference = &source.reference;
        let reference_id: i64 = connection.query_row(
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
        )?;
        if let Some(imported) = &imported {
            for attribution in &source.attributions {
                if preview
                    .offered
                    .value(attribution.field)
                    .is_some_and(|offered| Some(offered) == imported.value(attribution.field))
                {
                    connection.execute(
                        "INSERT INTO field_attribution (reference_id, field_code, source_url, rights_policy, credit) VALUES (?1, ?2, ?3, ?4, ?5)",
                        (reference_id, attribution.field.code(), &attribution.source_url, &attribution.rights_policy, &attribution.credit),
                    )?;
                }
            }
        }
    }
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
    let mut sources = Vec::new();
    {
        let mut statement = transaction.prepare(
            "SELECT r.id, r.provider, r.namespace, r.external_id, r.canonical_url, r.verified_at,
                    a.field_code, a.source_url, a.rights_policy, a.credit, a.modified
             FROM external_reference r LEFT JOIN field_attribution a ON a.reference_id = r.id
             WHERE r.media_id = ?1
             ORDER BY r.provider, r.granularity DESC, r.external_id, a.field_code",
        )?;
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
    }
    transaction.commit()?;
    Ok(sources)
}
