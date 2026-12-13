use std::{fs, path::PathBuf};

use rusqlite::Connection;
use uuid::Uuid;

use super::*;

struct Database(PathBuf);

impl Database {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("vault-catalog-{}", Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn open(&self) -> Connection {
        crate::profiles::schema::open(&self.0.join("catalog.sqlite3")).unwrap()
    }
}

impl Drop for Database {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn text(value: &str) -> Option<String> {
    Some(value.into())
}

fn book() -> MediaDetails {
    MediaDetails::Book {
        author: text("Octavia Butler"),
        edition: text("Second"),
        page_count: Some(i32::MAX),
    }
}

fn input(title: &str, details: MediaDetails) -> MediaInput {
    MediaInput {
        title: title.into(),
        description: text("Description"),
        release_date: None,
        end_date: None,
        release_state: ReleaseState::Complete,
        genres: vec!["SCI-FI".into(), "SLICE OF LIFE".into()],
        details,
    }
}

fn query() -> CatalogQuery {
    CatalogQuery {
        title: None,
        media_type: None,
        release_state: None,
        genre: None,
        page: 0,
        size: 10,
    }
}

#[test]
fn round_trips_full_metadata_for_all_six_types_after_reopening() {
    let db = Database::new();
    let mut conn = db.open();
    let mut saved = Vec::new();
    for (index, details) in [
        book(),
        MediaDetails::Film {
            director: text("Director"),
            duration: Some(i32::MAX),
            box_office: text("1.005"),
            budget: text("-0.00"),
            saga: text("Saga"),
        },
        MediaDetails::Series {
            seasons_count: Some(0),
            episodes_count: Some(i32::MAX),
            showrunner: text("Showrunner"),
            network: text("Network"),
            episode_format: Some(EpisodeFormat::VariableLength),
        },
        MediaDetails::Anime {
            studio: text("Studio"),
            episodes_count: Some(20),
            adapted_from: Some(AdaptedFrom::AnimeOriginal),
        },
        MediaDetails::Manga {
            mangaka: text("Mangaka"),
            illustrator: text("Illustrator"),
            chapters_count: Some(19),
            volume_count: Some(2),
            demographic: Some(Demographic::Josei),
        },
        MediaDetails::Comics {
            scenarist: text("Scenarist"),
            volume_count: Some(13),
            illustrator: text("Illustrator"),
            colorist: text("Colorist"),
            publisher: text("Publisher"),
        },
    ]
    .into_iter()
    .enumerate()
    {
        let mut data = input(&format!("Fixture {index}"), details);
        data.release_date = text("2000-02-29");
        data.end_date = text("1900-02-28");
        let media = store::save(&mut conn, None, data.clone()).unwrap();
        if let MediaDetails::Film {
            box_office, budget, ..
        } = &mut data.details
        {
            *box_office = text("1.01");
            *budget = text("0.00");
        }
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
    assert_eq!(
        conn.query_row("SELECT count(*) FROM media_genre", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        conn.query_row("SELECT count(*) FROM genre", [], |row| row.get::<_, i64>(0))
            .unwrap(),
        30
    );
}

#[test]
fn rejects_negative_metadata_by_field_without_changing_existing_works() {
    let db = Database::new();
    let mut conn = db.open();
    let film = |duration, box_office, budget| MediaDetails::Film {
        director: None,
        duration,
        box_office,
        budget,
        saga: None,
    };
    let series = |seasons_count, episodes_count| MediaDetails::Series {
        seasons_count,
        episodes_count,
        showrunner: None,
        network: None,
        episode_format: None,
    };
    let manga = |chapters_count, volume_count| MediaDetails::Manga {
        mangaka: None,
        illustrator: None,
        chapters_count,
        volume_count,
        demographic: None,
    };
    for (field, valid, invalid) in [
        (
            "page_count",
            book(),
            MediaDetails::Book {
                author: None,
                edition: None,
                page_count: Some(-1),
            },
        ),
        (
            "duration",
            film(Some(0), None, None),
            film(Some(i32::MIN), None, None),
        ),
        (
            "box_office",
            film(None, text("9999999999999.994"), None),
            film(None, text("-0.0001"), None),
        ),
        (
            "budget",
            film(None, None, text("0")),
            film(None, None, text("-1.005")),
        ),
        (
            "seasons_count",
            series(Some(0), None),
            series(Some(-1), None),
        ),
        (
            "episodes_count",
            series(None, Some(0)),
            series(None, Some(-1)),
        ),
        (
            "episodes_count",
            MediaDetails::Anime {
                studio: None,
                episodes_count: Some(0),
                adapted_from: None,
            },
            MediaDetails::Anime {
                studio: None,
                episodes_count: Some(-1),
                adapted_from: None,
            },
        ),
        (
            "chapters_count",
            manga(Some(0), None),
            manga(Some(-1), None),
        ),
        ("volume_count", manga(None, Some(0)), manga(None, Some(-1))),
        (
            "volume_count",
            MediaDetails::Comics {
                scenarist: None,
                volume_count: Some(0),
                illustrator: None,
                colorist: None,
                publisher: None,
            },
            MediaDetails::Comics {
                scenarist: None,
                volume_count: Some(-1),
                illustrator: None,
                colorist: None,
                publisher: None,
            },
        ),
    ] {
        let valid = store::save(&mut conn, None, input("Fixture", valid)).unwrap();
        let invalid = input("Invalid", invalid);
        assert_eq!(
            store::save(&mut conn, None, invalid.clone()),
            Err(CatalogError::InvalidField(field)),
        );
        assert_eq!(
            store::save(&mut conn, Some(&valid.id), invalid),
            Err(CatalogError::InvalidField(field)),
        );
        assert!(
            conn.execute_batch(&format!("UPDATE media SET {field} = -1"))
                .is_err(),
            "{field} accepted a negative value in SQLite"
        );
        assert_eq!(store::get(&mut conn, &valid.id).unwrap(), valid);
        assert_eq!(store::list(&mut conn, query()).unwrap().total, 1);
        store::delete(&mut conn, &valid.id).unwrap();
    }
}

#[test]
fn enforces_dated_and_undated_identity_and_replaces_genres_atomically() {
    let db = Database::new();
    let mut conn = db.open();
    let first = store::save(&mut conn, None, input("  LE\u{a0}CAFÉ ", book())).unwrap();
    let mut duplicate = input("Le Cafe\u{301}", book());
    assert_eq!(
        store::save(&mut conn, None, duplicate.clone()),
        Err(CatalogError::DuplicateMedia)
    );
    duplicate.release_date = text("2024-06-12");
    let second = store::save(&mut conn, None, duplicate.clone()).unwrap();
    assert_eq!(
        store::save(&mut conn, None, duplicate.clone()),
        Err(CatalogError::DuplicateMedia)
    );
    duplicate.release_date = text("2024-06-13");
    assert!(store::save(&mut conn, None, duplicate).is_ok());
    let mut replacement = first.input.clone();
    replacement.release_date = second.input.release_date.clone();
    replacement.genres = vec!["COMEDY".into()];
    assert_eq!(
        store::save(&mut conn, Some(&first.id), replacement.clone()),
        Err(CatalogError::DuplicateMedia)
    );
    assert_eq!(store::get(&mut conn, &first.id).unwrap(), first);
    replacement.release_date = None;
    replacement.title = "New title".into();
    replacement.genres = vec!["COMEDY".into(), "COMEDY".into()];
    replacement.description = None;
    let edited = store::save(&mut conn, Some(&first.id), replacement).unwrap();
    assert_eq!(edited.id, first.id);
    assert_eq!(edited.created_at, first.created_at);
    assert_eq!(edited.input.genres, ["COMEDY"]);
    assert_eq!(edited.input.description, None);
    let mut changed_type = edited.input.clone();
    changed_type.details = MediaDetails::Anime {
        studio: None,
        episodes_count: None,
        adapted_from: None,
    };
    assert_eq!(
        store::save(&mut conn, Some(&first.id), changed_type.clone()),
        Err(CatalogError::ImmutableType)
    );
    assert!(store::save(&mut conn, None, changed_type).is_ok());
}

#[test]
fn filters_literal_title_type_status_genre_and_pages_in_binary_order() {
    let db = Database::new();
    let mut conn = db.open();
    let first = store::save(&mut conn, None, input("A%_", book())).unwrap();
    let mut dated = input("A%_", book());
    dated.release_date = text("2024-01-02");
    let dated = store::save(&mut conn, None, dated).unwrap();
    store::save(&mut conn, None, input("AXY", book())).unwrap();
    let mut upcoming = input("AA%_", book());
    upcoming.release_state = ReleaseState::Upcoming;
    store::save(&mut conn, None, upcoming).unwrap();
    let mut no_genre = input("AAA%_", book());
    no_genre.genres.clear();
    store::save(&mut conn, None, no_genre).unwrap();
    store::save(
        &mut conn,
        None,
        input(
            "AAAA%_",
            MediaDetails::Anime {
                studio: None,
                episodes_count: None,
                adapted_from: None,
            },
        ),
    )
    .unwrap();
    let mut expected = [first, dated];
    expected.sort_by(|left, right| left.id.cmp(&right.id));
    for (index, item) in expected.into_iter().enumerate() {
        let page = store::list(
            &mut conn,
            CatalogQuery {
                title: text(" %_ "),
                media_type: Some(MediaType::Book),
                release_state: Some(ReleaseState::Complete),
                genre: text("SCI-FI"),
                page: index as u32,
                size: 1,
            },
        )
        .unwrap();
        assert_eq!(page.total, 2);
        assert_eq!(page.items, [item]);
    }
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
fn rolls_back_metadata_and_genres_when_association_write_fails() {
    let db = Database::new();
    let mut conn = db.open();
    let item = store::save(&mut conn, None, input("Original", book())).unwrap();
    conn.execute_batch("CREATE TEMP TRIGGER fail_genre BEFORE INSERT ON media_genre WHEN NEW.genre_code = 'FAMILY' BEGIN SELECT RAISE(ABORT, 'fixture'); END;").unwrap();
    let mut replacement = item.input.clone();
    replacement.title = "Updated".into();
    replacement.genres = vec!["COMEDY".into(), "FAMILY".into()];
    assert!(store::save(&mut conn, Some(&item.id), replacement).is_err());
    assert_eq!(store::get(&mut conn, &item.id).unwrap(), item);
}

#[test]
fn sqlite_rejects_foreign_genres_out_of_range_fields_and_wrong_subtype() {
    let db = Database::new();
    let mut conn = db.open();
    let item = store::save(&mut conn, None, input("Book", book())).unwrap();
    for sql in [
        "UPDATE media SET duration = 0",
        "UPDATE media SET page_count = 2147483648",
        "UPDATE media SET page_count = 'not a number'",
        "UPDATE media SET media_type = 'MANGA'",
        "INSERT INTO media_genre (media_id, genre_code) SELECT id, 'Sci-fi' FROM media",
        "UPDATE media SET id = zeroblob(16)",
    ] {
        assert!(conn.execute_batch(sql).is_err(), "{sql}");
    }
    let mut data = item.input;
    data.genres = vec!["Sci-fi".into()];
    assert_eq!(
        store::save(&mut conn, Some(&item.id), data),
        Err(CatalogError::InvalidField("genres"))
    );
    assert_eq!(
        store::save(&mut conn, None, input(&"𐐀".repeat(256), book())),
        Err(CatalogError::InvalidField("title"))
    );
    assert!(store::save(&mut conn, None, input(&"𐐀".repeat(255), book())).is_ok());
}
