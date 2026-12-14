use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::task::JoinHandle;

use super::*;

async fn serve_once(reply: Vec<u8>, keep_open: bool) -> (String, JoinHandle<String>) {
    let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .await
        .unwrap();
    let server = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        let (mut stream, _) = listener.accept().await.unwrap();
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") {
            request.push(stream.read_u8().await.unwrap());
        }
        stream.write_all(&reply).await.unwrap();
        if keep_open {
            let _ = stream.read_u8().await;
        }
        String::from_utf8(request).unwrap()
    });
    (format!("http://{server}/search.json"), task)
}

async fn received_request(server: JoinHandle<String>) -> String {
    tokio::time::timeout(Duration::from_secs(2), server)
        .await
        .expect("the server should receive the request")
        .unwrap()
}

fn local_transport(response_timeout: Duration) -> Transport {
    let client = client_builder()
        .https_only(false)
        .no_proxy()
        .timeout(response_timeout)
        .build()
        .unwrap();
    Transport {
        client: OnceCell::from(client),
    }
}

async fn fetch(
    transport: &Transport,
    budget: &ProviderBudget,
    url: &str,
) -> Result<TransportResponse, TransportFailure> {
    transport
        .get(
            budget,
            url,
            &[("title", "A & B")],
            "Vault/test",
            Instant::now(),
        )
        .await
}

#[tokio::test]
async fn uses_json_headers_and_encodes_request_parameters() {
    let reply = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
    let (url, server) = serve_once(reply.to_vec(), false).await;
    let response = fetch(
        &local_transport(RESPONSE_TIMEOUT),
        &ProviderBudget::new(Duration::ZERO),
        &url,
    )
    .await
    .unwrap();
    let request = received_request(server).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.body, b"{}");
    assert!(request.starts_with("GET /search.json?title=A+%26+B HTTP/1.1\r\n"));
    assert!(request.contains("accept: application/json\r\n"));
    assert!(request.contains("user-agent: Vault/test\r\n"));
}

#[tokio::test]
async fn action_cooldown_honors_retry_after_in_a_successful_http_response() {
    let reply =
        b"HTTP/1.1 200 OK\r\nRetry-After: 20\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
    let (url, server) = serve_once(reply.to_vec(), false).await;
    let transport = local_transport(RESPONSE_TIMEOUT);
    let budget = ProviderBudget::rolling(3, Duration::from_secs(60));
    let response = fetch(&transport, &budget, &url).await.unwrap();
    received_request(server).await;
    let action_failure = budget
        .action_cooldown(&response, NetworkProbeOutcome::RateLimited)
        .await;
    assert_eq!(action_failure.retry_after, Some(Duration::from_secs(20)));
    let cooldown = fetch(&transport, &budget, &url).await.unwrap_err();
    assert_eq!(cooldown.phase, NetworkProbePhase::RequestBudget);
    assert_eq!(cooldown.outcome, NetworkProbeOutcome::RateLimited);
    assert!(cooldown.retry_after.unwrap() <= Duration::from_secs(20));
}

#[tokio::test]
async fn rolling_budget_rejects_additional_requests_before_transport() {
    let reply = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
    let (url, server) = serve_once(reply.to_vec(), false).await;
    let transport = local_transport(RESPONSE_TIMEOUT);
    let budget = ProviderBudget::rolling(1, Duration::from_secs(60));
    fetch(&transport, &budget, &url).await.unwrap();
    received_request(server).await;
    let failure = fetch(&transport, &budget, &url).await.unwrap_err();
    assert_eq!(failure.phase, NetworkProbePhase::RequestBudget);
    assert_eq!(failure.outcome, NetworkProbeOutcome::RateLimited);
    assert!(failure.retry_after.unwrap() <= Duration::from_secs(60));
}

#[tokio::test]
async fn builds_a_client_with_embedded_roots_and_refuses_plain_http() {
    let error = build_client()
        .unwrap()
        .get("http://127.0.0.1:1/")
        .send()
        .await
        .unwrap_err();

    assert!(error.is_builder());
}

#[tokio::test]
async fn reports_a_redirect_as_a_status_without_following_it() {
    let reply = b"HTTP/1.1 302 Found\r\nLocation: /another-route\r\nContent-Length: 0\r\n\r\n";
    let (url, server) = serve_once(reply.to_vec(), false).await;
    let failure = fetch(
        &local_transport(RESPONSE_TIMEOUT),
        &ProviderBudget::new(Duration::ZERO),
        &url,
    )
    .await
    .unwrap_err();
    received_request(server).await;

    assert_eq!(failure.phase, NetworkProbePhase::HttpStatus);
    assert_eq!(failure.outcome, NetworkProbeOutcome::HttpRejected);
    assert_eq!(failure.status, Some(StatusCode::FOUND));
}

#[tokio::test]
async fn rejects_an_overlength_content_length_without_waiting_for_the_body() {
    let reply = format!(
        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n",
        MAX_BODY_BYTES + 1
    );
    let (url, server) = serve_once(reply.into_bytes(), true).await;
    let failure = fetch(
        &local_transport(RESPONSE_TIMEOUT),
        &ProviderBudget::new(Duration::ZERO),
        &url,
    )
    .await
    .unwrap_err();
    server.abort();

    assert_eq!(failure.phase, NetworkProbePhase::Body);
    assert_eq!(failure.outcome, NetworkProbeOutcome::ResponseTooLarge);
    assert_eq!(failure.status, Some(StatusCode::OK));
}

#[tokio::test]
async fn counts_streamed_bytes_and_accepts_the_exact_limit() {
    for extra in [false, true] {
        let chunk_length = MAX_BODY_BYTES / 2;
        let mut reply =
            b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n".to_vec();
        for _ in 0..2 {
            reply.extend_from_slice(format!("{chunk_length:x}\r\n").as_bytes());
            reply.resize(reply.len() + chunk_length, b'x');
            reply.extend_from_slice(b"\r\n");
        }
        if extra {
            reply.extend_from_slice(b"1\r\ny\r\n");
        }
        reply.extend_from_slice(b"0\r\n\r\n");
        let (url, server) = serve_once(reply, false).await;
        let result = fetch(
            &local_transport(RESPONSE_TIMEOUT),
            &ProviderBudget::new(Duration::ZERO),
            &url,
        )
        .await;
        received_request(server).await;

        if extra {
            let failure = result.unwrap_err();
            assert_eq!(failure.phase, NetworkProbePhase::Body);
            assert_eq!(failure.outcome, NetworkProbeOutcome::ResponseTooLarge);
        } else {
            assert_eq!(result.unwrap().body.len(), MAX_BODY_BYTES);
        }
    }
}

#[tokio::test]
async fn distinguishes_a_truncated_body_from_an_http_status_failure() {
    let reply = b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\nConnection: close\r\n\r\n{}";
    let (url, server) = serve_once(reply.to_vec(), false).await;
    let failure = fetch(
        &local_transport(RESPONSE_TIMEOUT),
        &ProviderBudget::new(Duration::ZERO),
        &url,
    )
    .await
    .unwrap_err();
    received_request(server).await;

    assert_eq!(failure.phase, NetworkProbePhase::Body);
    assert_eq!(failure.outcome, NetworkProbeOutcome::BodyReadFailed);
    assert_eq!(failure.status, Some(StatusCode::OK));
}

#[tokio::test]
async fn preserves_the_phase_for_delayed_headers_or_body() {
    for (reply, expected_phase, expected_status) in [
        (b"".to_vec(), NetworkProbePhase::Connection, None),
        (
            b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n".to_vec(),
            NetworkProbePhase::Body,
            Some(StatusCode::OK),
        ),
    ] {
        let (url, server) = serve_once(reply, true).await;
        let failure = fetch(
            &local_transport(Duration::from_millis(300)),
            &ProviderBudget::new(Duration::ZERO),
            &url,
        )
        .await
        .unwrap_err();
        server.abort();
        assert_eq!(failure.phase, expected_phase);
        assert_eq!(failure.outcome, NetworkProbeOutcome::TimedOut);
        assert_eq!(failure.status, expected_status);
    }
}

#[test]
fn retry_after_accepts_seconds_and_http_dates_and_rejects_malformed_values() {
    let now = httpdate::parse_http_date("Sun, 06 Nov 1994 08:49:37 GMT").unwrap();
    assert_eq!(parse_retry_after("42", now), Some(Duration::from_secs(42)));
    assert_eq!(
        parse_retry_after("Sun, 06 Nov 1994 08:50:00 GMT", now),
        Some(Duration::from_secs(23))
    );
    assert_eq!(
        parse_retry_after("Sun, 06 Nov 1994 08:49:00 GMT", now),
        Some(Duration::ZERO)
    );
    for invalid in ["", "+4", "-1", "soon", "99999999999999999999"] {
        assert_eq!(parse_retry_after(invalid, now), None);
    }
}

#[tokio::test]
async fn suspends_requests_after_429_or_503_and_supplies_a_fallback_delay() {
    for (reply, status, outcome, delay) in [
        (
            b"HTTP/1.1 429 Too Many Requests\r\nRetry-After: 42\r\nContent-Length: 0\r\n\r\n".as_slice(),
            StatusCode::TOO_MANY_REQUESTS,
            NetworkProbeOutcome::RateLimited,
            Duration::from_secs(42),
        ),
        (
            b"HTTP/1.1 503 Service Unavailable\r\nRetry-After: invalid\r\nContent-Length: 0\r\n\r\n".as_slice(),
            StatusCode::SERVICE_UNAVAILABLE,
            NetworkProbeOutcome::ServiceUnavailable,
            DEFAULT_RETRY_AFTER,
        ),
    ] {
        let transport = local_transport(RESPONSE_TIMEOUT);
        let budget = ProviderBudget::new(Duration::ZERO);
        let (url, server) = serve_once(reply.to_vec(), false).await;
        let failure = fetch(&transport, &budget, &url).await.unwrap_err();
        received_request(server).await;

        assert_eq!(failure.phase, NetworkProbePhase::HttpStatus);
        assert_eq!(failure.outcome, outcome);
        assert_eq!(failure.status, Some(status));
        assert_eq!(failure.retry_after, Some(delay));

        let cooldown = fetch(&transport, &budget, "unreachable").await.unwrap_err();
        assert_eq!(cooldown.phase, NetworkProbePhase::RequestBudget);
        assert_eq!(cooldown.outcome, outcome);
        assert_eq!(cooldown.status, None);
        assert!(cooldown.retry_after.is_some_and(|remaining| remaining <= delay));
    }
}

#[tokio::test]
async fn bounds_in_flight_requests_and_includes_quota_waiting_in_the_deadline() {
    let transport = local_transport(RESPONSE_TIMEOUT);
    let budget = ProviderBudget::new(Duration::from_secs(1));
    let mut active_request = budget.state.lock().await;
    let busy = fetch(&transport, &budget, "unreachable").await.unwrap_err();
    assert_eq!(busy.phase, NetworkProbePhase::RequestBudget);
    assert_eq!(busy.outcome, NetworkProbeOutcome::Busy);

    active_request.next_request = Some(Instant::now() + OPERATION_TIMEOUT);
    drop(active_request);
    let near_deadline = Instant::now() - OPERATION_TIMEOUT + Duration::from_millis(30);
    let failure = transport
        .get(&budget, "unreachable", &[], "Vault/test", near_deadline)
        .await
        .unwrap_err();
    assert_eq!(failure.phase, NetworkProbePhase::RequestBudget);
    assert_eq!(failure.outcome, NetworkProbeOutcome::TimedOut);
}
