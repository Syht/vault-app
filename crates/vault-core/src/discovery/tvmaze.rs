use std::collections::{BTreeSet, HashSet};
use std::time::Duration;

use serde_json::Value;
use time::{OffsetDateTime, UtcOffset, format_description::well_known::Rfc3339};
use tokio::time::Instant;

use crate::catalog::{GENRES, MediaType, ReleaseState, is_date};
use crate::network::transport::ProviderBudget;
use crate::network::{NetworkProbeOutcome, PROJECT_CONTACT, application_user_agent};

use super::search_cache::SearchCache;
use super::{
    ExternalAttribution, ExternalError, ExternalFieldCode, ExternalNamespace,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalProvider, ExternalReference,
    ExternalSearchCandidate, ExternalSource, ProviderResponse, Transport, TransportFailure,
    TransportResponse, VerifiedPreview, busy, constrained_text, network_failure, text,
};

const API_URL: &str = "https://api.tvmaze.com";
const PUBLIC_SHOWS_URL: &str = "https://www.tvmaze.com/shows";
const POLICY: &str = "CC-BY-SA-4.0";
const CREDIT: &str = "TVmaze";
const SEARCH_LIMIT: usize = 12;
const REQUEST_GAP: Duration = Duration::from_millis(500);

pub(super) struct Tvmaze {
    transport: Transport,
    budget: ProviderBudget,
    operation: tokio::sync::Mutex<()>,
    cache: SearchCache,
    user_agent: String,
}

impl Default for Tvmaze {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(REQUEST_GAP),
            operation: tokio::sync::Mutex::new(()),
            cache: SearchCache::default(),
            user_agent: format!("{} ({PROJECT_CONTACT})", application_user_agent()),
        }
    }
}

impl Tvmaze {
    pub(super) async fn search(
        &self,
        query: &str,
    ) -> Result<Vec<ExternalSearchCandidate>, ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let started = Instant::now();
        if let Some(candidates) = self.cache.get(MediaType::Series, query, started) {
            return Ok(candidates);
        }
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        if let Some(candidates) = self.cache.get(MediaType::Series, query, Instant::now()) {
            return Ok(candidates);
        }
        let response = self
            .transport
            .get(
                &self.budget,
                &format!("{API_URL}/search/shows"),
                &[("q", query)],
                &self.user_agent,
                started,
            )
            .await
            .map_err(|failure| network_failure(failure, started, false))?;
        let candidates = search_candidates(ProviderResponse::decode(response, started)?)?;
        self.cache
            .insert(MediaType::Series, query, candidates.clone(), Instant::now());
        Ok(candidates)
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
        let started = Instant::now();
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        let url = format!("{API_URL}/shows/{id}");
        let (response, has_episodes) = fetch_show(|embed| {
            let query: &[(&str, &str)] = if embed { &[("embed", "episodes")] } else { &[] };
            self.transport
                .get(&self.budget, &url, query, &self.user_agent, started)
        })
        .await
        .map_err(|failure| network_failure(failure, started, true))?;
        show_preview(
            ProviderResponse::decode(response, started)?,
            id,
            has_episodes,
            OffsetDateTime::now_utc(),
        )
    }
}

async fn fetch_show<F>(
    get: impl Fn(bool) -> F,
) -> Result<(TransportResponse, bool), TransportFailure>
where
    F: Future<Output = Result<TransportResponse, TransportFailure>>,
{
    match get(true).await {
        Ok(response) => Ok((response, true)),
        Err(failure) if failure.outcome == NetworkProbeOutcome::ResponseTooLarge => {
            get(false).await.map(|response| (response, false))
        }
        Err(failure) => Err(failure),
    }
}

fn reference_id(reference: &ExternalReference) -> Option<i64> {
    let id = reference.external_id.as_str();
    if reference.namespace != ExternalNamespace::Show
        || id.starts_with('0')
        || id.len() > 19
        || !id.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    id.parse().ok()
}

fn reference(id: i64) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::Tvmaze,
        namespace: ExternalNamespace::Show,
        external_id: id.to_string(),
    }
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    reference_id(reference).map(|id| format!("{PUBLIC_SHOWS_URL}/{id}"))
}

pub(super) fn valid_slug_url(url: &str, fixed_url: &str) -> bool {
    url.strip_prefix(fixed_url)
        .and_then(|path| path.strip_prefix('/'))
        .is_some_and(|slug| {
            (1..=255).contains(&slug.len())
                && slug
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
        })
}

fn search_candidates(
    response: ProviderResponse,
) -> Result<Vec<ExternalSearchCandidate>, ExternalError> {
    let results = response.data.as_array().ok_or_else(|| response.invalid())?;
    let mut seen = HashSet::with_capacity(SEARCH_LIMIT);
    let mut valid = false;
    let candidates = results
        .iter()
        .map(|hit| &hit["show"])
        .filter_map(|show| {
            let id = show_id(show)?;
            let title = text(&show["name"], 255)?;
            valid = true;
            (!is_anime(show) && seen.insert(id)).then(|| ExternalSearchCandidate {
                reference: reference(id),
                title: title.to_owned(),
                authors: Vec::new(),
                first_publish_year: premiere_year(calendar_date(&show["premiered"])),
                suggested_edition: None,
                network: network(show).map(str::to_owned),
            })
        })
        .take(SEARCH_LIMIT)
        .collect();
    if !valid && !results.is_empty() {
        return Err(response.invalid());
    }
    Ok(candidates)
}

fn show_preview(
    response: ProviderResponse,
    expected: i64,
    has_episodes: bool,
    now: OffsetDateTime,
) -> Result<VerifiedPreview, ExternalError> {
    let show = &response.data;
    if show_id(show) != Some(expected) {
        return Err(response.invalid());
    }
    if is_anime(show) {
        return Err(ExternalError::NotFound);
    }
    let title = text(&show["name"], 255).ok_or_else(|| response.invalid())?;
    let reference = reference(expected);
    let fixed_url = format!("{PUBLIC_SHOWS_URL}/{expected}");
    let canonical_url = show["url"]
        .as_str()
        .filter(|url| valid_slug_url(url, &fixed_url))
        .map_or(fixed_url, str::to_owned);
    let now = now.to_offset(UtcOffset::UTC);
    let today = now.date().to_string();
    let premiered = calendar_date(&show["premiered"]);
    let release_state = match show["status"].as_str() {
        Some("Running") => Some(ReleaseState::Ongoing),
        Some("Ended") => Some(ReleaseState::Complete),
        Some("In Development") if premiered.is_some_and(|date| date > today.as_str()) => {
            Some(ReleaseState::Upcoming)
        }
        _ => None,
    };
    let aired = has_episodes
        .then(|| aired_episodes(&show["_embedded"]["episodes"], now, &today))
        .flatten();
    let end_date = calendar_date(&show["ended"]).filter(|&ended| {
        release_state == Some(ReleaseState::Complete)
            && premiered.is_none_or(|date| date <= ended)
            && aired.as_ref().and_then(|episodes| episodes.latest_date) == Some(ended)
    });
    let offered = ExternalOfferedFields {
        title: title.to_owned(),
        release_date: premiered.map(str::to_owned),
        end_date: end_date.map(str::to_owned),
        release_state,
        genres: genres(show),
        details: ExternalOfferedDetails::Series {
            network: network(show).map(str::to_owned),
            seasons_count: aired.as_ref().map(|episodes| episodes.seasons_count),
            episodes_count: aired.map(|episodes| episodes.episodes_count),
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
        media_type: MediaType::Series,
        reference: reference.clone(),
        edition_id: None,
        offered,
        first_publish_year: premiere_year(premiered),
        sources: vec![ExternalSource {
            reference,
            canonical_url,
            verified_at: None,
            attributions,
        }],
    })
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    source.public_url().is_some()
        && source.attributions.iter().all(|attribution| {
            attribution.rights_policy == POLICY
                && attribution.credit == CREDIT
                && attribution.source_url == source.canonical_url
                && !matches!(
                    attribution.field,
                    ExternalFieldCode::Author
                        | ExternalFieldCode::Edition
                        | ExternalFieldCode::PageCount
                )
        })
}

fn show_id(show: &Value) -> Option<i64> {
    show["id"].as_i64().filter(|&id| id > 0)
}

fn calendar_date(value: &Value) -> Option<&str> {
    value.as_str().filter(|date| is_date(date))
}

fn premiere_year(date: Option<&str>) -> Option<u16> {
    date?.get(..4)?.parse().ok()
}

fn network(show: &Value) -> Option<&str> {
    text(&show["network"]["name"], 255).or_else(|| text(&show["webChannel"]["name"], 255))
}

fn is_anime(show: &Value) -> bool {
    provider_genres(show).any(|genre| genre.eq_ignore_ascii_case("Anime"))
}

fn provider_genres(show: &Value) -> impl Iterator<Item = &str> {
    show["genres"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
}

fn genres(show: &Value) -> Vec<String> {
    provider_genres(show)
        .map(|genre| match genre {
            "Science-Fiction" => "SCI-FI".to_owned(),
            "History" => "HISTORICAL".to_owned(),
            genre => genre.to_ascii_uppercase(),
        })
        .filter(|genre| GENRES.contains(&genre.as_str()))
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

struct AiredEpisodes<'a> {
    seasons_count: i32,
    episodes_count: i32,
    latest_date: Option<&'a str>,
}

fn aired_episodes<'a>(
    entries: &'a Value,
    now: OffsetDateTime,
    today: &str,
) -> Option<AiredEpisodes<'a>> {
    let mut aired = BTreeSet::new();
    let mut latest_date = None;
    let mut all_dates_known = true;
    for episode in entries.as_array()? {
        match episode["type"].as_str() {
            Some("significant_special" | "insignificant_special") => continue,
            Some("regular") => (),
            _ => return None,
        }
        let date = calendar_date(&episode["airdate"]);
        let timestamp = episode["airstamp"]
            .as_str()
            .and_then(|stamp| OffsetDateTime::parse(stamp, &Rfc3339).ok());
        let is_future = match (timestamp, date) {
            (Some(stamp), _) => stamp > now,
            (None, Some(date)) if date != today => date > today,
            _ => return None,
        };
        if is_future {
            continue;
        }
        let positive_number = |value: &Value| {
            i32::try_from(value.as_i64()?)
                .ok()
                .filter(|&number| number > 0)
        };
        if !aired.insert((
            positive_number(&episode["season"])?,
            positive_number(&episode["number"])?,
        )) {
            return None;
        }
        all_dates_known &= date.is_some();
        latest_date = latest_date.max(date);
    }
    let episodes_count = i32::try_from(aired.len()).ok().filter(|&count| count > 0)?;
    let mut seasons_count = 0;
    let mut last_number = 0;
    for (season, number) in aired {
        if season != seasons_count {
            if season != seasons_count + 1 {
                return None;
            }
            seasons_count += 1;
            last_number = 0;
        }
        if number != last_number + 1 {
            return None;
        }
        last_number = number;
    }
    Some(AiredEpisodes {
        seasons_count,
        episodes_count,
        latest_date: latest_date.filter(|_| all_dates_known),
    })
}

#[cfg(test)]
pub(crate) fn test_series_preview(show: Value) -> VerifiedPreview {
    let id = show_id(&show).unwrap();
    show_preview(
        ProviderResponse {
            data: show,
            status: 200,
            started: Instant::now(),
        },
        id,
        true,
        OffsetDateTime::from_unix_timestamp(1_800_000_000).unwrap(),
    )
    .unwrap()
}

#[cfg(test)]
mod tests;
