mod classification;
mod metadata;

use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::time::Duration;

use serde_json::Value;
use tokio::sync::Mutex;
use tokio::time::Instant;

use crate::catalog::MediaType;
use crate::network::transport::{ProviderBudget, Transport, TransportResponse};
use crate::network::{NetworkProbeOutcome, PROJECT_CONTACT, application_user_agent};

use super::search_cache::SearchCache;
use super::{
    ExternalAttribution, ExternalError, ExternalFieldCode, ExternalNamespace, ExternalProvider,
    ExternalReference, ExternalSearchCandidate, ExternalSource, MetadataLanguage, VerifiedPreview,
    busy, constrained_text, invalid_response, network_failure,
};
use classification::{Classes, Kind};

const API_URL: &str = "https://www.wikidata.org/w/api.php";
const PUBLIC_URL: &str = "https://www.wikidata.org/wiki";
const POLICY: &str = "CC0-1.0";
const CREDIT: &str = "Wikidata";
const SEARCH_PAGE_SIZE: usize = 20;
const SEARCH_LIMIT: usize = 10;
const SECOND_PAGE_THRESHOLD: usize = 5;
const ENTITY_BATCH: usize = 8;
const OPERATION_REQUEST_LIMIT: usize = 24;
const DIRECTOR_ENRICHMENT_LIMIT: usize = 10;

type EntityMap = BTreeMap<String, Value>;

pub(super) struct Wikidata {
    transport: Transport,
    budget: ProviderBudget,
    classes: Mutex<Classes>,
    cache: SearchCache,
    user_agent: String,
}

impl Default for Wikidata {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::rolling(30, Duration::from_secs(60)),
            classes: Mutex::default(),
            cache: SearchCache::default(),
            user_agent: format!("{} ({PROJECT_CONTACT})", application_user_agent()),
        }
    }
}

struct Lookup<'a> {
    provider: &'a Wikidata,
    started: Instant,
    requests_left: usize,
    classes_left: usize,
    language: MetadataLanguage,
}

#[derive(Clone, Copy, Debug)]
enum RequestError {
    Oversized(ExternalError),
    Provider(ExternalError),
}

impl RequestError {
    fn external(self) -> ExternalError {
        match self {
            Self::Oversized(error) | Self::Provider(error) => error,
        }
    }
}

struct EntityBatch {
    entities: EntityMap,
    skipped: Option<RequestError>,
}

impl EntityBatch {
    fn enrichment(self) -> Result<EntityMap, ExternalError> {
        match self.skipped {
            Some(RequestError::Provider(error)) => Err(error),
            None | Some(RequestError::Oversized(_)) => Ok(self.entities),
        }
    }
}

struct SearchPage {
    ids: Vec<String>,
    next: Option<usize>,
}

struct SearchSelection {
    candidates: Vec<ExternalSearchCandidate>,
    credit_ids: BTreeMap<String, String>,
    seen: BTreeSet<String>,
    incomplete: Option<ExternalError>,
}

impl Wikidata {
    pub(super) async fn search(
        &self,
        media_type: MediaType,
        query: &str,
        language: MetadataLanguage,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let mut lookup = Lookup::new(self, language);
        let cache_key = format!("{}:{query}", language.code());
        if let Some(candidates) = self.cache.get(media_type, &cache_key, lookup.started) {
            return Ok(candidates);
        }
        let mut classes = self.classes.try_lock().map_err(|_| busy(lookup.started))?;
        if let Some(candidates) = self.cache.get(media_type, &cache_key, Instant::now()) {
            return Ok(candidates);
        }
        let mut selection = SearchSelection {
            candidates: Vec::new(),
            credit_ids: BTreeMap::new(),
            seen: BTreeSet::new(),
            incomplete: None,
        };
        let first = lookup.search_page(query, language.code(), 0).await?;
        let next = first.next;
        lookup
            .collect_candidates(media_type, first, &mut classes, &mut selection)
            .await;
        if selection.candidates.len() < SECOND_PAGE_THRESHOLD {
            let (language, offset) =
                next.map_or((language.fallback(), 0), |offset| (language, offset));
            match lookup.search_page(query, language.code(), offset).await {
                Ok(page) => {
                    lookup
                        .collect_candidates(media_type, page, &mut classes, &mut selection)
                        .await;
                }
                Err(error) => {
                    selection.incomplete = prefer_failure(selection.incomplete, Some(error));
                }
            }
        }
        if selection.candidates.is_empty()
            && let Some(error) = selection.incomplete
        {
            return Err(error);
        }

        // Batched optional labels help distinguish same-title films.
        if !selection.credit_ids.is_empty() {
            let ids = selection
                .credit_ids
                .values()
                .cloned()
                .collect::<BTreeSet<_>>();
            let ids = ids
                .into_iter()
                .take(DIRECTOR_ENRICHMENT_LIMIT)
                .collect::<Vec<_>>();
            let credits = lookup.entities(&ids, "labels").await;
            selection.incomplete = prefer_failure(
                selection.incomplete,
                credits.skipped.map(RequestError::external),
            );
            for candidate in &mut selection.candidates {
                if let Some(label) = selection
                    .credit_ids
                    .get(&candidate.reference.external_id)
                    .and_then(|id| credits.entities.get(id))
                    .and_then(|entity| metadata::label(entity, language))
                {
                    candidate.authors.push(label.to_owned());
                }
            }
        }
        let partial = selection.incomplete.is_some();
        if !partial {
            self.cache.insert(
                media_type,
                &cache_key,
                (selection.candidates.clone(), partial),
                Instant::now(),
            );
        }
        Ok((selection.candidates, partial))
    }

    pub(super) async fn preview(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition_id: Option<&str>,
        language: MetadataLanguage,
    ) -> Result<VerifiedPreview, ExternalError> {
        let id = reference_id(reference).ok_or(ExternalError::InvalidInput("reference"))?;
        if edition_id.is_some() {
            return Err(ExternalError::InvalidEdition);
        }
        let mut lookup = Lookup::new(self, language);
        let _operation = self.classes.try_lock().map_err(|_| busy(lookup.started))?;
        let mut result = lookup.entities(&[id.to_owned()], "labels|claims").await;
        if let Some(error) = result.skipped {
            return Err(error.external());
        }
        let entity = result.entities.remove(id).ok_or(ExternalError::NotFound)?;
        if entity_id(&entity) != Some(id) {
            return Err(ExternalError::NotFound);
        }
        // Confirmation uses freshly fetched class evidence as well as a fresh work.
        let (qualified, incomplete) = lookup
            .qualify(
                media_type,
                std::iter::once(&entity),
                &mut Classes::default(),
            )
            .await;
        let kind = qualified
            .get(id)
            .copied()
            .ok_or_else(|| incomplete.unwrap_or(ExternalError::NotFound))?;
        let title = metadata::title(&entity, language)
            .ok_or_else(|| invalid_response(200, lookup.started))?;
        let (labels, claims) = metadata::related(&entity, kind);
        let mut related = lookup
            .entities(&claims, "labels|claims")
            .await
            .enrichment()?;
        related.extend(lookup.entities(&labels, "labels").await.enrichment()?);
        let offered = metadata::offered(&entity, kind, title, &related, language);
        let canonical_url = format!("{PUBLIC_URL}/{id}");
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
            media_type,
            reference: reference.clone(),
            edition_id: None,
            first_publish_year: metadata::release(&entity, kind).map(|date| date.year),
            offered,
            sources: vec![ExternalSource {
                reference: reference.clone(),
                canonical_url,
                verified_at: None,
                attributions,
            }],
        })
    }
}

impl<'a> Lookup<'a> {
    fn new(provider: &'a Wikidata, language: MetadataLanguage) -> Self {
        Self {
            provider,
            language,
            started: Instant::now(),
            requests_left: OPERATION_REQUEST_LIMIT,
            classes_left: classification::MAX_CLASS_LOOKUPS,
        }
    }

    async fn get(&mut self, arguments: &[(&str, &str)]) -> Result<Value, RequestError> {
        let invalid = || RequestError::Provider(invalid_response(200, self.started));
        if self.requests_left == 0 {
            return Err(invalid());
        }
        self.requests_left -= 1;
        let mut query = vec![("format", "json")];
        query.extend_from_slice(arguments);
        let response = self
            .provider
            .transport
            .get(
                &self.provider.budget,
                API_URL,
                &query,
                &self.provider.user_agent,
                self.started,
            )
            .await
            .map_err(|failure| {
                let oversized = failure.outcome == NetworkProbeOutcome::ResponseTooLarge;
                let error = network_failure(failure, self.started, false);
                if oversized {
                    RequestError::Oversized(error)
                } else {
                    RequestError::Provider(error)
                }
            })?;
        self.decode_action(response).await
    }

    async fn decode_action(&self, response: TransportResponse) -> Result<Value, RequestError> {
        let invalid =
            || RequestError::Provider(invalid_response(response.status.as_u16(), self.started));
        let data: Value = serde_json::from_slice(&response.body).map_err(|_| invalid())?;
        if !data.is_object() {
            return Err(invalid());
        }
        if let Some(error) = data.get("error") {
            let outcome = match error["code"].as_str() {
                Some("ratelimited") => NetworkProbeOutcome::RateLimited,
                Some("maxlag") => NetworkProbeOutcome::ServiceUnavailable,
                _ => return Err(invalid()),
            };
            let failure = self
                .provider
                .budget
                .action_cooldown(&response, outcome)
                .await;
            return Err(RequestError::Provider(network_failure(
                failure,
                self.started,
                false,
            )));
        }
        Ok(data)
    }

    async fn search_page(
        &mut self,
        query: &str,
        language: &str,
        offset: usize,
    ) -> Result<SearchPage, ExternalError> {
        let page = self
            .get(&[
                ("action", "wbsearchentities"),
                ("search", query),
                ("type", "item"),
                ("language", language),
                ("uselang", language),
                ("limit", &SEARCH_PAGE_SIZE.to_string()),
                ("continue", &offset.to_string()),
            ])
            .await
            .map_err(RequestError::external)?;
        decode_page(&page, offset).ok_or_else(|| invalid_response(200, self.started))
    }

    async fn collect_candidates(
        &mut self,
        media_type: MediaType,
        page: SearchPage,
        classes: &mut Classes,
        selection: &mut SearchSelection,
    ) {
        let batch = self.entities(&page.ids, "labels|claims").await;
        selection.incomplete = prefer_failure(
            selection.incomplete,
            batch.skipped.map(RequestError::external),
        );
        let ranked = page.ids.iter().filter_map(|id| batch.entities.get(id));
        let (qualified, incomplete) = self.qualify(media_type, ranked, classes).await;
        selection.incomplete = prefer_failure(selection.incomplete, incomplete);
        for id in page.ids {
            if selection.candidates.len() >= SEARCH_LIMIT {
                break;
            }
            let Some(entity) = batch.entities.get(&id) else {
                continue;
            };
            let Some(id) = entity_id(entity) else {
                continue;
            };
            let Some(kind) = qualified.get(id).copied() else {
                continue;
            };
            let Some(title) = metadata::title(entity, self.language) else {
                continue;
            };
            if !selection.seen.insert(id.to_owned()) {
                continue;
            }
            if kind == Kind::Film
                && let Some(credit) = metadata::unique_id(entity, "P57")
            {
                selection
                    .credit_ids
                    .insert(id.to_owned(), credit.to_owned());
            }
            selection.candidates.push(ExternalSearchCandidate {
                reference: ExternalReference {
                    provider: ExternalProvider::Wikidata,
                    namespace: ExternalNamespace::Item,
                    external_id: id.to_owned(),
                },
                title: title.to_owned(),
                title_language_fallback: metadata::preferred_title(entity, self.language)
                    .is_none()
                    .then_some(true),
                authors: Vec::new(),
                first_publish_year: metadata::release(entity, kind).map(|date| date.year),
                suggested_edition: None,
            });
        }
    }

    async fn entities(&mut self, ids: &[String], properties: &str) -> EntityBatch {
        let mut pending = ids.chunks(ENTITY_BATCH).collect::<VecDeque<_>>();
        let mut result = EntityBatch {
            entities: BTreeMap::new(),
            skipped: None,
        };
        while let Some(ids) = pending.pop_front() {
            let response = self
                .get(&[
                    ("action", "wbgetentities"),
                    ("ids", &ids.join("|")),
                    ("props", properties),
                    ("languages", "fr|en|ja|mul"),
                    ("redirects", "yes"),
                ])
                .await;
            match response {
                Ok(data) => {
                    if let Some(entities) = decode_entities(data, ids) {
                        result.entities.extend(entities);
                    } else {
                        result.skipped =
                            Some(RequestError::Provider(invalid_response(200, self.started)));
                        break;
                    }
                }
                Err(RequestError::Oversized(_)) if ids.len() > 1 => {
                    let (left, right) = ids.split_at(ids.len() / 2);
                    pending.push_front(right);
                    pending.push_front(left);
                }
                Err(RequestError::Oversized(error)) => {
                    result.skipped.get_or_insert(RequestError::Oversized(error));
                }
                Err(RequestError::Provider(error)) => {
                    result.skipped = Some(RequestError::Provider(error));
                    break;
                }
            }
        }
        result
    }
}

fn prefer_failure(
    current: Option<ExternalError>,
    new: Option<ExternalError>,
) -> Option<ExternalError> {
    if matches!(new, Some(ExternalError::Network(error)) if error.retry_after_ms.is_some()) {
        new
    } else {
        current.or(new)
    }
}

fn decode_page(data: &Value, offset: usize) -> Option<SearchPage> {
    let hits = data["search"].as_array()?;
    if hits.len() > SEARCH_PAGE_SIZE {
        return None;
    }
    let ids = hits
        .iter()
        .map(|hit| item_id(hit["id"].as_str()?).map(str::to_owned))
        .collect::<Option<Vec<_>>>()?;
    let next = data["search-continue"]
        .as_u64()
        .and_then(|token| usize::try_from(token).ok())
        .filter(|&token| (offset + 1..=SEARCH_PAGE_SIZE).contains(&token));
    Some(SearchPage { ids, next })
}

fn decode_entities(data: Value, ids: &[String]) -> Option<EntityMap> {
    let mut redirects = BTreeMap::new();
    if let Some(redirects_value) = data.get("redirects") {
        for redirect in redirects_value.as_array()? {
            let from = item_id(redirect["from"].as_str()?)?;
            let to = item_id(redirect["to"].as_str()?)?;
            if redirects.insert(from.to_owned(), to.to_owned()).is_some() {
                return None;
            }
        }
    }
    let entities = data["entities"].as_object()?;
    let mut result = BTreeMap::new();
    for id in ids {
        let mut target = id;
        for _ in 0..5 {
            let Some(next) = redirects.get(target) else {
                break;
            };
            target = next;
        }
        if redirects.contains_key(target) {
            return None;
        }
        let entity = entities.get(target)?;
        if entity.get("missing").is_some() {
            continue;
        }
        if entity_id(entity) != Some(target) {
            return None;
        }
        result.insert(id.clone(), entity.clone());
    }
    Some(result)
}

fn item_id(id: &str) -> Option<&str> {
    let digits = id.strip_prefix('Q')?;
    ((1..=19).contains(&digits.len())
        && !digits.starts_with('0')
        && digits.bytes().all(|byte| byte.is_ascii_digit()))
    .then_some(id)
}

fn entity_id(value: &Value) -> Option<&str> {
    item_id(value["id"].as_str()?)
}

fn reference_id(reference: &ExternalReference) -> Option<&str> {
    (reference.provider == ExternalProvider::Wikidata
        && reference.namespace == ExternalNamespace::Item)
        .then(|| item_id(&reference.external_id))
        .flatten()
}

pub(crate) fn public_url(reference: &ExternalReference) -> Option<String> {
    reference_id(reference).map(|id| format!("{PUBLIC_URL}/{id}"))
}

pub(crate) fn rights_allowed(source: &ExternalSource) -> bool {
    public_url(&source.reference).as_deref() == Some(source.canonical_url.as_str())
        && source.attributions.iter().all(|attribution| {
            attribution.rights_policy == POLICY
                && attribution.credit == CREDIT
                && attribution.source_url == source.canonical_url
                && !matches!(
                    attribution.field,
                    ExternalFieldCode::Author
                        | ExternalFieldCode::Edition
                        | ExternalFieldCode::PageCount
                        | ExternalFieldCode::SeasonsCount
                        | ExternalFieldCode::ReleaseState
                )
        })
}

#[cfg(test)]
mod tests;
