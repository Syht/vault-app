use std::collections::BTreeSet;
use std::time::Duration;

use serde_json::{Value, json};

use super::{
    ExternalAttribution, ExternalError, ExternalNamespace, ExternalOfferedDetails,
    ExternalOfferedFields, ExternalProvider, ExternalReference, ExternalSearchCandidate,
    ExternalSource, MangaFormat, MediaType, PartialDate, ProviderResponse, Transport,
    VerifiedPreview, network_failure, text,
};
use crate::network::{application_user_agent, transport::ProviderBudget};

use super::search_cache::SearchCache;

const API: &str = "https://api.mangaupdates.com/v1/series";
const POLICY: &str = "LicenseRef-MangaUpdates-API-Policy";
const CREDIT: &str = "MangaUpdates";
const LIMIT: usize = 25;

pub(super) struct MangaUpdates {
    transport: Transport,
    budget: ProviderBudget,
    cache: SearchCache,
}

impl Default for MangaUpdates {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(Duration::from_secs(1)),
            cache: SearchCache::default(),
        }
    }
}

impl MangaUpdates {
    pub(super) async fn cover_url(
        &self,
        reference: &ExternalReference,
        thumbnail: bool,
    ) -> Result<Option<String>, ExternalError> {
        let id = reference_id(reference).ok_or(ExternalError::InvalidInput("reference"))?;
        let started = tokio::time::Instant::now();
        let response = self
            .transport
            .get(
                &self.budget,
                &format!("{API}/{id}"),
                &[],
                application_user_agent(),
                started,
            )
            .await
            .map_err(|error| network_failure(error, started, true))?;
        let response = ProviderResponse::decode(response, started)?;
        if record_id(&response.data) != Some(id) || !is_manga(&response.data) {
            return Err(response.invalid());
        }
        let name = if thumbnail { "thumb" } else { "original" };
        Ok(response.data["image"]["url"][name]
            .as_str()
            .map(str::to_owned))
    }

    pub(super) async fn search(
        &self,
        query: &str,
        page: u16,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let query = query.trim();
        if query.is_empty() || query.chars().count() > 255 || query.contains('\0') {
            return Err(ExternalError::InvalidInput("query"));
        }
        let cache_key = format!("{page}:{query}");
        let started = tokio::time::Instant::now();
        if let Some(result) = self.cache.get(MediaType::Manga, &cache_key, started) {
            return Ok(result);
        }
        let body = serde_json::to_string(
            &json!({"search": query, "stype": "title", "page": page, "perpage": LIMIT}),
        )
        .map_err(|_| ExternalError::InvalidInput("query"))?;
        let response = self
            .transport
            .send(&self.budget, started, |client| {
                client
                    .post(format!("{API}/search"))
                    .header("Accept", "application/json")
                    .header("Content-Type", "application/json")
                    .header("User-Agent", application_user_agent())
                    .body(body)
            })
            .await
            .map_err(|error| network_failure(error, started, false))?;
        let response = ProviderResponse::decode(response, started)?;
        let results = response.data["results"]
            .as_array()
            .ok_or_else(|| response.invalid())?;
        let mut ids = BTreeSet::new();
        let candidates = results
            .iter()
            .take(LIMIT)
            .filter_map(|hit| {
                let item = &hit["record"];
                let id = record_id(item)?;
                if !ids.insert(id) || !is_manga(item) {
                    return None;
                }
                Some(ExternalSearchCandidate {
                    title_language_fallback: None,
                    reference: reference(id),
                    title: text(&item["title"], 255)?.to_owned(),
                    authors: Vec::new(),
                    first_publish_year: year(item),
                    suggested_edition: None,
                })
            })
            .collect();
        let page_size = response.data["per_page"]
            .as_u64()
            .filter(|size| (1..=LIMIT as u64).contains(size))
            .unwrap_or(LIMIT as u64);
        let result = (
            candidates,
            response.data["total_hits"]
                .as_u64()
                .is_some_and(|total| total > u64::from(page) * page_size),
        );
        self.cache.insert(
            MediaType::Manga,
            &cache_key,
            result.clone(),
            tokio::time::Instant::now(),
        );
        Ok(result)
    }

    pub(super) async fn preview(
        &self,
        reference: &ExternalReference,
        edition_id: Option<&str>,
    ) -> Result<VerifiedPreview, ExternalError> {
        let id = reference_id(reference).ok_or(ExternalError::InvalidInput("reference"))?;
        if edition_id.is_some() {
            return Err(ExternalError::InvalidEdition);
        }
        let started = tokio::time::Instant::now();
        let response = self
            .transport
            .get(
                &self.budget,
                &format!("{API}/{id}"),
                &[],
                application_user_agent(),
                started,
            )
            .await
            .map_err(|error| network_failure(error, started, true))?;
        let response = ProviderResponse::decode(response, started)?;
        normalize(&response, reference, id)
    }
}

fn normalize(
    response: &ProviderResponse,
    reference: &ExternalReference,
    id: u64,
) -> Result<VerifiedPreview, ExternalError> {
    let item = &response.data;
    if record_id(item) != Some(id) || !is_manga(item) {
        return Err(response.invalid());
    }
    let canonical_url = public_url(reference).ok_or_else(|| response.invalid())?;
    let offered = ExternalOfferedFields {
        title: text(&item["title"], 255)
            .ok_or_else(|| response.invalid())?
            .to_owned(),
        original_title: None,
        release_date: year(item).and_then(|year| PartialDate::from_iso(&format!("{year:04}"))),
        end_date: None,
        release_state: None,
        genres: Vec::new(),
        details: ExternalOfferedDetails::Manga {
            format: (item["type"].as_str() == Some("One Shot")).then_some(MangaFormat::OneShot),
            authors: contributors(item, "Author"),
            illustrators: contributors(item, "Artist"),
            chapters_count: None,
            volume_count: None,
            demographic: None,
        },
    };
    let attributions = offered
        .values()
        .map(|(field, _)| ExternalAttribution {
            field,
            source_url: canonical_url.clone(),
            rights_policy: POLICY.to_owned(),
            credit: CREDIT.to_owned(),
            modified: false,
        })
        .collect();
    Ok(VerifiedPreview {
        media_type: MediaType::Manga,
        reference: reference.clone(),
        edition_id: None,
        offered,
        first_publish_year: year(item),
        sources: vec![ExternalSource {
            reference: reference.clone(),
            canonical_url,
            verified_at: None,
            attributions,
        }],
    })
}

fn contributors(item: &Value, role: &str) -> Vec<String> {
    let mut keys = BTreeSet::new();
    item["authors"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            if entry["type"].as_str() != Some(role) {
                return None;
            }
            let name = text(&entry["name"], 255)?;
            let key = crate::catalog::normalize_title(name);
            (!key.is_empty() && keys.insert(key)).then(|| name.to_owned())
        })
        .take(100)
        .collect()
}

fn is_manga(item: &Value) -> bool {
    matches!(
        item["type"].as_str(),
        Some("Manga" | "Manhwa" | "Manhua" | "One Shot")
    )
}

fn year(item: &Value) -> Option<u16> {
    let value = item["year"].as_str()?.trim();
    if value.len() != 4 {
        return None;
    }
    value.parse().ok().filter(|year| *year != 0)
}

fn record_id(item: &Value) -> Option<u64> {
    item["series_id"].as_u64().filter(|id| *id != 0)
}

fn reference(id: u64) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::MangaUpdates,
        namespace: ExternalNamespace::Work,
        external_id: id.to_string(),
    }
}

fn reference_id(reference: &ExternalReference) -> Option<u64> {
    let id = reference.external_id.parse().ok()?;
    (id != 0 && *reference == self::reference(id)).then_some(id)
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let mut id = reference_id(reference)?;
    let mut chars = Vec::new();
    const DIGITS: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    while id > 0 {
        chars.push(char::from(DIGITS[(id % 36) as usize]));
        id /= 36;
    }
    Some(format!(
        "https://www.mangaupdates.com/series/{}",
        chars.into_iter().rev().collect::<String>()
    ))
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    source.public_url().is_some()
        && source.attributions.iter().all(|entry| {
            entry.rights_policy == POLICY
                && entry.credit == CREDIT
                && entry.source_url == source.canonical_url
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_factual_manga_metadata_without_inferring_format_or_progress() {
        let response = ProviderResponse {
            data: json!({"series_id": 42, "title": "Sample", "type": "Manga", "year": "2004",
            "description": "Editorial content", "authors": [
                {"name":"Creator","type":"Author"},
                {"name":" creator ","type":"Author"}
            ]}),
            status: 200,
            started: tokio::time::Instant::now(),
        };
        let approved = normalize(&response, &reference(42), 42).unwrap();
        assert_eq!(approved.offered.release_date, PartialDate::from_iso("2004"));
        assert!(
            matches!(approved.offered.details, ExternalOfferedDetails::Manga {
            format: None, chapters_count: None, volume_count: None, ref authors, ..
        } if authors == &["Creator"])
        );
        assert!(rights_allowed(&approved.sources[0]));
        assert!(normalize(&response, &reference(43), 43).is_err());
    }
}
