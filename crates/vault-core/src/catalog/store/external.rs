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
    ExternalFieldCode, ExternalGranularity, ExternalLocalTarget, ExternalOfferedFields,
    ExternalPreview, ExternalProvider, ExternalReconfirmationReason, ExternalReference,
    ExternalResolution, ExternalSource, VerifiedPreview,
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
        None,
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
    let preview = verified.resolve(resolution)?;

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
    save_sources(
        connection,
        id,
        &preview,
        &input,
        &details,
        existing.is_none(),
    )?;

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
        if source.reference.namespace == ExternalGranularity::Edition {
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

    let target = existing.map(|id| {
        let active = profile.as_ref().map(|id| id.as_bytes().as_slice());
        connection.query_row(
            "SELECT m.title, EXISTS(SELECT 1 FROM library_entry l WHERE l.media_id = m.id AND l.profile_id = ?2)
             FROM media m WHERE m.id = ?1",
            (id.as_bytes().as_slice(), active),
            |row| Ok(ExternalLocalTarget { id: id.to_string(), title: row.get(0)?, in_my_library: row.get(1)? }),
        )
    }).transpose()?;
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
    details: &Columns<'_>,
    created: bool,
) -> Result<(), ExternalError> {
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
            "INSERT INTO external_reference (media_id, provider, namespace, external_id, granularity, canonical_url)
             VALUES (?1, ?2, ?3, ?4, ?3, ?5) RETURNING id",
            (id.as_bytes().as_slice(), reference.provider.code(), reference.namespace.code(), &reference.external_id, &source.canonical_url),
            |row| row.get(0),
        )?;
        if created {
            for attribution in &source.attributions {
                if retained(attribution.field, &preview.offered, input, details) {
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

fn retained(
    code: ExternalFieldCode,
    offered: &ExternalOfferedFields,
    input: &MediaInput,
    details: &Columns<'_>,
) -> bool {
    match code {
        ExternalFieldCode::Title => input.title == offered.title,
        ExternalFieldCode::Author => offered
            .author
            .as_deref()
            .is_some_and(|value| Some(value) == details.author),
        ExternalFieldCode::Edition => offered
            .edition
            .as_deref()
            .is_some_and(|value| Some(value) == details.edition),
        ExternalFieldCode::PageCount => offered
            .page_count
            .is_some_and(|value| Some(value) == details.page_count),
    }
}

pub(super) fn mark_modified(
    connection: &Connection,
    id: Uuid,
    input: &MediaInput,
    details: &Columns<'_>,
) -> Result<(), CatalogError> {
    connection.execute(
        "UPDATE field_attribution AS a SET modified = 1
         FROM external_reference r JOIN media m ON m.id = r.media_id
         WHERE m.id = ?1 AND r.id = a.reference_id AND a.modified = 0
           AND CASE a.field_code
               WHEN 'title' THEN m.title IS NOT ?2
               WHEN 'author' THEN m.author IS NOT ?3
               WHEN 'edition' THEN m.edition IS NOT ?4
               WHEN 'page_count' THEN m.page_count IS NOT ?5
               ELSE 0
           END",
        (
            id.as_bytes().as_slice(),
            &input.title,
            details.author,
            details.edition,
            details.page_count,
        ),
    )?;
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
                        namespace: read_code(row, "namespace", ExternalGranularity::from_code)?,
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
