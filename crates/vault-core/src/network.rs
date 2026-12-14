use std::borrow::Cow;
use std::time::Duration;

use serde::Deserialize;
use tokio::time::Instant;

use transport::{ProviderBudget, Transport, TransportFailure};

pub(crate) mod transport;

pub(crate) const OPEN_LIBRARY_SEARCH_URL: &str = "https://openlibrary.org/search.json";
pub(crate) const OPEN_LIBRARY_SEARCH_FIELDS: &str = "key,title,author_name,first_publish_year,editions,editions.key,editions.title,editions.language";
pub(crate) const PROJECT_CONTACT: &str = "vault-app@outlook.fr";
const OPEN_LIBRARY_PROBE_QUERY: &[(&str, &str)] = &[
    ("title", "The Hobbit"),
    ("fields", OPEN_LIBRARY_SEARCH_FIELDS),
    ("lang", "fr"),
    ("limit", "1"),
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NetworkProbePhase {
    ClientInitialization,
    RequestBudget,
    Connection,
    HttpStatus,
    Body,
    Decode,
    Complete,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NetworkProbeOutcome {
    Success,
    NoResults,
    ClientUnavailable,
    Busy,
    RateLimited,
    ConnectionFailed,
    TimedOut,
    HttpRejected,
    ServiceUnavailable,
    BodyReadFailed,
    ResponseTooLarge,
    InvalidResponse,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct NetworkProbeReport {
    pub phase: NetworkProbePhase,
    pub outcome: NetworkProbeOutcome,
    pub http_status: Option<u16>,
    pub retry_after_ms: Option<u64>,
    pub elapsed_ms: u64,
}

/// A fixed Open Library search for native network diagnostics.
pub struct OpenLibraryProbe {
    transport: Transport,
    budget: ProviderBudget,
    user_agent: String,
}

impl Default for OpenLibraryProbe {
    fn default() -> Self {
        Self::with_contact(option_env!("VAULT_OPEN_LIBRARY_CONTACT"))
    }
}

impl OpenLibraryProbe {
    fn with_contact(contact: Option<&str>) -> Self {
        let (user_agent, request_interval) = identified_open_library_client(contact)
            .unwrap_or_else(|| (application_user_agent().to_owned(), Duration::from_secs(1)));

        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(request_interval),
            user_agent,
        }
    }

    pub async fn run(&self) -> NetworkProbeReport {
        let started = Instant::now();
        let result = self
            .transport
            .get(
                &self.budget,
                OPEN_LIBRARY_SEARCH_URL,
                OPEN_LIBRARY_PROBE_QUERY,
                &self.user_agent,
                started,
            )
            .await;

        let (phase, outcome, http_status, retry_after_ms) = match result {
            Ok(response) => {
                let (phase, outcome) = decode_search_response(&response.body);
                (phase, outcome, Some(response.status.as_u16()), None)
            }
            Err(TransportFailure {
                phase,
                outcome,
                status,
                retry_after,
            }) => (
                phase,
                outcome,
                status.map(|value| value.as_u16()),
                retry_after.map(|duration| as_u64(duration.as_nanos().div_ceil(1_000_000))),
            ),
        };

        NetworkProbeReport {
            phase,
            outcome,
            http_status,
            retry_after_ms,
            elapsed_ms: as_u64(started.elapsed().as_millis()),
        }
    }
}

pub(crate) const fn application_user_agent() -> &'static str {
    concat!("Vault/", env!("CARGO_PKG_VERSION"))
}

pub(crate) fn identified_open_library_client(contact: Option<&str>) -> Option<(String, Duration)> {
    let contact = contact.filter(|contact| is_public_email(contact))?;
    Some((
        format!("{} ({contact})", application_user_agent()),
        Duration::from_nanos(1_000_000_000_u64.div_ceil(3)),
    ))
}

fn is_public_email(contact: &str) -> bool {
    let Some((local, domain)) = contact.split_once('@') else {
        return false;
    };

    contact.len() <= 254
        && !local.is_empty()
        && local.len() <= 64
        && local.split('.').all(|segment| {
            !segment.is_empty()
                && segment.bytes().all(|byte| {
                    byte.is_ascii_alphanumeric() || b"!#$%&'*+-/=?^_`{|}~".contains(&byte)
                })
        })
        && domain.contains('.')
        && domain.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        })
}

pub(crate) fn as_u64(value: u128) -> u64 {
    u64::try_from(value).unwrap_or(u64::MAX)
}

#[derive(Deserialize)]
struct SearchResponse<'a> {
    #[serde(borrow)]
    docs: Vec<SearchResult<'a>>,
}

#[derive(Deserialize)]
struct SearchResult<'a> {
    #[serde(borrow)]
    key: Cow<'a, str>,
    #[serde(borrow)]
    title: Cow<'a, str>,
}

fn decode_search_response(body: &[u8]) -> (NetworkProbePhase, NetworkProbeOutcome) {
    match serde_json::from_slice::<SearchResponse<'_>>(body)
        .as_ref()
        .map(|response| response.docs.as_slice())
    {
        Ok([]) => (NetworkProbePhase::Complete, NetworkProbeOutcome::NoResults),
        Ok([work]) if is_work_key(&work.key) && !work.title.trim().is_empty() => {
            (NetworkProbePhase::Complete, NetworkProbeOutcome::Success)
        }
        _ => (
            NetworkProbePhase::Decode,
            NetworkProbeOutcome::InvalidResponse,
        ),
    }
}

fn is_work_key(key: &str) -> bool {
    open_library_id(key, "/works/", 'W').is_some()
}

pub(crate) fn open_library_id<'a>(key: &'a str, prefix: &str, suffix: char) -> Option<&'a str> {
    let key = key.trim();
    let key = key.strip_prefix(prefix).unwrap_or(key);
    key.strip_prefix("OL")
        .and_then(|key| key.strip_suffix(suffix))
        .filter(|number| {
            (1..=20).contains(&number.len()) && number.bytes().all(|byte| byte.is_ascii_digit())
        })
        .map(|_| key)
}

#[cfg(test)]
mod tests;
