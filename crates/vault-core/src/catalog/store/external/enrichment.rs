use std::fmt::Write as _;

use super::*;
use crate::catalog::identity::{IdentityAction, Reviews};
use crate::discovery::{
    EnrichmentConfirmation, EnrichmentPreview, EnrichmentResult, EnrichmentSaga,
    ExternalDestination,
    enrichment::{self as rules, EnrichmentMode, EnrichmentSelection},
};
use crate::profiles::ProfileContext;

pub(crate) fn preview(
    transaction: &Transaction<'_>,
    work_id: &str,
    verified: VerifiedPreview,
) -> Result<ExternalPreview, ExternalError> {
    verified.validate_rights()?;
    let id = media_id(work_id)?;
    let work = read_media(transaction, id)?;
    if work.input.details.media_type() != verified.media_type {
        return Err(CatalogError::ImmutableType.into());
    }
    let (owner, new_references) = resolve_references(transaction, &verified)?;
    if owner.is_some_and(|owner| owner != id) {
        return Err(ExternalError::ReferenceConflict);
    }
    let memberships =
        crate::profiles::foundation::list_sagas(transaction, Some(id), None).map_err(saga_error)?;
    let saga_candidates = match &verified.offered.details {
        ExternalOfferedDetails::Film {
            suggested_saga: Some(name),
            ..
        } => matching_sagas(transaction, name).map_err(saga_error)?,
        _ => Vec::new(),
    };
    let fields = rules::compare(&work.input, &verified.offered)?;
    let sources = read_sources(transaction, id)?;
    let mut preview = verified.resolve(ExternalResolution {
        target: None,
        candidates: Vec::new(),
        new_references,
    })?;
    let saga_already_associated = saga_candidates.len() == 1
        && memberships
            .iter()
            .any(|entry| entry.id == saga_candidates[0].id);
    let view = EnrichmentPreview {
        fields,
        shared_cover: work.shared_cover,
        saga_candidates,
        saga_already_associated,
    };
    let digest = identity::fingerprint(&(
        work_id,
        &work.input,
        &view,
        &sources,
        &memberships,
        &preview.resolution.new_references,
        &preview.offered.details,
    ))?;
    preview.revision.push('.');
    for byte in digest {
        write!(&mut preview.revision, "{byte:02x}").expect("writing to a String cannot fail");
    }
    preview.enrichment = Some(view);
    Ok(preview)
}

pub(crate) fn confirm(
    transaction: &Transaction<'_>,
    profile: Option<Uuid>,
    context: Option<&ProfileContext>,
    request: &EnrichmentConfirmation,
    verified: VerifiedPreview,
    cover: Option<PreparedCover>,
    reviews: &mut Reviews,
) -> Result<EnrichmentResult, ExternalError> {
    let ExternalDestination::Enrichment(work_id) = &request.binding.destination else {
        return Err(ExternalError::InvalidInput("destination"));
    };
    let preview = preview(transaction, work_id, verified)?;
    if request.binding.revision != preview.revision {
        return Err(ExternalError::PreviewUnavailable);
    }
    let id = media_id(work_id)?;
    let current = read_media(transaction, id)?.input;
    let mut draft = current.clone();
    let applied = rules::select(&mut draft, &preview.offered, &request.selections)?;
    if let Some(cover) = &cover
        && !cover.provenance().is_some_and(|provenance| {
            preview
                .sources
                .iter()
                .any(|source| source.reference == provenance.reference)
        })
    {
        return Err(ExternalError::RightsUnavailable);
    }
    if (!applied.is_empty() || cover.is_some())
        && !request.add_references
        && !preview.resolution.new_references.is_empty()
    {
        return Err(ExternalError::InvalidInput("references"));
    }
    let action = IdentityAction::Edit {
        id: work_id.to_owned(),
    };
    let facts = identity::facts(transaction, &action, &draft, profile)?;
    if facts.required() {
        if let Some(token) = request.identity_review.as_deref() {
            reviews.verify(
                token,
                &action,
                &draft,
                context,
                &facts,
                &IdentityDecision::SaveDistinct,
            )?;
        } else {
            return Ok(EnrichmentResult::ReviewIdentity {
                review: reviews.issue(&action, &draft, context, facts)?,
            });
        }
    }

    associate_saga(transaction, id, request, &preview)?;
    let updated = ExternalOfferedFields::from_input(&draft);
    if !applied.is_empty() {
        save_catalog_in_transaction(
            transaction,
            Some(work_id),
            draft,
            cover.map_or(CoverChange::Keep, CoverChange::Replace),
        )?;
    } else if let Some(cover) = cover {
        change_cover(
            transaction,
            CoverScope::Shared,
            id,
            CoverChange::Replace(cover),
        )?;
    }
    if request.add_references || !applied.is_empty() {
        save_attributions(transaction, id, &preview, &current, &updated, &applied)?;
    }
    Ok(EnrichmentResult::Saved)
}

fn associate_saga(
    transaction: &Transaction<'_>,
    work: Uuid,
    request: &EnrichmentConfirmation,
    preview: &ExternalPreview,
) -> Result<(), ExternalError> {
    let Some(choice) = request.saga else {
        return Ok(());
    };
    let (
        ExternalOfferedDetails::Film {
            suggested_saga: Some(name),
            ..
        },
        Some(view),
    ) = (&preview.offered.details, &preview.enrichment)
    else {
        return Err(ExternalError::InvalidInput("saga_id"));
    };
    let saga = match choice {
        EnrichmentSaga::Create if view.saga_candidates.is_empty() && request.saga_id.is_none() => {
            let id = Uuid::new_v4();
            apply_saga(
                transaction,
                SagaChange::Create {
                    id,
                    name: name.clone(),
                },
            )
            .map_err(saga_error)?;
            id
        }
        EnrichmentSaga::Associate => {
            let candidate = view
                .saga_candidates
                .iter()
                .find(|candidate| Some(&candidate.id) == request.saga_id.as_ref())
                .ok_or(ExternalError::InvalidInput("saga_id"))?;
            media_id(&candidate.id)?
        }
        _ => return Err(ExternalError::InvalidInput("saga_id")),
    };
    apply_saga(
        transaction,
        SagaChange::AppendMembers {
            saga,
            works: vec![work],
        },
    )
    .map_err(saga_error)
}

fn save_attributions(
    connection: &Connection,
    id: Uuid,
    preview: &ExternalPreview,
    current: &MediaInput,
    updated: &ExternalOfferedFields,
    applied: &[EnrichmentSelection],
) -> Result<(), ExternalError> {
    let current = ExternalOfferedFields::from_input(current);
    for selection in applied {
        if selection.mode == EnrichmentMode::Replace || current.value(selection.field).is_none() {
            connection.execute(
                "DELETE FROM field_attribution WHERE field_code = ?2 AND reference_id IN
                    (SELECT id FROM external_reference WHERE media_id = ?1)",
                (id.as_bytes().as_slice(), selection.field.code()),
            )?;
        }
    }
    for source in &preview.sources {
        let reference_id = if preview
            .resolution
            .new_references
            .contains(&source.reference)
        {
            insert_reference(connection, id, source)?
        } else {
            let reference = &source.reference;
            connection.query_row(
                "SELECT id FROM external_reference WHERE media_id = ?1
                    AND provider = ?2 AND namespace = ?3 AND external_id = ?4",
                (
                    id.as_bytes().as_slice(),
                    reference.provider.code(),
                    reference.namespace.code(),
                    &reference.external_id,
                ),
                |row| row.get(0),
            )?
        };
        for attribution in &source.attributions {
            if let Some(selection) = applied
                .iter()
                .find(|selection| selection.field == attribution.field)
            {
                let modified = (selection.mode == EnrichmentMode::Complement
                    && current.value(selection.field).is_some())
                    || updated.value(selection.field) != preview.offered.value(selection.field);
                write_attribution(connection, reference_id, attribution, modified)?;
            }
        }
    }
    Ok(())
}
