use serde_json::json;

use super::*;
use crate::catalog::{Demographic, SourceMaterial};
use crate::discovery::ExternalOfferedDetails;

#[tokio::test]
async fn cached_search_remains_available_during_cooldown_for_the_same_media_type() {
    let provider = Wikidata::default();
    provider.cache.insert(
        MediaType::Film,
        "fr:Oldboy",
        (Vec::new(), false),
        Instant::now(),
    );
    provider
        .budget
        .action_cooldown(
            &TransportResponse {
                status: reqwest::StatusCode::TOO_MANY_REQUESTS,
                body: Vec::new(),
                retry_after: Some(Duration::from_secs(60)),
            },
            NetworkProbeOutcome::RateLimited,
        )
        .await;
    assert_eq!(
        provider
            .search(MediaType::Film, "  Oldboy ", MetadataLanguage::Fr)
            .await,
        Ok((Vec::new(), false))
    );
    assert!(matches!(
        provider.search(MediaType::Manga, "Oldboy", MetadataLanguage::Fr).await,
        Err(ExternalError::Network(error))
            if error.category == crate::discovery::ExternalNetworkCategory::RateLimited
    ));
}

fn claim(value: Value) -> Value {
    json!({"rank": "normal", "mainsnak": {"snaktype": "value", "datavalue": {"value": value}}})
}

fn item(id: &str) -> Value {
    claim(json!({"id": id}))
}

fn date(time: &str, precision: u8) -> Value {
    claim(json!({
        "time": time,
        "precision": precision,
        "calendarmodel": "http://www.wikidata.org/entity/Q1985727",
        "timezone": 0, "before": 0, "after": 0
    }))
}

fn labeled(id: &str, name: &str) -> Value {
    json!({"id": id, "labels": {"en": {"value": name}}})
}

#[tokio::test]
async fn action_errors_are_provider_failures_even_for_optional_enrichment() {
    let provider = Wikidata::default();
    let lookup = Lookup::new(&provider, MetadataLanguage::Fr);
    for (code, category) in [
        (
            "ratelimited",
            crate::discovery::ExternalNetworkCategory::RateLimited,
        ),
        (
            "maxlag",
            crate::discovery::ExternalNetworkCategory::Unavailable,
        ),
        (
            "unrecognized",
            crate::discovery::ExternalNetworkCategory::InvalidResponse,
        ),
    ] {
        let response = TransportResponse {
            status: reqwest::StatusCode::OK,
            body: serde_json::to_vec(&json!({"error": {"code": code}})).unwrap(),
            retry_after: Some(Duration::from_secs(8)),
        };
        let action_error = lookup.decode_action(response).await.unwrap_err();
        let enrichment = EntityBatch {
            entities: BTreeMap::new(),
            skipped: Some(action_error),
        };
        let ExternalError::Network(error) = enrichment.enrichment().unwrap_err() else {
            panic!("expected a structured provider error");
        };
        assert_eq!(error.category, category);
        assert_eq!(error.http_status, Some(200));
        if code != "unrecognized" {
            assert_eq!(error.retry_after_ms, Some(8_000));
            let previous = invalid_response(200, lookup.started);
            assert_eq!(
                prefer_failure(Some(previous), Some(ExternalError::Network(error))),
                Some(ExternalError::Network(error))
            );
        }
    }

    let entity = labeled("Q9", "Director");
    let size_error = invalid_response(200, lookup.started);
    let partial = EntityBatch {
        entities: BTreeMap::from([("Q9".to_owned(), entity.clone())]),
        skipped: Some(RequestError::Oversized(size_error)),
    };
    assert_eq!(partial.enrichment().unwrap()["Q9"], entity);
}

#[test]
fn canonical_redirects_and_missing_entities_are_resolved_without_losing_hit_order() {
    let data = json!({
        "redirects": [{"from": "Q9", "to": "Q10"}, {"from": "Q10", "to": "Q11"}],
        "entities": {"Q11": labeled("Q11", "Oldboy"), "Q12": {"id": "Q12", "missing": ""}}
    });
    let page = decode_page(
        &json!({"search": [{"id": "Q9"}, {"id": "Q12"}, {"id": "Q11"}], "search-continue": 20}),
        0,
    )
    .unwrap();
    assert_eq!(page.ids, ["Q9", "Q12", "Q11"]);
    assert_eq!(page.next, Some(20));
    let entities = decode_entities(data, &page.ids).unwrap();
    assert_eq!(entity_id(&entities["Q9"]), Some("Q11"));
    assert_eq!(entity_id(&entities["Q11"]), Some("Q11"));
    assert!(!entities.contains_key("Q12"));
    assert!(decode_entities(
        json!({"redirects": [{"from": "Q9", "to": "Q10"}, {"from": "Q10", "to": "Q9"}], "entities": {}}),
        &["Q9".to_owned()],
    ).is_none());
    assert!(item_id("Q12/path").is_none());
    assert!(item_id("Q012").is_none());
}

#[test]
fn film_keeps_the_original_title_and_the_verified_month_precision() {
    let mut entity = labeled("Q9", "English title");
    entity["labels"]["fr"]["value"] = json!("Titre français");
    entity["claims"] = json!({
        "P1476": [claim(json!({"text": "Original title"}))],
        "P577": [date("+2013-01-00T00:00:00Z", 10)],
        "P57": [item("Q109")],
        "P2047": [claim(json!({"amount": "+5400.00", "unit": "http://www.wikidata.org/entity/Q11574"}))],
        "P136": [item("Q959790"), item("Q2484376"), item("Q959790")],
    });
    let related = BTreeMap::from([("Q109".to_owned(), labeled("Q109", "Director"))]);
    let mapped = metadata::offered(
        &entity,
        Kind::Film,
        metadata::title(&entity, MetadataLanguage::Fr).unwrap(),
        &related,
        MetadataLanguage::Fr,
    );
    assert_eq!(mapped.title, "Titre français");
    assert_eq!(mapped.original_title.as_deref(), Some("Original title"));
    assert_eq!(
        mapped.release_date,
        crate::catalog::PartialDate::from_iso("2013-01")
    );
    assert_eq!(metadata::release(&entity, Kind::Film).unwrap().year, 2013);
    assert_eq!(mapped.genres, ["CRIME", "THRILLER"]);
    assert_eq!(
        mapped.details,
        ExternalOfferedDetails::Film {
            directors: vec!["Director".to_owned()],
            duration: Some(90),
            suggested_saga: None,
        }
    );
    entity["claims"]["P2047"][0]["mainsnak"]["datavalue"]["value"]["amount"] = json!("+5401");
    entity["claims"]["P57"]
        .as_array_mut()
        .unwrap()
        .push(item("Q110"));
    let mapped = metadata::offered(&entity, Kind::Film, "title", &related, MetadataLanguage::Fr);
    assert_eq!(
        mapped.details,
        ExternalOfferedDetails::Film {
            directors: Vec::new(),
            duration: None,
            suggested_saga: None,
        }
    );
}

#[test]
fn publication_year_and_season_scoped_episode_counts_stay_at_their_verified_scope() {
    let album = json!({"claims": {
        "P577": [date("+1980-01-01T00:00:00Z", 9)]
    }});
    let offered = metadata::offered(
        &album,
        Kind::OriginalComic,
        "Album",
        &BTreeMap::new(),
        MetadataLanguage::Fr,
    );
    assert_eq!(
        offered.release_date,
        crate::catalog::PartialDate::from_iso("1980")
    );
    assert_eq!(offered.release_state, None);

    let mut episodes = claim(json!({"amount": "+28", "unit": "1"}));
    episodes["qualifiers"] = json!({"P518": [{"datavalue": {"value": {"id": "Q123"}}}]});
    let anime = json!({"claims": {
        "P1113": [episodes],
        "P580": [date("+2023-09-29T00:00:00Z", 11)],
        "P582": [date("+2024-03-22T00:00:00Z", 11)]
    }});
    let offered = metadata::offered(
        &anime,
        Kind::Anime,
        "Series",
        &BTreeMap::new(),
        MetadataLanguage::Fr,
    );
    assert!(matches!(
        offered.details,
        ExternalOfferedDetails::Anime {
            episodes_count: None,
            ..
        }
    ));
    assert!(offered.end_date.is_some());
    assert_eq!(offered.release_state, None);
}

#[test]
fn manga_counts_require_a_unit_or_a_sole_part_qualifier() {
    let mut chapters = claim(json!({"amount": "+100", "unit": "1"}));
    chapters["qualifiers"] = json!({"P518": [{"datavalue": {"value": {"id": "Q1980247"}}}]});
    let entity = json!({"claims": {
        "P50": [item("Q109")],
        "P2360": [item("Q231302")],
        "P2635": [
            claim(json!({"amount": "+900", "unit": "1"})),
            chapters,
            claim(json!({"amount": "+12", "unit": "http://www.wikidata.org/entity/Q1238720"})),
        ],
        "P577": [date("+2010-03-10T00:00:00Z", 11)]
    }});
    let related = BTreeMap::from([("Q109".to_owned(), labeled("Q109", "Mangaka"))]);
    let mapped = metadata::offered(
        &entity,
        Kind::Manga,
        "Manga",
        &related,
        MetadataLanguage::Fr,
    );
    assert_eq!(mapped.release_date, None);
    assert_eq!(
        mapped.details,
        ExternalOfferedDetails::Manga {
            format: None,
            authors: vec!["Mangaka".to_owned()],
            illustrators: Vec::new(),
            chapters_count: Some(100),
            volume_count: Some(12),
            demographic: Some(Demographic::Shonen),
        }
    );
    let mapped = metadata::offered(
        &entity,
        Kind::OneShotManga,
        "One-shot",
        &related,
        MetadataLanguage::Fr,
    );
    assert_eq!(
        mapped.release_date,
        crate::catalog::PartialDate::from_iso("2010-03-10")
    );
}

#[test]
fn anime_keeps_distinct_studio_and_source_roles_and_drops_inconsistent_end_date() {
    let entity = json!({"claims": {
        "P272": [item("Q20"), item("Q21")],
        "P1113": [claim(json!({"amount": "+13", "unit": "1"}))],
        "P144": [item("Q22")],
        "P580": [date("+2023-10-10T00:00:00Z", 11)],
        "P582": [date("+2023-10-09T00:00:00Z", 11)]
    }});
    let mut studio = labeled("Q20", "Studio");
    studio["claims"]["P31"] = json!([item("Q1107679")]);
    let publisher = labeled("Q21", "Publisher");
    let mut source = labeled("Q22", "Original work");
    source["claims"]["P31"] = json!([item("Q689445"), item("Q7889")]);
    let related = BTreeMap::from([
        ("Q20".to_owned(), studio),
        ("Q21".to_owned(), publisher),
        ("Q22".to_owned(), source),
    ]);
    let mapped = metadata::offered(
        &entity,
        Kind::Anime,
        "Anime",
        &related,
        MetadataLanguage::Fr,
    );
    assert_eq!(mapped.end_date, None);
    assert_eq!(
        mapped.details,
        ExternalOfferedDetails::Anime {
            studios: vec!["Studio".to_owned()],
            episodes_count: Some(13),
            source_material: Some(SourceMaterial::VisualNovel),
        }
    );
}

#[tokio::test]
async fn classification_distinguishes_homonyms_original_albums_parts_and_cycles() {
    let provider = Wikidata::default();
    let mut lookup = Lookup::new(&provider, MetadataLanguage::Fr);
    let mut classes = Classes::default();
    classes.insert(
        "Q100".to_owned(),
        vec!["Q725377".to_owned(), "Q101".to_owned()],
    );
    classes.insert("Q101".to_owned(), vec!["Q100".to_owned()]);
    let original = json!({"id": "Q1", "claims": {
        "P31": [item("Q100")], "P179": [item("Q14406742")],
        "P1476": [claim(json!({"text": "Original album"}))], "P50": [item("Q109")],
        "P577": [date("+2010-03-10T00:00:00Z", 11)]
    }});
    let mut edition = original.clone();
    edition["id"] = json!("Q2");
    edition["claims"]["P629"] = json!([item("Q1")]);
    let conflicting = json!({"id": "Q3", "claims": {"P31": [item("Q11424"), item("Q14406742")]}});
    let animated_feature = json!({"id": "Q4", "claims": {"P31": [item("Q29168811")]}});
    let (comics, error) = lookup
        .qualify(
            MediaType::Comics,
            [&original, &edition, &conflicting].into_iter(),
            &mut classes,
        )
        .await;
    assert_eq!(error, None);
    assert_eq!(
        comics,
        BTreeMap::from([("Q1".to_owned(), Kind::OriginalComic)])
    );
    let (films, _) = lookup
        .qualify(
            MediaType::Film,
            [&conflicting, &animated_feature].into_iter(),
            &mut classes,
        )
        .await;
    assert_eq!(films, BTreeMap::from([("Q4".to_owned(), Kind::Film)]));
    let related = BTreeMap::from([("Q109".to_owned(), labeled("Q109", "Writer"))]);
    let mapped = metadata::offered(
        &original,
        Kind::OriginalComic,
        "Original album",
        &related,
        MetadataLanguage::Fr,
    );
    assert_eq!(
        mapped.details,
        ExternalOfferedDetails::Comics {
            format: Some(crate::catalog::ComicsFormat::StandaloneAlbum),
            writers: vec!["Writer".to_owned()],
            volume_count: None,
            illustrators: Vec::new(),
            colorists: Vec::new(),
            publisher: None,
        }
    );
}
