use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;

use serde_json::Value;
use tokio::time::Instant;

use crate::catalog::MediaType;
use crate::network::transport::ProviderBudget;
use crate::network::{
    OPEN_LIBRARY_SEARCH_FIELDS, OPEN_LIBRARY_SEARCH_URL, PROJECT_CONTACT,
    identified_open_library_client, open_library_id,
};

use super::{
    ExternalAttribution, ExternalEditionHint, ExternalError, ExternalFieldCode, ExternalNamespace,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalProvider, ExternalReference,
    ExternalSearchCandidate, ExternalSource, ProviderResponse, Transport, VerifiedPreview, busy,
    constrained_text, network_failure, text,
};

const BASE_URL: &str = "https://openlibrary.org";
const POLICY: &str = "LicenseRef-OpenLibrary-Factual-Metadata";
const CREDIT: &str = "Open Library";
const WORK_FIELDS: &str = "key,title,author_name,first_publish_year";
const SEARCH_LIMIT: usize = 12;
const CACHE_SIZE: usize = 64;
const CACHE_TTL: Duration = Duration::from_secs(120);

pub(super) struct OpenLibrary {
    transport: Transport,
    client: Option<ClientIdentity>,
    operation: tokio::sync::Mutex<()>,
    cache: Mutex<SearchCache>,
}

struct ClientIdentity {
    user_agent: String,
    budget: ProviderBudget,
}

#[derive(Default)]
struct SearchCache(VecDeque<CachedSearch>);

struct CachedSearch {
    query: String,
    stored_at: Instant,
    candidates: Vec<ExternalSearchCandidate>,
}

impl Default for OpenLibrary {
    fn default() -> Self {
        Self::with_contact(option_env!("VAULT_OPEN_LIBRARY_CONTACT").or(Some(PROJECT_CONTACT)))
    }
}

impl OpenLibrary {
    fn with_contact(contact: Option<&str>) -> Self {
        Self {
            transport: Transport::default(),
            client: identified_open_library_client(contact).map(|(user_agent, interval)| {
                ClientIdentity {
                    user_agent,
                    budget: ProviderBudget::new(interval),
                }
            }),
            operation: tokio::sync::Mutex::new(()),
            cache: Mutex::default(),
        }
    }

    pub(super) async fn search(
        &self,
        query: &str,
    ) -> Result<Vec<ExternalSearchCandidate>, ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let started = Instant::now();
        let client = self
            .client
            .as_ref()
            .ok_or(ExternalError::ProviderUnconfigured)?;
        if let Some(candidates) = self.cached(query, started) {
            return Ok(candidates);
        }
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        if let Some(candidates) = self.cached(query, Instant::now()) {
            return Ok(candidates);
        }

        let response = self
            .get_search(
                client,
                ("title", query),
                SEARCH_LIMIT,
                OPEN_LIBRARY_SEARCH_FIELDS,
                started,
                false,
            )
            .await?;
        let documents =
            documents(&response.data, SEARCH_LIMIT).ok_or_else(|| response.invalid())?;
        let mut candidates = Vec::new();
        for candidate in documents.iter().filter_map(search_candidate) {
            if !candidates
                .iter()
                .any(|existing: &ExternalSearchCandidate| existing.reference == candidate.reference)
            {
                candidates.push(candidate);
            }
        }
        if !documents.is_empty() && candidates.is_empty() {
            return Err(response.invalid());
        }
        self.cache
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .insert(query, candidates.clone(), Instant::now());
        Ok(candidates)
    }

    fn cached(&self, query: &str, now: Instant) -> Option<Vec<ExternalSearchCandidate>> {
        self.cache
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .get(query, now)
    }

    pub(super) async fn preview(
        &self,
        reference: &ExternalReference,
        edition_id: Option<&str>,
    ) -> Result<VerifiedPreview, ExternalError> {
        let work_id = work_id(&reference.external_id)
            .filter(|_| reference.namespace == ExternalNamespace::Work)
            .ok_or(ExternalError::InvalidInput("reference"))?;
        let edition_id = edition_id
            .map(|id| self::edition_id(id).ok_or(ExternalError::InvalidEdition))
            .transpose()?;
        let started = Instant::now();
        let client = self
            .client
            .as_ref()
            .ok_or(ExternalError::ProviderUnconfigured)?;
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        let query = format!("key:\"/works/{work_id}\"");
        let response = self
            .get_search(client, ("q", &query), 1, WORK_FIELDS, started, true)
            .await?;
        let documents = documents(&response.data, 1).ok_or_else(|| response.invalid())?;
        let work = documents.first().ok_or(ExternalError::NotFound)?;
        let mut verified = work_preview(work, work_id).ok_or_else(|| response.invalid())?;
        if let Some(edition_id) = edition_id {
            let url = format!("{}/books/{edition_id}.json", BASE_URL);
            let response = self.get(client, &url, &[], started, true).await?;
            add_edition(&mut verified, response, edition_id)?;
        }
        Ok(verified)
    }

    async fn get_search(
        &self,
        client: &ClientIdentity,
        query: (&str, &str),
        limit: usize,
        fields: &str,
        started: Instant,
        lookup: bool,
    ) -> Result<ProviderResponse, ExternalError> {
        self.get(
            client,
            OPEN_LIBRARY_SEARCH_URL,
            &[
                query,
                ("fields", fields),
                ("lang", "fr"),
                ("limit", &limit.to_string()),
            ],
            started,
            lookup,
        )
        .await
    }

    async fn get(
        &self,
        client: &ClientIdentity,
        endpoint: &str,
        query: &[(&str, &str)],
        started: Instant,
        lookup: bool,
    ) -> Result<ProviderResponse, ExternalError> {
        let response = self
            .transport
            .get(&client.budget, endpoint, query, &client.user_agent, started)
            .await
            .map_err(|failure| network_failure(failure, started, lookup))?;
        ProviderResponse::decode(response, started)
    }
}

impl SearchCache {
    fn get(&mut self, query: &str, now: Instant) -> Option<Vec<ExternalSearchCandidate>> {
        self.0
            .retain(|entry| now.duration_since(entry.stored_at) < CACHE_TTL);
        self.0
            .iter()
            .find(|entry| entry.query == query)
            .map(|entry| entry.candidates.clone())
    }

    fn insert(&mut self, query: &str, candidates: Vec<ExternalSearchCandidate>, now: Instant) {
        if self.0.len() >= CACHE_SIZE {
            self.0.pop_front();
        }
        self.0.push_back(CachedSearch {
            query: query.to_owned(),
            stored_at: now,
            candidates,
        });
    }
}

fn documents(value: &Value, limit: usize) -> Option<&[Value]> {
    value
        .get("docs")?
        .as_array()
        .filter(|docs| docs.len() <= limit)
        .map(Vec::as_slice)
}

fn search_candidate(document: &Value) -> Option<ExternalSearchCandidate> {
    Some(ExternalSearchCandidate {
        reference: reference(work_id(document["key"].as_str()?)?, ExternalNamespace::Work),
        title: text(&document["title"], 255)?.to_owned(),
        authors: authors(document),
        first_publish_year: year(document),
        suggested_edition: suggested_edition(&document["editions"]["docs"][0]),
        network: None,
    })
}

fn suggested_edition(edition: &Value) -> Option<ExternalEditionHint> {
    Some(ExternalEditionHint {
        external_id: edition_id(edition["key"].as_str()?)?.to_owned(),
        title: text(&edition["title"], 255)?.to_owned(),
        language: text(&edition["language"][0], 16).map(str::to_owned),
    })
}

fn work_preview(document: &Value, expected: &str) -> Option<VerifiedPreview> {
    if work_id(document["key"].as_str()?)? != expected {
        return None;
    }
    let title = text(&document["title"], 255)?.to_owned();
    let names = authors(document).join(", ");
    let author = constrained_text(&names, 255).map(str::to_owned);
    let reference = reference(expected, ExternalNamespace::Work);
    let mut fields = vec![ExternalFieldCode::Title];
    if author.is_some() {
        fields.push(ExternalFieldCode::Author);
    }
    let source = source(reference.clone(), fields)?;
    Some(VerifiedPreview {
        media_type: MediaType::Book,
        reference,
        edition_id: None,
        offered: ExternalOfferedFields {
            title,
            release_date: None,
            end_date: None,
            release_state: None,
            genres: Vec::new(),
            details: ExternalOfferedDetails::Book {
                author,
                edition: None,
                page_count: None,
            },
        },
        first_publish_year: year(document),
        sources: vec![source],
    })
}

fn add_edition(
    preview: &mut VerifiedPreview,
    response: ProviderResponse,
    expected: &str,
) -> Result<(), ExternalError> {
    let edition = &response.data;
    if edition["key"].as_str().and_then(edition_id) != Some(expected) {
        return Err(response.invalid());
    }
    let belongs = edition["works"].as_array().is_some_and(|works| {
        matches!(works.as_slice(), [work] if work["key"].as_str().and_then(work_id) == Some(preview.reference.external_id.as_str()))
    });
    if !belongs {
        return Err(ExternalError::InvalidEdition);
    }
    preview.edition_id = Some(expected.to_owned());
    let ExternalOfferedDetails::Book {
        edition: offered_edition,
        page_count,
        ..
    } = &mut preview.offered.details
    else {
        return Err(response.invalid());
    };
    *offered_edition = text(&edition["edition_name"], 255).map(str::to_owned);
    *page_count = edition["number_of_pages"]
        .as_i64()
        .and_then(|pages| i32::try_from(pages).ok())
        .filter(|&pages| pages > 0);
    let reference = reference(expected, ExternalNamespace::Edition);
    let fields = [
        offered_edition.as_ref().map(|_| ExternalFieldCode::Edition),
        page_count.map(|_| ExternalFieldCode::PageCount),
    ];
    preview
        .sources
        .push(source(reference, fields.into_iter().flatten()).ok_or_else(|| response.invalid())?);
    Ok(())
}

fn reference(id: &str, namespace: ExternalNamespace) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::OpenLibrary,
        namespace,
        external_id: id.to_owned(),
    }
}

fn source(
    reference: ExternalReference,
    fields: impl IntoIterator<Item = ExternalFieldCode>,
) -> Option<ExternalSource> {
    let canonical_url = public_url(&reference)?;
    let attributions = fields
        .into_iter()
        .map(|field| ExternalAttribution {
            field,
            source_url: canonical_url.clone(),
            rights_policy: POLICY.to_owned(),
            credit: CREDIT.to_owned(),
            modified: false,
        })
        .collect();
    Some(ExternalSource {
        reference,
        canonical_url,
        verified_at: None,
        attributions,
    })
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let (path, id) = match reference.namespace {
        ExternalNamespace::Work => ("works", work_id(&reference.external_id)),
        ExternalNamespace::Edition => ("books", edition_id(&reference.external_id)),
        ExternalNamespace::Show | ExternalNamespace::Item => return None,
    };
    let id = id.filter(|id| *id == reference.external_id)?;
    Some(format!("{BASE_URL}/{path}/{id}"))
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    let reference = &source.reference;
    source.public_url().is_some()
        && source.attributions.iter().all(|attribution| {
            attribution.rights_policy == POLICY
                && attribution.credit == CREDIT
                && attribution.source_url == source.canonical_url
                && matches!(
                    (reference.namespace, attribution.field),
                    (
                        ExternalNamespace::Work,
                        ExternalFieldCode::Title | ExternalFieldCode::Author
                    ) | (
                        ExternalNamespace::Edition,
                        ExternalFieldCode::Edition | ExternalFieldCode::PageCount
                    )
                )
        })
}

fn authors(work: &Value) -> Vec<String> {
    work["author_name"]
        .as_array()
        .and_then(|authors| {
            authors
                .iter()
                .map(|author| text(author, 255).map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

fn year(work: &Value) -> Option<u16> {
    work["first_publish_year"]
        .as_u64()
        .filter(|year| (1..=9999).contains(year))
        .map(|year| year as u16)
}

fn work_id(key: &str) -> Option<&str> {
    open_library_id(key, "/works/", 'W')
}

fn edition_id(key: &str) -> Option<&str> {
    open_library_id(key, "/books/", 'M')
}

#[cfg(test)]
pub(crate) fn test_preview(id: &str, title: &str, edition: Option<&str>) -> VerifiedPreview {
    use serde_json::json;

    let mut verified = work_preview(
        &json!({
            "key": format!("/works/{id}"),
            "title": title,
            "author_name": ["A. Writer"],
            "first_publish_year": 1980,
            "description": "Excluded provider prose",
        }),
        id,
    )
    .unwrap();
    if let Some(edition) = edition {
        add_edition(
            &mut verified,
            ProviderResponse {
                data: json!({
                    "key": format!("/books/{edition}"),
                    "works": [{"key": format!("/works/{id}")}],
                    "edition_name": "Revised",
                    "number_of_pages": 240,
                }),
                status: 200,
                started: Instant::now(),
            },
            edition,
        )
        .unwrap();
    }
    verified
}

#[cfg(test)]
mod tests;
