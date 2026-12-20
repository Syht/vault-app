use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::time::Instant;
use uuid::Uuid;

use super::{
    ExternalConfirmation, ExternalDestination, ExternalError, ExternalPreviewBinding,
    VerifiedPreview,
};
use crate::profiles::{ProfileContext, ProfileError};

const LIFETIME: Duration = Duration::from_secs(30 * 60);
const MAX_SNAPSHOTS: usize = 8;
const MAX_BYTES: usize = 64 * 1024;

struct Entry {
    token: Uuid,
    deadline: Instant,
    destination: ExternalDestination,
    context: Option<ProfileContext>,
    revision: String,
    snapshot: VerifiedPreview,
    in_use: bool,
    epoch: u64,
}

#[derive(Default)]
pub(super) struct Snapshots(Arc<Mutex<VecDeque<Entry>>>);

impl Snapshots {
    pub(super) fn insert(
        &self,
        snapshot: VerifiedPreview,
        destination: ExternalDestination,
        context: Option<ProfileContext>,
        revision: String,
        verified_at: Instant,
        epoch: u64,
    ) -> Result<String, ExternalError> {
        let bytes = serde_json::to_vec(&snapshot).map_err(|_| ProfileError::Internal)?;
        let deadline = verified_at + LIFETIME;
        if bytes.len() > MAX_BYTES || deadline <= Instant::now() {
            return Err(ExternalError::PreviewUnavailable);
        }
        let mut entries = self.0.lock().map_err(|_| ProfileError::Internal)?;
        prune(&mut entries);
        if entries.len() == MAX_SNAPSHOTS {
            let oldest = entries
                .iter()
                .position(|entry| !entry.in_use)
                .ok_or(ExternalError::PreviewInUse)?;
            entries.remove(oldest);
        }
        let token = Uuid::new_v4();
        entries.push_back(Entry {
            token,
            deadline,
            destination,
            context,
            revision,
            snapshot,
            in_use: false,
            epoch,
        });
        Ok(token.to_string())
    }

    pub(super) fn lease(
        &self,
        request: &ExternalConfirmation,
    ) -> Result<(Lease, VerifiedPreview), ExternalError> {
        let mut entries = self.0.lock().map_err(|_| ProfileError::Internal)?;
        prune(&mut entries);
        let entry = find(&mut entries, request)?;
        Ok(self.acquire(entry))
    }

    pub(super) fn lease_for_rebind(
        &self,
        request: &ExternalPreviewBinding,
    ) -> Result<(Lease, VerifiedPreview), ExternalError> {
        let mut entries = self.0.lock().map_err(|_| ProfileError::Internal)?;
        prune(&mut entries);
        let entry = locate(&mut entries, &request.preview_token)?;
        if entry.snapshot.media_type != request.media_type
            || entry.snapshot.reference != request.reference
            || entry.snapshot.edition_id != request.edition_id
            || entry.revision != request.revision
            || (matches!(entry.destination, ExternalDestination::Enrichment(_))
                || matches!(request.destination, ExternalDestination::Enrichment(_)))
                && entry.destination != request.destination
        {
            return Err(ExternalError::PreviewUnavailable);
        }
        Ok(self.acquire(entry))
    }

    fn acquire(&self, entry: &mut Entry) -> (Lease, VerifiedPreview) {
        entry.in_use = true;
        (
            Lease {
                entries: Arc::clone(&self.0),
                token: entry.token,
                context: entry.context.clone(),
                epoch: entry.epoch,
            },
            entry.snapshot.clone(),
        )
    }

    pub(super) fn check(&self, request: &ExternalConfirmation) -> Result<(), ExternalError> {
        let mut entries = self.0.lock().map_err(|_| ProfileError::Internal)?;
        prune(&mut entries);
        find(&mut entries, request).map(|_| ())
    }
}

fn find<'a>(
    entries: &'a mut VecDeque<Entry>,
    request: &ExternalConfirmation,
) -> Result<&'a mut Entry, ExternalError> {
    let entry = locate(entries, &request.preview_token)?;
    if entry.destination != request.destination
        || entry.snapshot.media_type != request.media_type
        || entry.snapshot.reference != request.reference
        || entry.snapshot.edition_id != request.edition_id
        || entry.revision != request.revision
    {
        return Err(ExternalError::PreviewUnavailable);
    }
    Ok(entry)
}

fn locate<'a>(
    entries: &'a mut VecDeque<Entry>,
    token: &str,
) -> Result<&'a mut Entry, ExternalError> {
    let token = Uuid::parse_str(token).map_err(|_| ExternalError::PreviewUnavailable)?;
    let entry = entries
        .iter_mut()
        .find(|entry| entry.token == token && entry.deadline > Instant::now())
        .ok_or(ExternalError::PreviewUnavailable)?;
    if entry.in_use {
        return Err(ExternalError::PreviewInUse);
    }
    Ok(entry)
}

fn prune(entries: &mut VecDeque<Entry>) {
    let now = Instant::now();
    entries.retain(|entry| entry.in_use || entry.deadline > now);
}

pub(crate) struct Lease {
    entries: Arc<Mutex<VecDeque<Entry>>>,
    token: Uuid,
    context: Option<ProfileContext>,
    epoch: u64,
}

impl Lease {
    pub(crate) fn epoch(&self) -> u64 {
        self.epoch
    }

    pub(crate) fn context(&self) -> Option<&ProfileContext> {
        self.context.as_ref()
    }

    pub(crate) fn rebind(self, destination: ExternalDestination, revision: String) {
        if let Ok(mut entries) = self.entries.lock()
            && let Some(entry) = entries.iter_mut().find(|entry| entry.token == self.token)
        {
            entry.destination = destination;
            entry.revision = revision;
        }
    }

    pub(crate) fn renew(self, revision: String) {
        if let Ok(mut entries) = self.entries.lock()
            && let Some(entry) = entries.iter_mut().find(|entry| entry.token == self.token)
        {
            entry.revision = revision;
        }
    }

    pub(crate) fn consume(self) {
        if let Ok(mut entries) = self.entries.lock() {
            entries.retain(|entry| entry.token != self.token);
        }
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        if let Ok(mut entries) = self.entries.lock() {
            if let Some(entry) = entries.iter_mut().find(|entry| entry.token == self.token) {
                entry.in_use = false;
            }
            prune(&mut entries);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::{MediaDetails, MediaInput, ReleaseState};
    use crate::discovery::test_preview;

    fn prepared() -> (VerifiedPreview, ExternalConfirmation) {
        let snapshot = test_preview("OL123W", "A book", None);
        let request = ExternalConfirmation {
            media_type: snapshot.media_type,
            reference: snapshot.reference.clone(),
            edition_id: None,
            revision: "fixture".into(),
            preview_token: String::new(),
            input: MediaInput {
                title: "A book".into(),
                original_title: None,
                description: None,
                release_date: None,
                end_date: None,
                release_state: Some(ReleaseState::Complete),
                genres: Vec::new(),
                details: MediaDetails::Book {
                    authors: Vec::new(),
                    edition: None,
                    page_count: None,
                },
            },
            destination: ExternalDestination::Catalog,
            expected_media_id: None,
            decision: None,
            saga_id: None,
            sagas: Default::default(),
            cover_context: None,
        };
        (snapshot, request)
    }

    #[test]
    fn lease_is_exclusive_and_keeps_oldest_available_entry_evictable() {
        let snapshots = Snapshots::default();
        let (snapshot, mut request) = prepared();
        let insert = || {
            snapshots
                .insert(
                    snapshot.clone(),
                    ExternalDestination::Catalog,
                    None,
                    "fixture".into(),
                    Instant::now(),
                    0,
                )
                .unwrap()
        };
        request.preview_token = insert();
        let (lease, _) = snapshots.lease(&request).unwrap();
        assert_eq!(snapshots.check(&request), Err(ExternalError::PreviewInUse));
        let second = insert();
        for _ in 2..=MAX_SNAPSHOTS {
            insert();
        }
        let mut evicted = request.clone();
        evicted.preview_token = second;
        assert_eq!(
            snapshots.check(&evicted),
            Err(ExternalError::PreviewUnavailable)
        );
        drop(lease);
        assert!(snapshots.check(&request).is_ok());
        snapshots.lease(&request).unwrap().0.consume();
        assert_eq!(
            snapshots.check(&request),
            Err(ExternalError::PreviewUnavailable)
        );
    }

    #[test]
    fn expired_and_oversized_preparations_are_unavailable() {
        let snapshots = Snapshots::default();
        let (mut snapshot, mut request) = prepared();
        request.preview_token = snapshots
            .insert(
                snapshot.clone(),
                request.destination.clone(),
                None,
                request.revision.clone(),
                Instant::now(),
                0,
            )
            .unwrap();
        let (lease, _) = snapshots.lease(&request).unwrap();
        snapshots.0.lock().unwrap()[0].deadline = Instant::now();
        assert_eq!(
            snapshots.check(&request),
            Err(ExternalError::PreviewUnavailable)
        );
        drop(lease);
        assert!(snapshots.0.lock().unwrap().is_empty());
        snapshot.offered.title = "x".repeat(MAX_BYTES);
        assert_eq!(
            snapshots.insert(
                snapshot,
                request.destination,
                None,
                request.revision,
                Instant::now(),
                0,
            ),
            Err(ExternalError::PreviewUnavailable)
        );
    }
}
