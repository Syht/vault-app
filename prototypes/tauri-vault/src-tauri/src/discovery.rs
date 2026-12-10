use crate::{
    contract::{CommandError, DiscoveryHit},
    library::text,
};
use reqwest::{redirect::Policy, Client, StatusCode};
use serde::Deserialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};

const BODY_LIMIT: usize = 128 * 1024;
const REQUEST_GAP: Duration = Duration::from_secs(8);

pub struct Discovery {
    client: Client,
    last_request: Mutex<Option<Instant>>,
}

#[derive(Deserialize)]
struct SearchResponse {
    search: Vec<SearchResult>,
}

#[derive(Deserialize)]
struct SearchResult {
    id: String,
    label: String,
}

impl Discovery {
    pub fn new() -> Result<Self, reqwest::Error> {
        let client = Client::builder()
            .user_agent("VaultFeasibility/0.1 (https://github.com/Syht/vault-app)")
            .https_only(true)
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(6))
            .build()?;
        Ok(Self {
            client,
            last_request: Mutex::new(None),
        })
    }

    pub async fn search(&self, query: String) -> Result<Vec<DiscoveryHit>, CommandError> {
        let query = text(&query, 100)?;
        {
            let mut last_request = self.last_request.lock().map_err(|_| unavailable())?;
            if last_request.is_some_and(|last| last.elapsed() < REQUEST_GAP) {
                return Err(CommandError::new(
                    "rateLimited",
                    "Wait eight seconds between Wikidata searches.",
                ));
            }
            *last_request = Some(Instant::now());
        }
        let mut response = self
            .client
            .get("https://www.wikidata.org/w/api.php")
            .query(&[
                ("action", "wbsearchentities"),
                ("format", "json"),
                ("language", "en"),
                ("type", "item"),
                ("limit", "5"),
                ("search", query),
            ])
            .send()
            .await
            .map_err(|_| unavailable())?;
        if response.status() == StatusCode::TOO_MANY_REQUESTS {
            return Err(CommandError::new(
                "rateLimited",
                "Wikidata is rate limiting searches. Try again later.",
            ));
        }
        if !response.status().is_success() {
            return Err(unavailable());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| unavailable())? {
            if bytes.len() + chunk.len() > BODY_LIMIT {
                return Err(invalid_response());
            }
            bytes.extend_from_slice(&chunk);
        }
        let result: SearchResponse =
            serde_json::from_slice(&bytes).map_err(|_| invalid_response())?;
        Ok(result
            .search
            .into_iter()
            .take(5)
            .filter_map(|item| {
                let digits = item.id.strip_prefix('Q')?;
                if digits.is_empty()
                    || digits.len() > 19
                    || !digits.bytes().all(|byte| byte.is_ascii_digit())
                {
                    return None;
                }
                let title = text(&item.label, 160).ok()?.to_owned();
                Some(DiscoveryHit {
                    title,
                    source_url: format!("https://www.wikidata.org/wiki/{}", item.id),
                })
            })
            .collect())
    }
}

fn unavailable() -> CommandError {
    CommandError::new(
        "networkUnavailable",
        "Wikidata could not be reached. Local features are still available.",
    )
}

fn invalid_response() -> CommandError {
    CommandError::new(
        "providerResponse",
        "Wikidata returned an unsupported response.",
    )
}
