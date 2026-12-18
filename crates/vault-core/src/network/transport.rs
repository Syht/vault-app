use std::collections::VecDeque;
use std::time::{Duration, SystemTime};

use reqwest::header::{ACCEPT, RETRY_AFTER, USER_AGENT};
use reqwest::{Certificate, Client, ClientBuilder, Response, StatusCode};
use tokio::sync::{Mutex, OnceCell};
use tokio::time::{Instant, sleep_until, timeout_at};

use super::{NetworkProbeOutcome, NetworkProbePhase};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
const RESPONSE_TIMEOUT: Duration = Duration::from_secs(8);
const OPERATION_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_BODY_BYTES: usize = 256 * 1024;
const DEFAULT_RETRY_AFTER: Duration = Duration::from_secs(5);

#[derive(Default)]
pub(crate) struct Transport {
    client: OnceCell<Client>,
}

pub(crate) struct ProviderBudget {
    interval: Duration,
    rolling_limit: Option<(usize, Duration)>,
    state: Mutex<BudgetState>,
}

#[derive(Default)]
struct BudgetState {
    next_request: Option<Instant>,
    cooldown: Option<Cooldown>,
    requests: VecDeque<Instant>,
}

struct Cooldown {
    started: Instant,
    delay: Duration,
    outcome: NetworkProbeOutcome,
}

impl ProviderBudget {
    pub(crate) fn new(interval: Duration) -> Self {
        Self {
            interval,
            rolling_limit: None,
            state: Mutex::default(),
        }
    }

    pub(crate) fn rolling(maximum: usize, window: Duration) -> Self {
        Self {
            rolling_limit: Some((maximum, window)),
            ..Self::new(Duration::ZERO)
        }
    }

    pub(crate) async fn action_cooldown(
        &self,
        response: &TransportResponse,
        outcome: NetworkProbeOutcome,
    ) -> TransportFailure {
        let delay = response.retry_after.unwrap_or(DEFAULT_RETRY_AFTER);
        self.state.lock().await.cooldown = Some(Cooldown {
            started: Instant::now(),
            delay,
            outcome,
        });
        TransportFailure {
            phase: NetworkProbePhase::Body,
            outcome,
            status: Some(response.status),
            retry_after: Some(delay),
        }
    }
}

impl BudgetState {
    fn remaining_cooldown(&self, now: Instant) -> Option<(Duration, NetworkProbeOutcome)> {
        let cooldown = self.cooldown.as_ref()?;
        cooldown
            .delay
            .checked_sub(now.saturating_duration_since(cooldown.started))
            .filter(|remaining| !remaining.is_zero())
            .map(|remaining| (remaining, cooldown.outcome))
    }
}

#[derive(Debug)]
pub(crate) struct TransportFailure {
    pub(crate) phase: NetworkProbePhase,
    pub(crate) outcome: NetworkProbeOutcome,
    pub(crate) status: Option<StatusCode>,
    pub(crate) retry_after: Option<Duration>,
}

impl TransportFailure {
    fn new(phase: NetworkProbePhase, outcome: NetworkProbeOutcome) -> Self {
        Self {
            phase,
            outcome,
            status: None,
            retry_after: None,
        }
    }
}

#[derive(Debug)]
pub(crate) struct TransportResponse {
    pub(crate) status: StatusCode,
    pub(crate) body: Vec<u8>,
    pub(crate) retry_after: Option<Duration>,
}

impl Transport {
    pub(crate) async fn get(
        &self,
        budget: &ProviderBudget,
        endpoint: &str,
        query: &[(&str, &str)],
        user_agent: &str,
        started: Instant,
    ) -> Result<TransportResponse, TransportFailure> {
        self.send(budget, started, |client| {
            client
                .get(endpoint)
                .query(query)
                .header(ACCEPT, "application/json")
                .header(USER_AGENT, user_agent)
        })
        .await
    }

    pub(crate) async fn send(
        &self,
        budget: &ProviderBudget,
        started: Instant,
        build: impl FnOnce(&Client) -> reqwest::RequestBuilder,
    ) -> Result<TransportResponse, TransportFailure> {
        let deadline = started + OPERATION_TIMEOUT;
        let mut state = budget.state.try_lock().map_err(|_| {
            TransportFailure::new(NetworkProbePhase::RequestBudget, NetworkProbeOutcome::Busy)
        })?;

        if let Some((retry_after, outcome)) = state.remaining_cooldown(Instant::now()) {
            return Err(TransportFailure {
                retry_after: Some(retry_after),
                ..TransportFailure::new(NetworkProbePhase::RequestBudget, outcome)
            });
        }

        let client = self
            .client
            .get_or_try_init(|| async { build_client() })
            .await
            .map_err(|_| {
                TransportFailure::new(
                    NetworkProbePhase::ClientInitialization,
                    NetworkProbeOutcome::ClientUnavailable,
                )
            })?;

        if let Some(next_request) = state.next_request {
            timeout_at(deadline, sleep_until(next_request))
                .await
                .map_err(|_| {
                    TransportFailure::new(
                        NetworkProbePhase::RequestBudget,
                        NetworkProbeOutcome::TimedOut,
                    )
                })?;
        }
        if Instant::now() >= deadline {
            return Err(TransportFailure::new(
                NetworkProbePhase::RequestBudget,
                NetworkProbeOutcome::TimedOut,
            ));
        }
        if let Some((maximum, window)) = budget.rolling_limit {
            let now = Instant::now();
            state
                .requests
                .retain(|instant| now.duration_since(*instant) < window);
            if state.requests.len() >= maximum {
                return Err(TransportFailure {
                    retry_after: state
                        .requests
                        .front()
                        .map(|instant| window.saturating_sub(now.duration_since(*instant))),
                    ..TransportFailure::new(
                        NetworkProbePhase::RequestBudget,
                        NetworkProbeOutcome::RateLimited,
                    )
                });
            }
            state.requests.push_back(now);
        }
        state.next_request = Some(Instant::now() + budget.interval);

        let request = build(client);
        let response = timeout_at(deadline, request.send())
            .await
            .map_err(|_| {
                TransportFailure::new(NetworkProbePhase::Connection, NetworkProbeOutcome::TimedOut)
            })?
            .map_err(|error| {
                let outcome = request_error(&error, NetworkProbeOutcome::ConnectionFailed);
                TransportFailure::new(NetworkProbePhase::Connection, outcome)
            })?;

        let status = response.status();
        if !status.is_success() {
            let failure = response_failure(&response);
            if let Some(delay) = failure.retry_after {
                state.cooldown = Some(Cooldown {
                    started: Instant::now(),
                    delay,
                    outcome: failure.outcome,
                });
            }
            return Err(failure);
        }

        let failure = |outcome| TransportFailure {
            status: Some(status),
            ..TransportFailure::new(NetworkProbePhase::Body, outcome)
        };
        let retry_after = retry_after(&response);
        let body = timeout_at(deadline, read_body(response))
            .await
            .map_err(|_| failure(NetworkProbeOutcome::TimedOut))?
            .map_err(failure)?;

        Ok(TransportResponse {
            status,
            body,
            retry_after,
        })
    }
}

fn client_builder() -> ClientBuilder {
    Client::builder()
        .https_only(true)
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(RESPONSE_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
}

fn build_client() -> Result<Client, reqwest::Error> {
    let roots = webpki_root_certs::TLS_SERVER_ROOT_CERTS
        .iter()
        .map(|certificate| Certificate::from_der(certificate.as_ref()))
        .collect::<Result<Vec<_>, _>>()?;
    client_builder()
        .tls_backend_rustls()
        .tls_certs_only(roots)
        .build()
}

fn request_error(error: &reqwest::Error, otherwise: NetworkProbeOutcome) -> NetworkProbeOutcome {
    if error.is_timeout() {
        NetworkProbeOutcome::TimedOut
    } else {
        otherwise
    }
}

fn response_failure(response: &Response) -> TransportFailure {
    let status = response.status();
    let outcome = match status {
        StatusCode::TOO_MANY_REQUESTS => NetworkProbeOutcome::RateLimited,
        StatusCode::REQUEST_TIMEOUT => NetworkProbeOutcome::TimedOut,
        status if status.is_server_error() => NetworkProbeOutcome::ServiceUnavailable,
        _ => NetworkProbeOutcome::HttpRejected,
    };
    let retry_after = match status {
        StatusCode::TOO_MANY_REQUESTS | StatusCode::SERVICE_UNAVAILABLE => {
            Some(retry_after(response).unwrap_or(DEFAULT_RETRY_AFTER))
        }
        _ => None,
    };

    TransportFailure {
        phase: NetworkProbePhase::HttpStatus,
        outcome,
        status: Some(status),
        retry_after,
    }
}

fn retry_after(response: &Response) -> Option<Duration> {
    response
        .headers()
        .get(RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| parse_retry_after(value, SystemTime::now()))
}

fn parse_retry_after(value: &str, now: SystemTime) -> Option<Duration> {
    let value = value.trim();
    if value.bytes().all(|byte| byte.is_ascii_digit()) {
        return value.parse().ok().map(Duration::from_secs);
    }

    let date = httpdate::parse_http_date(value).ok()?;
    Some(date.duration_since(now).unwrap_or_default())
}

async fn read_body(mut response: Response) -> Result<Vec<u8>, NetworkProbeOutcome> {
    if response
        .content_length()
        .is_some_and(|length| length > MAX_BODY_BYTES as u64)
    {
        return Err(NetworkProbeOutcome::ResponseTooLarge);
    }

    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| request_error(&error, NetworkProbeOutcome::BodyReadFailed))?
    {
        if chunk.len() > MAX_BODY_BYTES - body.len() {
            return Err(NetworkProbeOutcome::ResponseTooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

#[cfg(test)]
mod tests;
