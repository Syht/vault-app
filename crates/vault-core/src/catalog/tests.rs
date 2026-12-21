use std::{fs, path::PathBuf};

use rusqlite::Connection;
use uuid::Uuid;

use super::*;

pub(super) struct Database(PathBuf);

impl Database {
    pub(super) fn new() -> Self {
        let path = std::env::temp_dir().join(format!("vault-catalog-{}", Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    pub(super) fn open(&self) -> Connection {
        crate::profiles::schema::open(&self.0.join("catalog.sqlite3")).unwrap()
    }
}

impl Drop for Database {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn names(values: &[&str]) -> Vec<String> {
    values.iter().map(|name| (*name).into()).collect()
}

pub(super) fn book() -> MediaDetails {
    MediaDetails::Book {
        authors: names(&["Octavia Butler", "Ursula K. Le Guin"]),
        edition: Some("Second".into()),
        page_count: Some(i32::MAX),
    }
}

fn series() -> MediaDetails {
    MediaDetails::Series {
        creators: names(&["Creator"]),
        seasons_count: Some(0),
        episodes_count: Some(i32::MAX),
        episode_duration: Some(EpisodeDuration::Variable),
    }
}

fn anime() -> MediaDetails {
    MediaDetails::Anime {
        studios: names(&["Studio"]),
        seasons_count: None,
        episodes_count: Some(20),
        episode_duration: Some(EpisodeDuration::Minutes { minutes: 24 }),
        source_material: Some(SourceMaterial::Original),
    }
}

fn manga() -> MediaDetails {
    MediaDetails::Manga {
        format: MangaFormat::Series,
        authors: names(&["Primary", "Second author"]),
        illustrators: names(&["Second author"]),
        chapters_count: Some(19),
        volume_count: Some(2),
        demographic: Some(Demographic::Kodomo),
    }
}

fn comics() -> MediaDetails {
    MediaDetails::Comics {
        format: ComicsFormat::Series,
        writers: names(&["Writer"]),
        volume_count: Some(13),
        illustrators: names(&["Illustrator"]),
        colorists: names(&["Colorist"]),
        publisher: Some("Publisher".into()),
    }
}

pub(super) fn input(title: &str, details: MediaDetails) -> MediaInput {
    MediaInput {
        title: title.into(),
        original_title: None,
        description: Some("Description".into()),
        release_date: None,
        end_date: None,
        release_state: Some(ReleaseState::Complete),
        genres: names(&["SCI-FI", "SLICE OF LIFE"]),
        details,
    }
}

pub(super) fn query() -> CatalogQuery {
    CatalogQuery {
        title: None,
        media_type: None,
        release_state: None,
        missing_release_state: false,
        genre: None,
        saga_id: None,
        exclude_saga_id: None,
        page: 0,
        size: 10,
    }
}

fn date(value: &str) -> Option<PartialDate> {
    Some(PartialDate::from_iso(value).expect("test date is valid"))
}

#[test]
fn round_trips_full_metadata_for_all_six_types_after_reopening() {
    let db = Database::new();
    let mut conn = db.open();
    let mut saved = Vec::new();
    for (index, details) in [
        book(),
        MediaDetails::Film {
            directors: names(&["Director"]),
            duration: Some(i32::MAX),
        },
        series(),
        anime(),
        manga(),
        comics(),
    ]
    .into_iter()
    .enumerate()
    {
        let mut data = input(&format!("Fixture {index}"), details);
        data.original_title = Some("Original".into());
        data.release_date = date("0001");
        if data.details.is_serialized() {
            data.end_date = date("2000-02-29");
        }
        let media = store::save(&mut conn, None, data.clone()).unwrap();
        assert_eq!(media.input, data);
        assert_eq!(Uuid::parse_str(&media.id).unwrap().get_version_num(), 4);
        assert!(media.created_at.ends_with('Z'));
        saved.push(media);
    }
    drop(conn);

    let mut conn = db.open();
    assert_eq!(store::list(&mut conn, query()).unwrap().items, saved);
    for media in saved {
        assert_eq!(store::get(&mut conn, &media.id).unwrap(), media);
        store::delete(&mut conn, &media.id).unwrap();
        assert_eq!(
            store::get(&mut conn, &media.id),
            Err(CatalogError::MissingMedia)
        );
    }
    for table in ["media_genre", "media_contributor"] {
        assert_eq!(
            conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |row| row
                .get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
    assert_eq!(store::genres().len(), 32);
}

#[test]
fn rejects_incompatible_dates_status_and_format_fields_without_changing_titles() {
    let db = Database::new();
    let mut conn = db.open();
    let mut data = input("Dates", series());
    data.release_date = date("2024");
    data.end_date = date("2024-01");
    data.release_state = None;
    let saved = store::save(&mut conn, None, data.clone()).unwrap();
    assert_eq!(saved.input, data);

    let mut invalid = data.clone();
    invalid.end_date = date("2023");
    assert_eq!(
        store::save(&mut conn, Some(&saved.id), invalid),
        Err(CatalogError::InvalidField("end_date"))
    );
    let mut invalid = data;
    invalid.release_state = Some(ReleaseState::Upcoming);
    assert_eq!(
        store::save(&mut conn, Some(&saved.id), invalid.clone()),
        Err(CatalogError::InvalidField("end_date"))
    );
    invalid.end_date = None;
    invalid.release_date = Some(PartialDate::Day {
        year: 1900,
        month: 2,
        day: 29,
    });
    assert_eq!(
        store::save(&mut conn, Some(&saved.id), invalid),
        Err(CatalogError::InvalidField("release_date"))
    );
    assert_eq!(store::get(&mut conn, &saved.id).unwrap(), saved);

    let mut invalid = input("Book", book());
    invalid.release_state = Some(ReleaseState::Ongoing);
    assert_eq!(
        store::save(&mut conn, None, invalid),
        Err(CatalogError::InvalidField("release_state"))
    );

    let mut invalid = input("Manga", manga());
    let MediaDetails::Manga { format, .. } = &mut invalid.details else {
        unreachable!()
    };
    *format = MangaFormat::OneShot;
    assert_eq!(
        store::save(&mut conn, None, invalid),
        Err(CatalogError::InvalidField("chapters_count"))
    );

    let mut invalid = input("Comics", comics());
    let MediaDetails::Comics { format, .. } = &mut invalid.details else {
        unreachable!()
    };
    *format = ComicsFormat::StandaloneAlbum;
    assert_eq!(
        store::save(&mut conn, None, invalid),
        Err(CatalogError::InvalidField("volume_count"))
    );
}

#[test]
fn validates_each_numeric_field_without_removing_published_zero_counts() {
    let db = Database::new();
    let mut conn = db.open();
    let film = |duration| MediaDetails::Film {
        directors: Vec::new(),
        duration,
    };
    let mut invalid_book = book();
    let MediaDetails::Book { page_count, .. } = &mut invalid_book else {
        unreachable!()
    };
    *page_count = Some(0);
    let series = |seasons_count, episodes_count, episode_duration| MediaDetails::Series {
        creators: Vec::new(),
        seasons_count,
        episodes_count,
        episode_duration,
    };
    let manga = |chapters_count, volume_count| MediaDetails::Manga {
        format: MangaFormat::Series,
        authors: Vec::new(),
        illustrators: Vec::new(),
        chapters_count,
        volume_count,
        demographic: None,
    };
    let comics = |volume_count| MediaDetails::Comics {
        format: ComicsFormat::Series,
        writers: Vec::new(),
        illustrators: Vec::new(),
        colorists: Vec::new(),
        volume_count,
        publisher: None,
    };
    for (field, valid, invalid) in [
        ("page_count", book(), invalid_book),
        ("duration", film(Some(1)), film(Some(0))),
        (
            "seasons_count",
            series(Some(0), None, None),
            series(Some(-1), None, None),
        ),
        (
            "episodes_count",
            series(None, Some(0), None),
            series(None, Some(-1), None),
        ),
        (
            "episode_duration",
            series(None, None, None),
            series(None, None, Some(EpisodeDuration::Minutes { minutes: 0 })),
        ),
        (
            "chapters_count",
            manga(Some(0), None),
            manga(Some(-1), None),
        ),
        ("volume_count", manga(None, Some(0)), manga(None, Some(-1))),
        ("volume_count", comics(Some(0)), comics(Some(-1))),
    ] {
        let valid = store::save(&mut conn, None, input("Fixture", valid)).unwrap();
        let invalid = input("Invalid", invalid);
        assert_eq!(
            store::save(&mut conn, None, invalid.clone()),
            Err(CatalogError::InvalidField(field))
        );
        assert_eq!(
            store::save(&mut conn, Some(&valid.id), invalid),
            Err(CatalogError::InvalidField(field))
        );
        assert_eq!(store::get(&mut conn, &valid.id).unwrap(), valid);
        store::delete(&mut conn, &valid.id).unwrap();
    }
}

#[test]
fn rejects_blank_and_duplicate_contributors_and_accepts_one_hundred_per_role() {
    let db = Database::new();
    let mut conn = db.open();
    let book_with = |authors| MediaDetails::Book {
        authors,
        edition: Some("\u{00a0}".into()),
        page_count: None,
    };
    for authors in [
        names(&["A", " \u{00a0}"]),
        names(&["A\u{00a0}Café", " a Cafe\u{0301} "]),
        names(&["A\0"]),
        vec!["x".repeat(256)],
        (0..101).map(|i| format!("Name {i}")).collect(),
    ] {
        let data = input("Book", book_with(authors));
        assert_eq!(
            store::save(&mut conn, None, data),
            Err(CatalogError::InvalidField("authors"))
        );
    }

    let authors: Vec<_> = names(&["Café", "Cafe"])
        .into_iter()
        .chain((0..98).rev().map(|i| format!("Name {i}")))
        .collect();
    let mut data = input("Book", book_with(authors.clone()));
    data.original_title = Some(" \t".into());
    data.description = Some(" \n".into());
    let saved = store::save(&mut conn, None, data).unwrap();
    assert_eq!(saved.input.original_title, None);
    assert_eq!(saved.input.description, None);
    assert_eq!(
        saved.input.details,
        MediaDetails::Book {
            authors,
            edition: None,
            page_count: None,
        }
    );
}

#[test]
fn saves_identical_metadata_with_distinct_uuids_and_keeps_type_immutable() {
    let db = Database::new();
    let mut conn = db.open();
    for release_date in [None, date("2024-06")] {
        let mut data = input("  LE\u{a0}CAFÉ ", book());
        data.original_title = Some(data.title.clone());
        data.release_date = release_date;
        let first = store::save(&mut conn, None, data.clone()).unwrap();
        let second = store::save(&mut conn, None, data).unwrap();
        assert_ne!(first.id, second.id);
        assert_eq!(first.input, second.input);

        let mut replacement = first.input.clone();
        replacement.genres = names(&["COMEDY", "COMEDY"]);
        let edited = store::save(&mut conn, Some(&first.id), replacement).unwrap();
        assert_eq!(edited.id, first.id);
        assert_eq!(edited.created_at, first.created_at);
        assert_eq!(edited.input.genres, ["COMEDY"]);
        let mut changed_type = edited.input;
        changed_type.details = anime();
        assert_eq!(
            store::save(&mut conn, Some(&first.id), changed_type),
            Err(CatalogError::ImmutableType)
        );
    }
}

#[test]
fn filters_both_literal_titles_type_status_genre_and_pages_in_primary_title_order() {
    let db = Database::new();
    let mut conn = db.open();
    let mut first = input("A%_", book());
    first.original_title = Some("Same %_".into());
    let first = store::save(&mut conn, None, first).unwrap();
    let mut tie = input("A%_", book());
    tie.release_date = date("2024-01-02");
    let tie = store::save(&mut conn, None, tie).unwrap();
    let mut alternate = input("XYZ", book());
    alternate.original_title = Some("Prefix %_".into());
    let alternate = store::save(&mut conn, None, alternate).unwrap();
    store::save(&mut conn, None, input("AXY", book())).unwrap();
    let mut missing = input("AA%_", book());
    missing.release_state = None;
    let missing = store::save(&mut conn, None, missing).unwrap();
    let mut no_genre = input("AAA%_", book());
    no_genre.genres.clear();
    store::save(&mut conn, None, no_genre).unwrap();
    store::save(&mut conn, None, input("AAAA%_", anime())).unwrap();

    let mut expected = [first, tie, alternate];
    expected[..2].sort_by(|left, right| left.id.cmp(&right.id));
    for (index, item) in expected.into_iter().enumerate() {
        let page = store::list(
            &mut conn,
            CatalogQuery {
                title: Some(" %_ ".into()),
                media_type: Some(MediaType::Book),
                release_state: Some(ReleaseState::Complete),
                genre: Some("SCI-FI".into()),
                saga_id: None,
                exclude_saga_id: None,
                page: u32::try_from(index).unwrap(),
                size: 1,
                ..query()
            },
        )
        .unwrap();
        assert_eq!(page.total, 3);
        assert_eq!(page.items, [item]);
    }
    let missing_page = store::list(
        &mut conn,
        CatalogQuery {
            missing_release_state: true,
            ..query()
        },
    )
    .unwrap();
    assert_eq!(missing_page.total, 1);
    assert_eq!(missing_page.items, [missing]);
    assert_eq!(
        store::list(
            &mut conn,
            CatalogQuery {
                page: u32::MAX,
                size: u32::MAX,
                ..query()
            }
        ),
        Err(CatalogError::InvalidField("pagination"))
    );
}

#[test]
fn rolls_back_metadata_genres_and_contributors_when_replacing_contributors_fails() {
    let db = Database::new();
    let mut conn = db.open();
    let item = store::save(&mut conn, None, input("Original", book())).unwrap();
    conn.execute_batch("CREATE TEMP TRIGGER fail_contributor BEFORE INSERT ON media_contributor WHEN NEW.name = 'Rejected' BEGIN SELECT RAISE(ABORT, 'fixture'); END;").unwrap();
    let mut replacement = item.input.clone();
    replacement.title = "Updated".into();
    replacement.genres = names(&["COMEDY", "FAMILY"]);
    let MediaDetails::Book { authors, .. } = &mut replacement.details else {
        unreachable!()
    };
    *authors = names(&["New name", "Rejected"]);
    assert!(store::save(&mut conn, Some(&item.id), replacement).is_err());
    assert_eq!(store::get(&mut conn, &item.id).unwrap(), item);
}

#[test]
fn sqlite_rejects_invalid_calendar_values_numeric_fields_and_contributor_roles() {
    let db = Database::new();
    let mut conn = db.open();
    let item = store::save(&mut conn, None, input("Book", book())).unwrap();
    for sql in [
        "UPDATE media SET duration = 1",
        "UPDATE media SET page_count = 0",
        "UPDATE media SET page_count = 2147483648",
        "UPDATE media SET page_count = 'not a number'",
        "UPDATE media SET media_type = 'MANGA'",
        "UPDATE media SET publication_format = 'SERIES'",
        "UPDATE media SET release_date = '0000'",
        "UPDATE media SET release_date = '2024-13'",
        "UPDATE media SET release_date = '1900-02-29'",
        "UPDATE media SET end_date = '2024-02-29'",
        "INSERT INTO media_genre (media_id, genre_code) SELECT id, 'Sci-fi' FROM media",
        "INSERT INTO media_contributor SELECT id, 'BOOK', 'creators', 2, 'Name', 'name' FROM media",
        "INSERT INTO media_contributor SELECT id, 'SERIES', 'creators', 2, 'Name', 'name' FROM media",
        "INSERT INTO media_contributor SELECT media_id, media_type, role, 2, name, normalized_name FROM media_contributor WHERE position = 0",
        "UPDATE media SET id = zeroblob(16)",
    ] {
        assert!(conn.execute_batch(sql).is_err(), "{sql}");
    }
    let mut invalid = item.input;
    invalid.genres = names(&["Sci-fi"]);
    assert_eq!(
        store::save(&mut conn, Some(&item.id), invalid),
        Err(CatalogError::InvalidField("genres"))
    );
    assert_eq!(
        store::save(&mut conn, None, input(&"𐐀".repeat(256), book())),
        Err(CatalogError::InvalidField("title"))
    );
    assert!(store::save(&mut conn, None, input(&"𐐀".repeat(255), book())).is_ok());
}

#[test]
fn publication_eligibility_matrix() {
    use ReleaseState::*;
    let mut one_shot = manga();
    if let MediaDetails::Manga {
        format,
        chapters_count,
        volume_count,
        ..
    } = &mut one_shot
    {
        *format = MangaFormat::OneShot;
        *chapters_count = None;
        *volume_count = None;
    }
    let mut album = comics();
    if let MediaDetails::Comics {
        format,
        volume_count,
        ..
    } = &mut album
    {
        *format = ComicsFormat::StandaloneAlbum;
        *volume_count = None;
    }
    for (details, serial) in [
        (book(), false),
        (
            MediaDetails::Film {
                directors: vec![],
                duration: None,
            },
            false,
        ),
        (series(), true),
        (anime(), true),
        (manga(), true),
        (one_shot, false),
        (comics(), true),
        (album, false),
    ] {
        for (state, needs_serial, permits_end) in [
            (None, false, true),
            (Some(Upcoming), false, false),
            (Some(Ongoing), true, false),
            (Some(Hiatus), true, false),
            (Some(Complete), false, true),
            (Some(Canceled), false, true),
        ] {
            for end in [None, date("2025")] {
                let mut data = input("Matrix", details.clone());
                data.release_state = state;
                data.end_date = end;
                data.release_date = date("2025-12-31");
                let expected = if needs_serial && !serial {
                    Err(CatalogError::InvalidField("release_state"))
                } else if end.is_some() && !(serial && permits_end) {
                    Err(CatalogError::InvalidField("end_date"))
                } else {
                    Ok(())
                };
                assert_eq!(
                    validation::normalize_input(&mut data).map(|_| ()),
                    expected,
                    "{data:?}"
                );
            }
        }
    }
    let mut data = input("Chronology", series());
    data.release_date = date("2025-03-01");
    data.end_date = date("2025-02");
    assert_eq!(
        validation::normalize_input(&mut data),
        Err(CatalogError::InvalidField("end_date"))
    );
    data.end_date = data.release_date;
    validation::normalize_input(&mut data).unwrap();
}
