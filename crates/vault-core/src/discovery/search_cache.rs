use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;

use tokio::time::Instant;

use crate::catalog::MediaType;

use super::ExternalSearchCandidate;

const CAPACITY: usize = 64;
const LIFETIME: Duration = Duration::from_secs(120);

#[derive(Default)]
pub(super) struct SearchCache(Mutex<VecDeque<CachedSearch>>);

struct CachedSearch {
    media_type: MediaType,
    query: String,
    stored_at: Instant,
    result: (Vec<ExternalSearchCandidate>, bool),
}

impl SearchCache {
    pub(super) fn get(
        &self,
        media_type: MediaType,
        query: &str,
        now: Instant,
    ) -> Option<(Vec<ExternalSearchCandidate>, bool)> {
        let mut entries = self.0.lock().unwrap_or_else(|error| error.into_inner());
        entries.retain(|entry| now.saturating_duration_since(entry.stored_at) < LIFETIME);
        entries
            .iter()
            .find(|entry| entry.media_type == media_type && entry.query == query)
            .map(|entry| entry.result.clone())
    }

    pub(super) fn insert(
        &self,
        media_type: MediaType,
        query: &str,
        result: (Vec<ExternalSearchCandidate>, bool),
        now: Instant,
    ) {
        let mut entries = self.0.lock().unwrap_or_else(|error| error.into_inner());
        entries.retain(|entry| {
            now.saturating_duration_since(entry.stored_at) < LIFETIME
                && !(entry.media_type == media_type && entry.query == query)
        });
        if entries.len() >= CAPACITY {
            entries.pop_front();
        }
        entries.push_back(CachedSearch {
            media_type,
            query: query.to_owned(),
            stored_at: now,
            result,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caches_empty_results_by_media_type_and_query_and_expires_at_two_minutes() {
        let cache = SearchCache::default();
        let now = Instant::now();
        for index in 0..=CAPACITY {
            cache.insert(
                MediaType::Film,
                &index.to_string(),
                (Vec::new(), false),
                now,
            );
        }
        assert_eq!(cache.0.lock().unwrap().len(), CAPACITY);
        assert_eq!(cache.get(MediaType::Film, "0", now), None);
        assert_eq!(cache.get(MediaType::Anime, "1", now), None);
        assert_eq!(
            cache.get(
                MediaType::Film,
                "1",
                now + LIFETIME - Duration::from_millis(1)
            ),
            Some((Vec::new(), false))
        );
        assert_eq!(cache.get(MediaType::Film, "1", now + LIFETIME), None);
        assert!(cache.0.lock().unwrap().is_empty());
    }
}
