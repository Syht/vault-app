use std::cell::RefCell;

use reqwest::StatusCode;
use serde_json::json;

use super::*;
use crate::discovery::{ExternalNetworkCategory, ExternalNetworkError, ExternalResolution};
use crate::network::NetworkProbePhase;

#[tokio::test]
async fn cached_search_remains_available_during_provider_cooldown() {
    let provider = Tvmaze::default();
    provider
        .cache
        .insert(MediaType::Series, "A series", Vec::new(), Instant::now());
    provider
        .budget
        .action_cooldown(
            &TransportResponse {
                status: StatusCode::TOO_MANY_REQUESTS,
                body: Vec::new(),
                retry_after: Some(Duration::from_secs(60)),
            },
            NetworkProbeOutcome::RateLimited,
        )
        .await;
    assert_eq!(provider.search("  A series  ").await, Ok(Vec::new()));
    assert!(matches!(
        provider.search("Another series").await,
        Err(ExternalError::Network(error)) if error.category == ExternalNetworkCategory::RateLimited
    ));
}

fn response(data: Value) -> ProviderResponse {
    ProviderResponse {
        data,
        status: 200,
        started: Instant::now(),
    }
}

fn instant(stamp: &str) -> OffsetDateTime {
    OffsetDateTime::parse(stamp, &Rfc3339).unwrap()
}

fn now() -> OffsetDateTime {
    instant("2026-12-14T12:00:00Z")
}

fn show() -> Value {
    json!({
        "id": 42, "name": "Dark", "status": "Ended", "premiered": "2017-12-01",
        "ended": "2020-06-27", "url": "https://www.tvmaze.com/shows/42/dark",
        "genres": ["Drama", "Science-Fiction", "History", "Unknown", "Drama"],
        "network": null, "webChannel": {"name": "Netflix"},
        "summary": "<p>Example</p>", "rating": {"average": 9}, "averageRuntime": 52,
        "image": {"original": "https://example.test/cover.jpg"},
        "_embedded": {"episodes": [
            {"season": 2, "number": 1, "type": "regular", "airdate": "2020-06-27"},
            {"season": 1, "number": 1, "type": "regular", "airdate": "2017-12-01",
             "airstamp": "2017-12-01T12:00:00+00:00"},
            {"season": 9, "number": null, "type": "significant_special", "airdate": "2021-01-01"},
            {"season": 10, "number": 1, "type": "insignificant_special", "airdate": "2021-02-01"},
            {"season": 11, "number": 1, "type": "regular", "airdate": "2100-01-01"}
        ]}
    })
}

#[test]
fn search_filters_deduplicates_and_preserves_provider_order_at_the_limit() {
    let mut results = vec![
        json!({"show": {"id": 9, "name": "Example", "premiered": "2000-02-29", "network": {"name": "Channel"}, "webChannel": {"name": "Streaming"}}}),
        json!({"show": {"id": 9, "name": "Duplicate"}}),
        json!({"show": {"id": 1, "name": "Filter", "genres": ["aNiMe"]}}),
        json!({"show": {"id": 0, "name": "Filter"}}),
        json!({"show": {"id": "14", "name": "Filter"}}),
        json!({"show": {"id": 3, "name": "  "}}),
        json!({"show": {"id": 2, "name": "Animation", "genres": ["Animation"], "premiered": "1900-02-29", "network": {"name": ""}, "webChannel": {"name": "Streaming"}}}),
    ];
    results.extend((100..120).map(|id| json!({"show": {"id": id, "name": format!("Show {id}")}})));
    let candidates = search_candidates(response(json!(results))).unwrap();
    assert_eq!(candidates.len(), SEARCH_LIMIT);
    assert_eq!(candidates[0].reference, reference(9));
    assert_eq!(candidates[0].first_publish_year, Some(2000));
    assert_eq!(candidates[0].network.as_deref(), Some("Channel"));
    assert_eq!(candidates[0].suggested_edition, None);
    assert_eq!(candidates[1].reference, reference(2));
    assert_eq!(candidates[1].first_publish_year, None);
    assert_eq!(candidates[1].network.as_deref(), Some("Streaming"));
    assert_eq!(candidates.last().unwrap().reference, reference(109));
    assert!(matches!(
        search_candidates(response(json!({}))),
        Err(ExternalError::Network(ExternalNetworkError {
            category: ExternalNetworkCategory::InvalidResponse,
            ..
        }))
    ));
    assert!(search_candidates(response(json!([{}]))).is_err());
    assert!(search_candidates(response(json!([]))).unwrap().is_empty());
    assert!(
        search_candidates(response(
            json!([{"show": {"id": 1, "name": "Anime", "genres": ["Anime"]}}])
        ))
        .unwrap()
        .is_empty()
    );
}

#[test]
fn series_preview_offers_supported_metadata_and_attribution_for_every_retained_field() {
    let preview = show_preview(response(show()), 42, true, now()).unwrap();
    assert_eq!(preview.offered.title, "Dark");
    assert_eq!(preview.offered.release_date.as_deref(), Some("2017-12-01"));
    assert_eq!(preview.offered.end_date.as_deref(), Some("2020-06-27"));
    assert_eq!(preview.offered.release_state, Some(ReleaseState::Complete));
    assert_eq!(preview.offered.genres, ["DRAMA", "HISTORICAL", "SCI-FI"]);
    assert_eq!(preview.first_publish_year, Some(2017));
    assert_eq!(
        preview.offered.details,
        ExternalOfferedDetails::Series {
            network: Some("Netflix".into()),
            seasons_count: Some(2),
            episodes_count: Some(2),
        }
    );
    assert_eq!(preview.sources.len(), 1);
    let source = &preview.sources[0];
    assert_eq!(source.canonical_url, "https://www.tvmaze.com/shows/42/dark");
    assert_eq!(source.attributions.len(), 8);
    assert!(source.attributions.iter().all(|attribution| {
        attribution.source_url == source.canonical_url
            && attribution.rights_policy == "CC-BY-SA-4.0"
            && attribution.credit == "TVmaze"
            && !attribution.modified
    }));
    assert_eq!(preview.validate_rights(), Ok(()));
}

#[test]
fn preview_checks_series_id_and_anime_and_uses_safe_show_urls() {
    let mut invalid = show();
    invalid["id"] = json!(17);
    assert!(matches!(
        show_preview(response(invalid), 42, true, now()),
        Err(ExternalError::Network(ExternalNetworkError {
            category: ExternalNetworkCategory::InvalidResponse,
            ..
        }))
    ));
    let mut anime = show();
    anime["genres"] = json!(["Drama", "Anime"]);
    assert!(matches!(
        show_preview(response(anime), 42, true, now()),
        Err(ExternalError::NotFound)
    ));
    for url in [
        "http://www.tvmaze.com/shows/42/dark",
        "https://www.tvmaze.com.attacker.test/shows/42/dark",
        "https://other.test@www.tvmaze.com/shows/42/dark",
        "https://www.tvmaze.com/shows/420/dark",
        "https://www.tvmaze.com/shows/42/../17/dark",
        "https://www.tvmaze.com/shows/42/%2e%2e",
        "https://www.tvmaze.com/shows/42/dark?redirect=1",
        "https://www.tvmaze.com/shows/42/dark#fragment",
    ] {
        let mut show = show();
        show["url"] = json!(url);
        let preview = show_preview(response(show), 42, true, now()).unwrap();
        assert_eq!(
            preview.sources[0].canonical_url,
            "https://www.tvmaze.com/shows/42"
        );
    }
    assert_eq!(
        reference(42).public_url().as_deref(),
        Some("https://www.tvmaze.com/shows/42")
    );
}

#[test]
fn offset_timestamps_and_date_fallback_classify_episodes_against_the_current_instant() {
    let entries = json!([
        {"season":1,"number":1,"type":"regular","airdate":"2026-12-13","airstamp":"broken"},
        {"season":1,"number":2,"type":"regular","airdate":"2026-12-14","airstamp":"2026-12-14T14:00:00+02:00"},
        {"season":1,"number":3,"type":"regular","airdate":"2026-12-14","airstamp":"2026-12-14T08:00:00-05:00"},
        {"season":99,"number":100,"type":"regular","airdate":"2026-12-15"}
    ]);
    let aired = aired_episodes(&entries, now(), "2026-12-14").unwrap();
    assert_eq!(aired.episodes_count, 2);
    assert_eq!(aired.latest_date, Some("2026-12-14"));
    let aired = aired_episodes(&entries, instant("2026-12-14T11:59:59Z"), "2026-12-14").unwrap();
    assert_eq!(aired.episodes_count, 1);
    assert_eq!(aired.latest_date, Some("2026-12-13"));
}

#[test]
fn irregular_or_ambiguous_episode_data_suppresses_counts() {
    let first = json!({"season":1,"number":1,"type":"regular","airdate":"2021-01-01"});
    let entry = |season: i32, number: i32, kind: &str, date: Value| json!({"season":season,"number":number,"type":kind,"airdate":date});
    for extra in [
        first.clone(),
        entry(1, 3, "regular", json!("2021-01-03")),
        entry(3, 1, "regular", json!("2021-01-03")),
        entry(1, 2, "unknown", json!("2021-01-03")),
        entry(1, 2, "regular", json!("2026-12-14")),
        entry(1, 2, "regular", Value::Null),
        entry(0, 1, "regular", json!("2021-01-03")),
        entry(1, -1, "regular", json!("2021-01-03")),
        entry(i32::MAX, 1, "regular", json!("2021-01-03")),
        entry(1, i32::MAX, "regular", json!("2021-01-03")),
    ] {
        assert!(aired_episodes(&json!([first, extra]), now(), "2026-12-14").is_none());
    }
    for entries in [
        json!([]),
        json!(null),
        json!([entry(1, 1, "regular", json!("2100-01-01"))]),
    ] {
        assert!(aired_episodes(&entries, now(), "2026-12-14").is_none());
    }
    let without_airdate = json!([
        {"season":1,"number":1,"type":"regular","airstamp":"2020-01-01T12:00:00Z"}
    ]);
    let aired = aired_episodes(&without_airdate, now(), "2026-12-14").unwrap();
    assert_eq!(aired.episodes_count, 1);
    assert_eq!(aired.latest_date, None);
}

#[test]
fn invalid_or_late_special_end_dates_are_omitted_and_future_premiere_is_required_for_upcoming() {
    for ended in ["2021-01-01", "2017-11-30", "2020-02-30", "2020"] {
        let mut show = show();
        show["ended"] = json!(ended);
        let preview = show_preview(response(show), 42, true, now()).unwrap();
        assert_eq!(preview.offered.end_date, None);
    }
    for (status, premiered, expected) in [
        ("In Development", "2026-12-15", Some(ReleaseState::Upcoming)),
        ("In Development", "2026-12-14", None),
        ("In Development", "2026-12-13", None),
        ("In Development", "2026", None),
        ("To Be Determined", "2026-12-15", None),
        ("Running", "2026", Some(ReleaseState::Ongoing)),
    ] {
        let mut show = show();
        show["status"] = json!(status);
        show["premiered"] = json!(premiered);
        let preview = show_preview(response(show), 42, true, now()).unwrap();
        assert_eq!(preview.offered.release_state, expected);
        assert_eq!(preview.offered.end_date, None);
    }
}

#[test]
fn revision_changes_only_with_authoritative_fields_or_sources() {
    let revision = |show, has_episodes| {
        show_preview(response(show), 42, has_episodes, now())
            .unwrap()
            .resolve(ExternalResolution {
                target: None,
                new_references: Vec::new(),
            })
            .unwrap()
            .revision
    };
    let original = revision(show(), true);
    let mut changed = show();
    changed["genres"] = json!(["History", "Drama", "Science-Fiction"]);
    changed["summary"] = json!("Different excluded prose");
    changed["rating"] = json!({"average": 3.2});
    assert_eq!(revision(changed, true), original);
    assert_ne!(revision(show(), false), original);
    let mut changed = show();
    changed["url"] = json!("https://www.tvmaze.com/shows/42/dark-new-slug");
    assert_ne!(revision(changed, true), original);

    let mut wrong_policy = show_preview(response(show()), 42, true, now()).unwrap();
    wrong_policy.sources[0].attributions[0].rights_policy = "unspecified".into();
    assert_eq!(
        wrong_policy.validate_rights(),
        Err(ExternalError::RightsUnavailable)
    );
}

#[tokio::test]
async fn oversized_embedded_response_retries_once_without_episode_metadata() {
    let calls = RefCell::new(Vec::new());
    let (transport_response, has_episodes) = fetch_show(async |embed| {
        calls.borrow_mut().push(embed);
        if embed {
            return Err(TransportFailure {
                phase: NetworkProbePhase::Body,
                outcome: NetworkProbeOutcome::ResponseTooLarge,
                status: Some(StatusCode::OK),
                retry_after: None,
            });
        }
        Ok(TransportResponse {
            status: StatusCode::OK,
            body: serde_json::to_vec(&show()).unwrap(),
            retry_after: None,
        })
    })
    .await
    .unwrap();
    assert_eq!(calls.into_inner(), [true, false]);
    let preview = show_preview(
        ProviderResponse::decode(transport_response, Instant::now()).unwrap(),
        42,
        has_episodes,
        now(),
    )
    .unwrap();
    assert_eq!(preview.offered.end_date, None);
    assert_eq!(preview.offered.release_date.as_deref(), Some("2017-12-01"));
    assert!(matches!(
        preview.offered.details,
        ExternalOfferedDetails::Series {
            seasons_count: None,
            episodes_count: None,
            ..
        }
    ));
}

#[tokio::test]
async fn rate_limits_and_outages_use_shared_diagnostics_without_a_fallback_request() {
    for (status, outcome, category) in [
        (
            StatusCode::TOO_MANY_REQUESTS,
            NetworkProbeOutcome::RateLimited,
            ExternalNetworkCategory::RateLimited,
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            NetworkProbeOutcome::ServiceUnavailable,
            ExternalNetworkCategory::Unavailable,
        ),
    ] {
        let started = Instant::now();
        let failure = fetch_show(async |embed| {
            assert!(embed);
            Err(TransportFailure {
                phase: NetworkProbePhase::HttpStatus,
                outcome,
                status: Some(status),
                retry_after: Some(Duration::from_secs(60)),
            })
        })
        .await
        .unwrap_err();
        let ExternalError::Network(network) = network_failure(failure, started, true) else {
            panic!("Expected an external network error");
        };
        assert_eq!(network.category, category);
        assert_eq!(network.http_status, Some(status.as_u16()));
        assert_eq!(network.retry_after_ms, Some(60_000));
    }
}

#[tokio::test]
async fn invalid_input_is_rejected_before_provider_requests() {
    let provider = Tvmaze::default();
    for id in [
        "",
        "0",
        "00",
        "042",
        "-42",
        "+42",
        " 42",
        "42 ",
        "../42",
        "9223372036854775808",
    ] {
        let reference = ExternalReference {
            external_id: id.into(),
            ..reference(42)
        };
        assert_eq!(reference.public_url(), None);
        assert!(matches!(
            provider.preview(&reference, None).await,
            Err(ExternalError::InvalidInput("reference"))
        ));
    }
    assert!(matches!(
        provider.preview(&reference(42), Some("OL55M")).await,
        Err(ExternalError::InvalidEdition)
    ));
    assert_eq!(
        provider.search("  \n").await,
        Err(ExternalError::InvalidInput("query"))
    );
}
