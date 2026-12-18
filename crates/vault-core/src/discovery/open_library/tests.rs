use serde_json::json;

use super::*;
use crate::discovery::{ExternalNetworkCategory, ExternalNetworkError};

#[test]
fn search_mapping_accepts_documented_keys_and_ignores_unusable_data() {
    let response = json!({"docs": [
        {"key": "/works/OL23W", "title": "  A & B  ", "author_name": ["One", " Two "], "first_publish_year": 1977,
         "editions": {"docs": [{"key": "/books/OL55M", "title": "Second", "language": ["fre"]}] }},
        {"key": "OL24W", "title": "Another", "author_name": ["One", false, "Two"], "first_publish_year": 99999},
        {"key": "https://example.org/works/OL26W", "title": "Invalid key"},
        {"key": "OL25W", "title": "\u{0000}"}
    ]});
    let docs = documents(&response, SEARCH_LIMIT).unwrap();
    let candidates: Vec<_> = docs.iter().filter_map(search_candidate).collect();
    assert_eq!(candidates.len(), 2);
    assert_eq!(candidates[0].reference.external_id, "OL23W");
    assert_eq!(candidates[0].title, "A & B");
    assert_eq!(candidates[0].authors, ["One", "Two"]);
    assert_eq!(candidates[0].first_publish_year, Some(1977));
    assert_eq!(
        candidates[0].suggested_edition.as_ref().unwrap(),
        &ExternalEditionHint {
            external_id: "OL55M".into(),
            title: "Second".into(),
            language: Some("fre".into()),
        }
    );
    assert!(candidates[1].authors.is_empty());
    assert_eq!(candidates[1].first_publish_year, None);
    assert_eq!(candidates[1].suggested_edition, None);
    assert!(documents(&response, 1).is_none());
    assert!(documents(&json!({"docs": null}), SEARCH_LIMIT).is_none());
    assert!(
        documents(&json!({"docs": []}), SEARCH_LIMIT)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn preview_checks_each_identity_and_requires_exactly_one_parent_work() {
    let wrong = json!({"key": "OL24W", "title": "Different work"});
    assert!(work_preview(&wrong, "OL23W").is_none());

    for works in [
        json!([]),
        json!(null),
        json!([{"key": "OL24W"}]),
        json!([{"key": "OL23W"}, {"key": "/works/OL23W"}]),
        json!([{"key": "OL23W"}, {"key": "OL24W"}]),
    ] {
        let mut verified = test_preview("OL23W", "Work", None);
        let response = edition_response(json!({"key": "OL55M", "works": works}));
        assert_eq!(
            add_edition(&mut verified, response, "OL55M"),
            Err(ExternalError::InvalidEdition)
        );
        assert!(verified.edition_id.is_none());
    }
    let mut verified = test_preview("OL23W", "Work", None);
    let response = edition_response(json!({"key": "OL99M", "works": [{"key": "OL23W"}]}));
    assert!(matches!(
        add_edition(&mut verified, response, "OL55M"),
        Err(ExternalError::Network(ExternalNetworkError {
            category: ExternalNetworkCategory::InvalidResponse,
            ..
        }))
    ));
}

#[test]
fn edition_import_uses_only_valid_edition_facts() {
    let mut verified = test_preview("OL23W", "Work", None);
    let response = edition_response(json!({
        "key": "/books/OL55M", "works": [{"key": "OL23W"}], "title": "Different",
        "edition_name": " Edition ", "number_of_pages": 240, "description": "Excluded"
    }));
    add_edition(&mut verified, response, "OL55M").unwrap();
    assert_eq!(verified.offered.title, "Work");
    assert_eq!(
        verified.offered.details,
        ExternalOfferedDetails::Book {
            authors: vec!["A. Writer".into()],
            edition: Some("Edition".into()),
            page_count: Some(240),
        }
    );
    assert_eq!(
        verified.sources[1].canonical_url,
        "https://openlibrary.org/books/OL55M"
    );
    assert_eq!(
        verified.sources[1]
            .attributions
            .iter()
            .map(|attribute| attribute.field)
            .collect::<Vec<_>>(),
        [ExternalFieldCode::Edition, ExternalFieldCode::PageCount]
    );
    assert_eq!(verified.validate_rights(), Ok(()));

    for pages in [
        json!(0),
        json!(-1),
        json!(1.5),
        json!(2147483648_u64),
        json!("240"),
    ] {
        let mut verified = test_preview("OL23W", "Work", None);
        let response = edition_response(
            json!({"key": "OL55M", "works": [{"key": "OL23W"}], "number_of_pages": pages}),
        );
        add_edition(&mut verified, response, "OL55M").unwrap();
        assert!(matches!(
            verified.offered.details,
            ExternalOfferedDetails::Book {
                page_count: None,
                ..
            }
        ));
        assert!(verified.sources[1].attributions.is_empty());
    }
}

#[tokio::test]
async fn cached_search_remains_available_during_another_operation() {
    let provider = OpenLibrary::with_contact(Some(PROJECT_CONTACT));
    provider.cache.insert(
        MediaType::Book,
        "fr:1:Title",
        (Vec::new(), false),
        Instant::now(),
    );
    let _operation = provider.operation.try_lock().unwrap();
    assert_eq!(
        provider
            .search(MediaType::Book, "  Title  ", 1, MetadataLanguage::Fr)
            .await,
        Ok((Vec::new(), false))
    );
    assert!(matches!(
        provider.search(MediaType::Book, "Other title", 1, MetadataLanguage::Fr).await,
        Err(ExternalError::Network(error))
            if error.category == crate::discovery::ExternalNetworkCategory::Busy
    ));
}

#[tokio::test]
async fn unavailable_contact_and_invalid_inputs_return_without_http() {
    let provider = OpenLibrary::with_contact(None);
    assert_eq!(
        provider
            .search(MediaType::Book, "Readable title", 1, MetadataLanguage::Fr)
            .await,
        Err(ExternalError::ProviderUnconfigured)
    );
    assert_eq!(
        provider
            .search(MediaType::Book, " \n", 1, MetadataLanguage::Fr)
            .await,
        Err(ExternalError::InvalidInput("query"))
    );
    let work = reference(" /works/OL23W ", ExternalNamespace::Work);
    assert!(matches!(
        provider
            .preview(MediaType::Book, &work, Some("/books/OL55M"))
            .await,
        Err(ExternalError::ProviderUnconfigured)
    ));
    let invalid = reference("/books/OL55M", ExternalNamespace::Work);
    assert!(matches!(
        provider.preview(MediaType::Book, &invalid, None).await,
        Err(ExternalError::InvalidInput("reference"))
    ));
    assert!(matches!(
        provider
            .preview(MediaType::Book, &work, Some("../OL55M"))
            .await,
        Err(ExternalError::InvalidEdition)
    ));
}

fn edition_response(data: Value) -> ProviderResponse {
    ProviderResponse {
        data,
        status: 200,
        started: Instant::now(),
    }
}
