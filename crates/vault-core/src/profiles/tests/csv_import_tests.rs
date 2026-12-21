use super::*;
use crate::csv_transfer::{CsvDecision, CsvPlan, CsvReviewRow, CsvWork, encode, parse};
use crate::discovery::ExternalSource;

fn source(id: &str, field: &str) -> ExternalSource {
    let url = format!("https://www.tvmaze.com/shows/{id}");
    serde_json::from_value(serde_json::json!({
        "reference": {"provider": "tvmaze", "namespace": "show", "external_id": id},
        "canonical_url": url,
        "verified_at": "2024-01-02T03:04:05Z",
        "attributions": [{
            "field": field, "source_url": url, "rights_policy": "CC-BY-SA-4.0",
            "credit": "TVmaze", "modified": false
        }]
    }))
    .unwrap()
}

fn csv_work(title: &str, sources: Vec<ExternalSource>) -> CsvWork {
    CsvWork {
        input: work(title, "SERIES"),
        sagas: vec!["The Meridian Saga".into()],
        sources,
    }
}

fn preview(profiles: &Profiles, works: &[CsvWork]) -> (Arc<CsvPlan>, Vec<CsvReviewRow>) {
    let bytes = encode(works).unwrap().bytes;
    let rows = parse(&bytes, None).unwrap();
    let (plan, rows) = catalog_job(profiles, |reply| Job::ReviewCsv(rows, reply)).unwrap();
    (Arc::new(plan), rows)
}

fn decision(line: u64, action: serde_json::Value, sagas: serde_json::Value) -> CsvDecision {
    serde_json::from_value(serde_json::json!({
        "line": line, "action": action, "keep_sources": true,
        "confirm_identity": true, "sagas": sagas, "omitted_sagas": []
    }))
    .unwrap()
}

fn create_row(row: &CsvReviewRow) -> CsvDecision {
    decision(
        row.line,
        serde_json::json!({"kind": "create"}),
        serde_json::json!([]),
    )
}

fn apply(
    profiles: &Profiles,
    plan: Arc<CsvPlan>,
    choices: Vec<CsvDecision>,
) -> Result<u32, CatalogError> {
    catalog_job(profiles, |reply| Job::ConfirmCsv(plan, choices, reply))
}

fn query() -> CatalogQuery {
    serde_json::from_value(serde_json::json!({"page": 0, "size": 1})).unwrap()
}

#[test]
fn csv_import_full_manual_templates_support_selective_enrichment() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let directory = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../frontend/public/csv-templates");
    for kind in ["BOOK", "FILM", "SERIES", "ANIME", "MANGA", "COMICS"] {
        let bytes = fs::read(directory.join(format!("{}.csv", kind.to_ascii_lowercase()))).unwrap();
        let rows = parse(&bytes, None).unwrap();
        let expected = rows[0].work.as_ref().unwrap().input.clone();
        let local = work(&expected.title, kind);
        let (plan, initial) = preview(
            &profiles,
            &[CsvWork {
                input: local,
                sagas: vec![],
                sources: vec![],
            }],
        );
        apply(&profiles, plan, vec![create_row(&initial[0])]).unwrap();
        let (plan, review) = catalog_job(&profiles, |reply| Job::ReviewCsv(rows, reply)).unwrap();
        let row = &review[0];
        let candidate = &row.candidates[0];
        let fields: Vec<_> = candidate
            .fields
            .iter()
            .filter(|field| !field.proposed.is_null() && field.current != field.proposed)
            .map(|field| serde_json::json!({"field": field.field, "mode": "replace"}))
            .collect();
        let target = candidate.id.clone();
        let action = serde_json::json!({"kind": "enrich", "target": target, "fields": fields});
        let saga = &row.sagas[0];
        let target_saga = saga.candidates.first().map(|saga| &saga.id);
        apply(
            &profiles,
            Arc::new(plan),
            vec![decision(
                row.line,
                action,
                serde_json::json!([{"index": 0, "target": target_saga}]),
            )],
        )
        .unwrap();
        let actual = catalog_job(&profiles, |reply| Job::GetMedia(target, reply)).unwrap();
        assert_eq!(actual.input, expected, "{kind}");
    }
}

#[test]
fn csv_import_round_trips_all_media_types_and_appends_sagas() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let kinds = ["BOOK", "FILM", "SERIES", "ANIME", "MANGA", "COMICS"];
    let works: Vec<_> = kinds
        .iter()
        .map(|kind| CsvWork {
            input: work(kind, kind),
            sagas: vec!["Test saga".into()],
            sources: vec![],
        })
        .collect();
    let (plan, rows) = preview(&profiles, &works);
    let choices = rows
        .iter()
        .map(|row| {
            decision(
                row.line,
                serde_json::json!({"kind": "create"}),
                serde_json::json!([{"index": 0, "target": null}]),
            )
        })
        .collect();
    assert_eq!(apply(&profiles, plan, choices).unwrap(), 6);
    let captured = catalog_job(&profiles, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    for work in &works {
        assert!(captured.contains(work));
    }
    let ordered: Vec<String> = db.inspect().prepare(
        "SELECT m.title FROM saga_member s JOIN media m ON m.id = s.media_id ORDER BY s.position",
    ).unwrap().query_map([], |row| row.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
    assert_eq!(ordered, kinds);

    let db2 = TestDatabase::new();
    let profiles2 = db2.start().unwrap();
    let (plan, rows) = preview(&profiles2, &captured);
    assert_eq!(
        apply(
            &profiles2,
            plan,
            rows.iter()
                .map(|row| decision(
                    row.line,
                    serde_json::json!({"kind": "create"}),
                    serde_json::json!([{"index": 0, "target": null}]),
                ))
                .collect()
        )
        .unwrap(),
        6
    );
    let restored = catalog_job(&profiles2, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    assert_eq!(captured, restored);
}

#[test]
fn csv_import_enrichment_preserves_personal_rows_and_historical_credits() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let p1 = create(&profiles, "First profile", None)
        .unwrap()
        .active
        .unwrap();
    let p2 = create(&profiles, "Second profile", Some(p1.clone()))
        .unwrap()
        .active
        .unwrap();
    let original = csv_work("Meridian", vec![source("41", "genres")]);
    let (plan, rows) = preview(&profiles, &[original]);
    apply(&profiles, plan, vec![create_row(&rows[0])]).unwrap();
    let imported = catalog_job(&profiles, |reply| Job::ListCatalog(query(), reply))
        .unwrap()
        .items
        .remove(0);
    let p1 = select(&profiles, &p1, Some(p2.clone()))
        .unwrap()
        .active
        .unwrap();
    for (profile, comment) in [
        (&p1, "First private comment"),
        (&p2, "Second private comment"),
    ] {
        let current = if profile.profile_id == p2.profile_id {
            select(&profiles, profile, Some(p1.clone()))
                .unwrap()
                .active
                .unwrap()
        } else {
            p1.clone()
        };
        let entry = catalog_job(&profiles, |reply| {
            Job::AddToLibrary(imported.id.clone(), current.clone(), reply)
        })
        .unwrap();
        track(
            &profiles,
            &current,
            &entry.media,
            TrackingChange::Comment {
                personal_comment: Some(comment.into()),
            },
        )
        .unwrap();
    }
    let mut incoming = csv_work("Meridian", vec![source("42", "genres")]);
    incoming.input.genres = vec!["DRAMA".into()];
    incoming.input.description = Some("Incoming description".into());
    let (plan, rows) = preview(&profiles, &[incoming]);
    let row = &rows[0];
    let enrich = serde_json::json!({"kind": "enrich", "target": imported.id, "fields": [
        {"field": "genres", "mode": "complement"},
        {"field": "description", "mode": "replace"}
    ]});
    apply(
        &profiles,
        plan,
        vec![decision(row.line, enrich, serde_json::json!([]))],
    )
    .unwrap();
    let after = catalog_job(&profiles, |reply| Job::GetMedia(imported.id.clone(), reply)).unwrap();
    assert_eq!(after.input.genres, ["DRAMA", "SCI-FI"]);
    assert_eq!(
        after.input.description.as_deref(),
        Some("Incoming description")
    );
    let mut credits = catalog_job(&profiles, |reply| {
        Job::ListExternalSources(imported.id.clone(), reply)
    })
    .unwrap();
    credits.sort_by_key(|source| source.reference.external_id.clone());
    assert_eq!(credits.len(), 2);
    for credit in &credits {
        assert_eq!(credit.verified_at.as_deref(), Some("2024-01-02T03:04:05Z"));
        assert!(credit.attributions[0].modified);
    }
    let mut comments = db
        .inspect()
        .prepare("SELECT personal_comment FROM library_entry ORDER BY personal_comment")
        .unwrap()
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    comments.sort();
    assert_eq!(
        comments,
        ["First private comment", "Second private comment"]
    );
    let captured = catalog_job(&profiles, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    let db2 = TestDatabase::new();
    let profiles2 = db2.start().unwrap();
    let (plan, rows) = preview(&profiles2, &captured);
    apply(&profiles2, plan, vec![create_row(&rows[0])]).unwrap();
    let restored = catalog_job(&profiles2, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    assert_eq!(captured, restored);
}

#[test]
fn csv_import_resolves_excluded_duplicates_but_keeps_catalog_identity_checks() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let one = csv_work("Meridian", vec![source("45", "title")]);
    let two = csv_work("Meridian", vec![source("45", "title")]);
    let three = csv_work("Meridian", vec![]);
    let (plan, rows) = preview(&profiles, &[one.clone(), two.clone(), three]);
    let mut first = create_row(&rows[0]);
    first.confirm_identity = false;
    let mut second = create_row(&rows[1]);
    second.confirm_identity = false;
    assert!(matches!(
        apply(&profiles, Arc::clone(&plan), vec![first, second]),
        Err(CatalogError::ReviewRequired)
    ));
    let mut first = create_row(&rows[0]);
    first.confirm_identity = false;
    assert_eq!(apply(&profiles, plan, vec![first]).unwrap(), 1);
    let (plan, rows) = preview(&profiles, &[one.clone(), two]);
    let mut first = create_row(&rows[0]);
    first.confirm_identity = false;
    assert!(matches!(
        apply(&profiles, plan, vec![first]),
        Err(CatalogError::ReviewRequired)
    ));
    let owner = rows[0].reference_owner.clone().unwrap();
    let enrich = serde_json::json!({"kind": "enrich", "target": owner, "fields": []});
    for _ in 0..2 {
        let (plan, rows) = preview(&profiles, std::slice::from_ref(&one));
        apply(
            &profiles,
            plan,
            vec![decision(
                rows[0].line,
                enrich.clone(),
                serde_json::json!([]),
            )],
        )
        .unwrap();
    }
    let sources = catalog_job(&profiles, |reply| Job::ListExternalSources(owner, reply)).unwrap();
    assert_eq!(sources, [source("45", "title")]);
}

#[test]
fn csv_import_write_contention_leaves_the_catalog_unchanged() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let (plan, rows) = preview(&profiles, &[csv_work("Contended", vec![])]);
    let connection = db.inspect();
    connection.execute_batch("BEGIN IMMEDIATE").unwrap();
    let result = apply(&profiles, plan, vec![create_row(&rows[0])]);
    connection.execute_batch("ROLLBACK").unwrap();
    assert!(matches!(
        result,
        Err(CatalogError::Storage(ProfileError::Busy))
    ));
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM media", [], |row| row.get::<_, u32>(0))
            .unwrap(),
        0
    );
}

#[test]
fn csv_import_lost_reply_still_commits_and_invalidates_competing_review() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let works = [csv_work("Same work", vec![])];
    let (first, rows) = preview(&profiles, &works);
    let (competing, other_rows) = preview(&profiles, &works);
    let (reply, result) = oneshot::channel();
    drop(result);
    profiles
        .admit(Job::ConfirmCsv(first, vec![create_row(&rows[0])], reply))
        .unwrap();

    // The same worker processes this request after the one whose receiver disappeared.
    assert!(matches!(
        apply(&profiles, competing, vec![create_row(&other_rows[0])]),
        Err(CatalogError::ReviewExpired)
    ));
    let (_, fresh) = preview(&profiles, &works);
    assert_eq!(fresh[0].candidates.len(), 1);
    assert_eq!(
        db.inspect()
            .query_row("SELECT count(*) FROM media", [], |row| row.get::<_, u32>(0))
            .unwrap(),
        1
    );
}

#[test]
fn csv_import_late_reference_conflict_rolls_back_the_batch() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let (plan, rows) = preview(
        &profiles,
        &[
            csv_work("First", vec![source("45", "title")]),
            csv_work("Second", vec![source("45", "title")]),
        ],
    );
    let first = decision(
        rows[0].line,
        serde_json::json!({"kind": "create"}),
        serde_json::json!([{"index": 0, "target": null}]),
    );
    assert!(matches!(
        apply(&profiles, plan, vec![first, create_row(&rows[1])]),
        Err(CatalogError::InvalidField("vault_transfer"))
    ));
    for table in [
        "media",
        "external_reference",
        "field_attribution",
        "saga",
        "saga_member",
    ] {
        let count: u32 = db
            .inspect()
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "{table}");
    }
}

#[test]
fn csv_import_rechecks_reference_ownership_after_preview() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let (first, rows1) = preview(
        &profiles,
        &[csv_work("First", vec![source("101", "title")])],
    );
    let (second, rows2) = preview(
        &profiles,
        &[csv_work("Second", vec![source("101", "title")])],
    );
    apply(&profiles, first, vec![create_row(&rows1[0])]).unwrap();
    assert!(matches!(
        apply(&profiles, second, vec![create_row(&rows2[0])]),
        Err(CatalogError::ReviewExpired)
    ));
}

#[test]
fn csv_import_rejects_a_provider_namespace_for_the_wrong_media_type() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let wrong = ExternalSource {
        reference: serde_json::from_value(serde_json::json!({
            "provider": "tmdb", "namespace": "tmdb_movie", "external_id": "42"
        }))
        .unwrap(),
        canonical_url: "https://www.themoviedb.org/movie/42".into(),
        verified_at: Some("2024-01-02T03:04:05Z".into()),
        attributions: vec![],
    };
    let (plan, rows) = preview(&profiles, &[csv_work("Series", vec![wrong])]);
    assert_eq!(rows[0].source_issue, Some("invalid"));
    assert!(matches!(
        apply(&profiles, plan, vec![create_row(&rows[0])]),
        Err(CatalogError::InvalidField("csv"))
    ));
    let works = catalog_job(&profiles, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    assert!(works.is_empty());
}

#[test]
fn csv_import_keeps_historical_empty_field_credit_until_new_values_are_selected() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let mut historical = source("51", "genres");
    historical.attributions[0].modified = true;
    let mut blank = csv_work("Meridian", vec![historical.clone()]);
    blank.input.genres.clear();
    let (plan, rows) = preview(&profiles, &[blank]);
    assert_eq!(rows[0].source_issue, None);
    apply(&profiles, plan, vec![create_row(&rows[0])]).unwrap();
    let catalog = catalog_job(&profiles, |reply| Job::CaptureCsvCatalog(query(), reply))
        .unwrap()
        .works;
    assert_eq!(catalog[0].sources, [historical]);
    let next = csv_work("Meridian", vec![source("52", "genres")]);
    let (plan, rows) = preview(&profiles, &[next]);
    let target = &rows[0].candidates[0].id;
    let enrich = serde_json::json!({"kind": "enrich", "target": target, "fields": [
        {"field": "genres", "mode": "complement"}
    ]});
    apply(
        &profiles,
        plan,
        vec![decision(rows[0].line, enrich, serde_json::json!([]))],
    )
    .unwrap();
    let sources = catalog_job(&profiles, |reply| {
        Job::ListExternalSources(target.clone(), reply)
    })
    .unwrap();
    assert_eq!(sources.len(), 2);
    assert!(sources[0].attributions.is_empty());
    assert_eq!(sources[1].attributions, source("52", "genres").attributions);
}

#[test]
fn csv_import_detects_a_new_match_for_the_target_original_title() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let mut original = csv_work("Meridian", vec![source("61", "title")]);
    original.input.original_title = Some("Legacy".into());
    let (plan, rows) = preview(&profiles, &[original]);
    apply(&profiles, plan, vec![create_row(&rows[0])]).unwrap();
    let (plan, rows) = preview(
        &profiles,
        &[csv_work("New title", vec![source("61", "title")])],
    );
    let target = &rows[0].candidates[0];
    assert!(target.identity_matches.is_empty());

    let (other, other_rows) = preview(&profiles, &[csv_work("Legacy", vec![])]);
    apply(&profiles, other, vec![create_row(&other_rows[0])]).unwrap();
    let enrich = serde_json::json!({"kind": "enrich", "target": target.id, "fields": [
        {"field": "title", "mode": "replace"}
    ]});
    assert!(matches!(
        apply(
            &profiles,
            plan,
            vec![decision(rows[0].line, enrich, serde_json::json!([]))]
        ),
        Err(CatalogError::ReviewExpired)
    ));
}

#[test]
fn csv_import_requires_an_explicit_choice_for_homonymous_sagas() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let sagas = [Uuid::new_v4(), Uuid::new_v4()];
    for (id, name) in sagas.iter().zip(["The Meridian Saga", "the meridian saga"]) {
        db.inspect()
            .execute(
                "INSERT INTO saga(id, name) VALUES (?1, ?2)",
                (id.as_bytes().as_slice(), name),
            )
            .unwrap();
    }
    let (plan, rows) = preview(&profiles, &[csv_work("Meridian", vec![])]);
    assert_eq!(rows[0].sagas[0].candidates.len(), 2);
    assert!(matches!(
        apply(&profiles, Arc::clone(&plan), vec![create_row(&rows[0])]),
        Err(CatalogError::InvalidField("sagas"))
    ));
    let mut choice = create_row(&rows[0]);
    choice.omitted_sagas.push(0);
    assert_eq!(apply(&profiles, plan, vec![choice]).unwrap(), 1);
    let count: u32 = db
        .inspect()
        .query_row("SELECT count(*) FROM saga_member", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 0);
    let (plan, rows) = preview(
        &profiles,
        &[csv_work("North", vec![]), csv_work("South", vec![])],
    );
    let choices = rows
        .iter()
        .zip(sagas)
        .map(|(row, saga)| {
            decision(
                row.line,
                serde_json::json!({"kind": "create"}),
                serde_json::json!([{"index": 0, "target": saga.to_string()}]),
            )
        })
        .collect();
    assert_eq!(apply(&profiles, plan, choices).unwrap(), 2);
    let snapshot = catalog_job(&profiles, |reply| Job::CaptureCsvCatalog(query(), reply)).unwrap();
    assert!(snapshot.saga_name_collision);
}

#[test]
fn csv_import_reuses_unicode_saga_without_renaming_or_reordering() {
    let db = TestDatabase::new();
    let profiles = db.start().unwrap();
    let mut first = csv_work("First", vec![]);
    first.sagas = vec!["Été  du large".into()];
    let (plan, rows) = preview(&profiles, &[first]);
    let create = decision(
        rows[0].line,
        serde_json::json!({"kind":"create"}),
        serde_json::json!([{"index":0,"target":null}]),
    );
    apply(&profiles, plan, vec![create]).unwrap();
    let mut next = csv_work("Second", vec![]);
    next.sagas = vec![
        "E\u{301}TE\u{301}\u{85}du\tlarge".into(),
        "Été\u{feff}du large".into(),
    ];
    let (plan, rows) = preview(&profiles, &[next]);
    let row = &rows[0];
    assert_eq!(row.sagas[0].candidates.len(), 1);
    assert!(row.sagas[1].candidates.is_empty());
    let id = &row.sagas[0].candidates[0].id;
    let choice = decision(
        row.line,
        serde_json::json!({"kind":"create"}),
        serde_json::json!([{"index":0,"target":id},{"index":1,"target":null}]),
    );
    apply(&profiles, plan, vec![choice]).unwrap();
    let conn = db.inspect();
    let mut stmt = conn
        .prepare(
            "SELECT s.name, m.title FROM saga s
         JOIN saga_member sm ON s.id=sm.saga_id
         JOIN media m ON m.id=sm.media_id ORDER BY s.name, sm.position",
        )
        .unwrap();
    let links = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert_eq!(
        links,
        [
            ("Été  du large".into(), "First".into()),
            ("Été  du large".into(), "Second".into()),
            ("Été\u{feff}du large".into(), "Second".into())
        ]
    );
}
