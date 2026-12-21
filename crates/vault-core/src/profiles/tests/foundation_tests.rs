use super::*;
use crate::profiles::foundation::{SortCriterion, SortDirection};

fn run<T>(
    profiles: &Profiles,
    job: impl FnOnce(oneshot::Sender<Result<T, FoundationError>>) -> Job,
) -> Result<T, FoundationError> {
    let (reply, result) = oneshot::channel();
    profiles.admit(job(reply))?;
    result.blocking_recv().unwrap()
}

#[test]
fn personal_changes_enforce_active_profile_and_library_lifecycle() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let media = catalog_job(&profiles, |reply| {
        Job::CreateAndAddToLibrary(
            Box::new(work("Shared work", "BOOK")),
            a.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap()
    .media;
    let connection = database.inspect();
    let entry = connection
        .query_row("SELECT id FROM library_entry", [], |row| row.get(0))
        .map(Uuid::from_bytes)
        .unwrap();
    let collection = Uuid::new_v4();
    let change = |context: &ProfileContext, change| {
        run(&profiles, |reply| {
            Job::ChangePersonal(context.clone(), change, reply)
        })
    };
    change(
        &a,
        PersonalChange::CreateCollection {
            id: collection,
            name: "À  revoir".into(),
        },
    )
    .unwrap();
    assert!(
        change(
            &a,
            PersonalChange::CreateCollection {
                id: Uuid::new_v4(),
                name: "à REVOIR".into(),
            }
        )
        .is_err()
    );
    change(
        &a,
        PersonalChange::CreateCollection {
            id: Uuid::new_v4(),
            name: "A revoir".into(),
        },
    )
    .unwrap();
    change(
        &a,
        PersonalChange::RenameCollection {
            collection,
            name: "À relire".into(),
        },
    )
    .unwrap();
    change(
        &a,
        PersonalChange::SetMembership {
            collection,
            entry,
            included: true,
        },
    )
    .unwrap();
    for comment in [Some("a\0b".into()), Some("🍿".repeat(4001))] {
        assert!(matches!(
            change(&a, PersonalChange::SetComment { entry, comment }),
            Err(FoundationError::Invalid)
        ));
    }
    change(
        &a,
        PersonalChange::SetComment {
            entry,
            comment: Some(" \n\t".into()),
        },
    )
    .unwrap();
    assert_eq!(
        connection
            .query_row("SELECT personal_comment FROM library_entry", [], |r| r
                .get::<_, Option<
                String,
            >>(
                0
            ))
            .unwrap(),
        None
    );
    let note = format!("{}\n{}", "🍿".repeat(3998), "é");
    change(
        &a,
        PersonalChange::SetComment {
            entry,
            comment: Some(note.clone()),
        },
    )
    .unwrap();
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    let foreign_comment = || PersonalChange::SetComment {
        entry,
        comment: Some("Other profile".into()),
    };
    assert!(matches!(
        change(&a, foreign_comment()),
        Err(FoundationError::Profile(ProfileError::StaleContext))
    ));
    assert!(matches!(
        change(&b, foreign_comment()),
        Err(FoundationError::Missing)
    ));
    let b_collection = Uuid::new_v4();
    change(
        &b,
        PersonalChange::CreateCollection {
            id: b_collection,
            name: "À relire".into(),
        },
    )
    .unwrap();
    assert!(matches!(
        change(
            &b,
            PersonalChange::SetMembership {
                collection: b_collection,
                entry,
                included: true
            }
        ),
        Err(FoundationError::Missing)
    ));
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let b_id = Uuid::parse_str(&b.profile_id).unwrap();
    assert!(connection.execute(
        "INSERT INTO collection_member (profile_id, collection_id, entry_id) VALUES (?1, ?2, ?3)",
        (b_id.as_bytes().as_slice(), b_collection.as_bytes().as_slice(), entry.as_bytes().as_slice()),
    ).is_err());
    assert_eq!(
        connection
            .query_row("SELECT personal_comment FROM library_entry", [], |r| r
                .get::<_, String>(
                0
            ))
            .unwrap(),
        note
    );
    let a = select(&profiles, &a, Some(b)).unwrap().active.unwrap();
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(media.id.clone(), a.clone(), reply)
    })
    .unwrap();
    catalog_job(&profiles, |reply| {
        Job::AddToLibrary(media.id.clone(), a.clone(), reply)
    })
    .unwrap();
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM collection_member", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        connection
            .query_row("SELECT personal_comment FROM library_entry", [], |r| r
                .get::<_, Option<
                String,
            >>(
                0
            ))
            .unwrap(),
        None
    );
    change(&a, PersonalChange::DeleteCollection { collection }).unwrap();
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM personal_collection", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        2
    );
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM library_entry", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        1
    );
}

#[test]
fn saga_reordering_rolls_back_and_deletions_only_cascade_memberships() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let add_work = |name, kind| {
        let media = catalog_job(&profiles, |reply| {
            Job::SaveMedia(
                None,
                Box::new(work(name, kind)),
                CoverChange::Keep,
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .unwrap();
        Uuid::parse_str(&media.id).unwrap()
    };
    let book = add_work("Book", "BOOK");
    let film = add_work("Film", "FILM");
    let first = Uuid::new_v4();
    let second = Uuid::new_v4();
    let change = |change| run(&profiles, |reply| Job::ChangeSaga(change, reply));
    for id in [first, second] {
        change(SagaChange::Create {
            id,
            name: "Saga".into(),
        })
        .unwrap();
        change(SagaChange::AppendMembers {
            saga: id,
            works: vec![book, film, book],
        })
        .unwrap();
    }
    change(SagaChange::ReplaceMembers {
        saga: first,
        works: vec![film, book],
    })
    .unwrap();
    for invalid in [vec![book, book], vec![book, Uuid::new_v4()]] {
        assert!(
            change(SagaChange::ReplaceMembers {
                saga: first,
                works: invalid
            })
            .is_err()
        );
    }
    let connection = database.inspect();
    for (saga, expected) in [(first, film), (second, book)] {
        assert_eq!(
            connection
                .query_row(
                    "SELECT media_id FROM saga_member WHERE saga_id = ?1 ORDER BY position LIMIT 1",
                    [saga.as_bytes().as_slice()],
                    |row| row.get(0),
                )
                .map(Uuid::from_bytes)
                .unwrap(),
            expected
        );
    }
    let matching = run(&profiles, |reply| {
        Job::ListSagas(Some(book), Some(" SAGA ".into()), reply)
    })
    .unwrap();
    assert_eq!(matching.len(), 2);
    assert!(matching.iter().all(|saga| saga.work_count == 2));
    change(SagaChange::Rename {
        saga: first,
        name: " Renamed ".into(),
    })
    .unwrap();
    let detail = catalog_job(&profiles, |reply| Job::ReadSaga(first, reply)).unwrap();
    assert_eq!(detail.saga.name, "Renamed");
    assert_eq!(
        detail
            .works
            .iter()
            .map(|work| work.id.as_str())
            .collect::<Vec<_>>(),
        [film.to_string(), book.to_string()],
    );
    let page = catalog_job(&profiles, |reply| {
        Job::ListCatalog(
            CatalogQuery {
                saga_id: Some(first.to_string()),
                page: 1,
                size: 1,
                ..library_query().into()
            },
            reply,
        )
    })
    .unwrap();
    assert_eq!(page.total, 2);
    assert_eq!(page.items[0].id, film.to_string());
    change(SagaChange::Delete { saga: first }).unwrap();
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM media", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
    for id in [film, book] {
        catalog_job(&profiles, |reply| Job::DeleteMedia(id.to_string(), reply)).unwrap();
    }
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM saga_member", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        connection
            .query_row("SELECT count(*) FROM saga", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
}

#[test]
fn shared_saga_filter_respects_profile_libraries_sort_and_tracking() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let first = create(&profiles, "First profile", None)
        .unwrap()
        .active
        .unwrap();
    let saga = Uuid::new_v4();
    run(&profiles, |reply| {
        Job::ChangeSaga(
            SagaChange::Create {
                id: saga,
                name: "Shared".into(),
            },
            reply,
        )
    })
    .unwrap();
    let mut ids = Vec::new();
    for (title, kind) in [("A Chronicle", "BOOK"), ("Z Chronicle", "FILM")] {
        let result = catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(
                Box::new(work(title, kind)),
                first.clone(),
                None,
                WorkSagaChanges {
                    add: vec![saga],
                    ..WorkSagaChanges::default()
                },
                reply,
            )
        })
        .unwrap();
        ids.push(result.media.id);
    }
    let _ = catalog_job(&profiles, |reply| {
        Job::CreateAndAddToLibrary(
            Box::new(work("ZZ Chronicle", "FILM")),
            first.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    run(&profiles, |reply| {
        Job::ChangePersonal(
            first.clone(),
            PersonalChange::ReplaceSort {
                scope: SortScope::Library,
                keys: vec![SortKey {
                    criterion: SortCriterion::Title,
                    direction: SortDirection::Descending,
                }],
            },
            reply,
        )
    })
    .unwrap();
    let query = LibraryQuery {
        title: Some("Chronicle".into()),
        saga_id: Some(saga.to_string()),
        size: 1,
        ..library_query()
    };
    let page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(query.clone(), first.clone(), reply)
    })
    .unwrap();
    assert_eq!(page.total, 2);
    assert_eq!(page.items[0].id, ids[1]);
    let next = catalog_job(&profiles, |reply| {
        Job::ListLibrary(
            LibraryQuery {
                page: 1,
                ..query.clone()
            },
            first.clone(),
            reply,
        )
    })
    .unwrap();
    assert_eq!(next.items[0].id, ids[0]);
    let filtered = LibraryQuery {
        media_type: Some(MediaType::Book),
        status: Some(ConsumptionStatus::ToConsume),
        page: 2,
        ..query.clone()
    };
    for direction in [SortDirection::Ascending, SortDirection::Descending] {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                first.clone(),
                PersonalChange::ReplaceSort {
                    scope: SortScope::Library,
                    keys: vec![SortKey {
                        criterion: SortCriterion::Title,
                        direction,
                    }],
                },
                reply,
            )
        })
        .unwrap();
        assert_eq!(
            catalog_job(&profiles, |reply| Job::PickLibrary(
                filtered.clone(),
                first.clone(),
                reply
            ))
            .unwrap(),
            Some(ids[0].clone())
        );
    }
    let second = create(&profiles, "Second profile", Some(first.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(matches!(
        catalog_job(&profiles, |reply| Job::PickLibrary(
            filtered.clone(),
            first,
            reply
        )),
        Err(CatalogError::Storage(ProfileError::StaleContext))
    ));
    assert_eq!(
        catalog_job(&profiles, |reply| Job::PickLibrary(
            filtered.clone(),
            second.clone(),
            reply
        ))
        .unwrap(),
        None
    );
    assert_eq!(
        catalog_job(&profiles, |reply| Job::PickCatalog(
            filtered.clone().into(),
            reply
        ))
        .unwrap(),
        Some(ids[0].clone())
    );
    let _ = catalog_job(&profiles, |reply| {
        Job::AddToLibrary(ids[0].clone(), second.clone(), reply)
    })
    .unwrap();
    let page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(query, second.clone(), reply)
    })
    .unwrap();
    assert_eq!(page.total, 1);
    assert_eq!(page.items[0].id, ids[0]);
    let catalog = catalog_job(&profiles, |reply| {
        Job::ListCatalog(
            CatalogQuery {
                saga_id: Some(saga.to_string()),
                ..library_query().into()
            },
            reply,
        )
    })
    .unwrap();
    assert_eq!(catalog.total, 2);

    run(&profiles, |reply| {
        Job::ChangeSaga(
            SagaChange::RemoveMember {
                saga,
                work: Uuid::parse_str(&ids[0]).unwrap(),
            },
            reply,
        )
    })
    .unwrap();
    run(&profiles, |reply| {
        Job::ChangeSaga(SagaChange::Delete { saga }, reply)
    })
    .unwrap();
    let page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(library_query(), second, reply)
    })
    .unwrap();
    assert_eq!(page.total, 1);
    assert_eq!(
        page.items[0].my_tracking.as_ref().unwrap().status,
        ConsumptionStatus::ToConsume
    );
    assert_eq!(
        database
            .inspect()
            .query_row("SELECT count(*) FROM library_entry", [], |row| row
                .get::<_, i64>(0))
            .unwrap(),
        4
    );
}

#[test]
fn sort_replacement_is_scoped_validated_and_persistent() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let title = SortKey {
        criterion: SortCriterion::Title,
        direction: SortDirection::Descending,
    };
    let personal = SortKey {
        criterion: SortCriterion::PersonalRating,
        direction: SortDirection::Ascending,
    };
    let replace = |scope, keys| {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                a.clone(),
                PersonalChange::ReplaceSort { scope, keys },
                reply,
            )
        })
    };
    replace(SortScope::Catalog, vec![title]).unwrap();
    replace(SortScope::Library, vec![personal, title]).unwrap();
    for keys in [vec![title, title], vec![personal]] {
        assert!(matches!(
            replace(SortScope::Catalog, keys),
            Err(FoundationError::Invalid)
        ));
    }
    assert_eq!(
        run(&profiles, |reply| Job::ReadSort(
            a.clone(),
            SortScope::Catalog,
            reply
        ))
        .unwrap(),
        [title]
    );
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(
        run(&profiles, |reply| Job::ReadSort(
            b.clone(),
            SortScope::Library,
            reply
        ))
        .unwrap()
        .is_empty()
    );
    select(&profiles, &a, Some(b)).unwrap();
    drop(profiles);
    let profiles = database.start().unwrap();
    let active = request(&profiles, Request::Get).unwrap().active.unwrap();
    assert_eq!(
        run(&profiles, |reply| Job::ReadSort(
            active.clone(),
            SortScope::Library,
            reply
        ))
        .unwrap(),
        [personal, title]
    );
    run(&profiles, |reply| {
        Job::ChangePersonal(
            active.clone(),
            PersonalChange::ReplaceSort {
                scope: SortScope::Library,
                keys: vec![],
            },
            reply,
        )
    })
    .unwrap();
    assert!(
        run(&profiles, |reply| Job::ReadSort(
            active.clone(),
            SortScope::Library,
            reply
        ))
        .unwrap()
        .is_empty()
    );
    assert_eq!(
        run(&profiles, |reply| Job::ReadSort(
            active,
            SortScope::Catalog,
            reply
        ))
        .unwrap(),
        [title]
    );
}

#[test]
fn advanced_ordering_filters_before_pagination_and_keeps_scope_and_profile_preferences() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    for (title, date, pages, author) in [
        (
            "Match A",
            serde_json::json!({"precision":"year","year":2024}),
            Some(300),
            "Zulu",
        ),
        (
            "Match B",
            serde_json::json!({"precision":"day","year":2024,"month":2,"day":3}),
            Some(100),
            "Bravo",
        ),
        (
            "Match C",
            serde_json::json!({"precision":"month","year":2024,"month":2}),
            Some(100),
            "Alpha",
        ),
        ("Match D", serde_json::Value::Null, None, "Bravo"),
        (
            "Unrelated",
            serde_json::json!({"precision":"year","year":2022}),
            Some(1),
            "Alpha",
        ),
    ] {
        let input: MediaInput = serde_json::from_value(serde_json::json!({
            "title": title, "release_date": date,
            "details": { "media_type": "BOOK", "page_count": pages, "authors": [author, "Second"] },
        }))
        .unwrap();
        catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(
                Box::new(input),
                a.clone(),
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .unwrap();
    }
    let choice = |criterion, direction| SortKey {
        criterion,
        direction,
    };
    let ascending = SortDirection::Ascending;
    let descending = SortDirection::Descending;
    let replace = |scope, keys| {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                a.clone(),
                PersonalChange::ReplaceSort { scope, keys },
                reply,
            )
        })
        .unwrap();
    };
    let mut query: CatalogQuery = library_query().into();
    query.title = Some("match".into());
    query.media_type = Some(MediaType::Book);
    query.size = 2;
    let catalog_titles = |query| {
        let page = catalog_job(&profiles, |reply| Job::ListCatalog(query, reply)).unwrap();
        assert_eq!(page.total, 4);
        page.items
            .into_iter()
            .map(|work| work.input.title)
            .collect::<Vec<_>>()
    };
    replace(
        SortScope::Catalog,
        vec![
            choice(SortCriterion::BookPageCount, ascending),
            choice(SortCriterion::BookAuthor, descending),
        ],
    );
    assert_eq!(catalog_titles(query.clone()), ["Match B", "Match C"]);
    assert_eq!(
        catalog_titles(CatalogQuery {
            page: 1,
            ..query.clone()
        }),
        ["Match A", "Match D"]
    );
    assert_eq!(
        catalog_titles(CatalogQuery {
            media_type: None,
            ..query.clone()
        }),
        ["Match A", "Match B"]
    );
    for direction in [ascending, descending] {
        replace(
            SortScope::Catalog,
            vec![choice(SortCriterion::ReleaseDate, direction)],
        );
        assert_eq!(catalog_titles(query.clone()), ["Match B", "Match C"]);
        assert_eq!(
            catalog_titles(CatalogQuery {
                page: 1,
                ..query.clone()
            }),
            ["Match A", "Match D"]
        );
    }
    replace(
        SortScope::Library,
        vec![choice(SortCriterion::Title, descending)],
    );
    let page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(
            LibraryQuery {
                title: Some("match".into()),
                size: 2,
                ..library_query()
            },
            a.clone(),
            reply,
        )
    })
    .unwrap();
    assert_eq!(
        page.items
            .into_iter()
            .map(|work| work.input.title)
            .collect::<Vec<_>>(),
        ["Match D", "Match C"]
    );
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    assert_eq!(catalog_titles(query.clone()), ["Match A", "Match B"]);
    select(&profiles, &a, Some(b)).unwrap();
    assert_eq!(catalog_titles(query), ["Match B", "Match C"]);
}

#[test]
fn advanced_ordering_distinguishes_zero_unknown_and_variable_duration() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let profile = create(&profiles, "Viewer", None).unwrap().active.unwrap();
    for (title, episodes, duration) in [
        (
            "A unknown",
            serde_json::Value::Null,
            serde_json::Value::Null,
        ),
        (
            "B variable",
            serde_json::Value::Null,
            serde_json::json!({"kind":"variable"}),
        ),
        (
            "C known",
            serde_json::json!(4),
            serde_json::json!({"kind":"minutes","minutes":24}),
        ),
        (
            "D zero",
            serde_json::json!(0),
            serde_json::json!({"kind":"minutes","minutes":20}),
        ),
    ] {
        let input = serde_json::from_value(serde_json::json!({
            "title": title,
            "details": { "media_type": "ANIME", "episodes_count": episodes, "episode_duration": duration },
        })).unwrap();
        catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(
                Box::new(input),
                profile.clone(),
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .unwrap();
    }
    for (criterion, direction, expected) in [
        (
            SortCriterion::AnimeEpisodesCount,
            SortDirection::Ascending,
            ["D zero", "C known", "A unknown", "B variable"],
        ),
        (
            SortCriterion::AnimeEpisodesCount,
            SortDirection::Descending,
            ["C known", "D zero", "A unknown", "B variable"],
        ),
        (
            SortCriterion::AnimeEpisodeDuration,
            SortDirection::Descending,
            ["C known", "D zero", "A unknown", "B variable"],
        ),
    ] {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                profile.clone(),
                PersonalChange::ReplaceSort {
                    scope: SortScope::Library,
                    keys: vec![SortKey {
                        criterion,
                        direction,
                    }],
                },
                reply,
            )
        })
        .unwrap();
        let page = catalog_job(&profiles, |reply| {
            Job::ListLibrary(
                LibraryQuery {
                    media_type: Some(MediaType::Anime),
                    ..library_query()
                },
                profile.clone(),
                reply,
            )
        })
        .unwrap();
        assert_eq!(
            page.items
                .into_iter()
                .map(|m| m.input.title)
                .collect::<Vec<_>>(),
            expected
        );
    }
}

#[test]
fn advanced_ordering_uses_personal_and_shared_ratings_at_their_display_precision() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let mut ids = Vec::new();
    for (title, rating) in [("A", Some(10)), ("B", Some(15)), ("C", None)] {
        let media = create_entry(&profiles, &a, work(title, "FILM"));
        let entry = media.my_tracking.unwrap().entry_id;
        catalog_job(&profiles, |reply| {
            Job::UpdateLibraryTracking(
                entry,
                a.clone(),
                TrackingChange::Rating {
                    rating_half_points: rating,
                },
                reply,
            )
        })
        .unwrap();
        ids.push(media.id);
    }
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    let c = create(&profiles, "C", Some(b.clone()))
        .unwrap()
        .active
        .unwrap();
    for (profile, ratings) in [(&b, [20, 12]), (&c, [15, 14])] {
        let active = request(&profiles, Request::Get).unwrap().active.unwrap();
        let active = select(&profiles, profile, Some(active))
            .unwrap()
            .active
            .unwrap();
        for (id, rating) in ids.iter().zip(ratings) {
            let item = catalog_job(&profiles, |reply| {
                Job::AddToLibrary(id.clone(), active.clone(), reply)
            })
            .unwrap();
            let entry = item.media.my_tracking.unwrap().entry_id;
            catalog_job(&profiles, |reply| {
                Job::UpdateLibraryTracking(
                    entry,
                    active.clone(),
                    TrackingChange::Rating {
                        rating_half_points: Some(rating),
                    },
                    reply,
                )
            })
            .unwrap();
        }
    }
    let last = request(&profiles, Request::Get).unwrap().active.unwrap();
    let a = select(&profiles, &a, Some(last)).unwrap().active.unwrap();
    for (criterion, order) in [
        (SortCriterion::PersonalRating, ["B", "A", "C"]),
        (SortCriterion::SharedMeanRating, ["A", "B", "C"]),
    ] {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                a.clone(),
                PersonalChange::ReplaceSort {
                    scope: SortScope::Library,
                    keys: vec![SortKey {
                        criterion,
                        direction: SortDirection::Descending,
                    }],
                },
                reply,
            )
        })
        .unwrap();
        let page = catalog_job(&profiles, |reply| {
            Job::ListLibrary(library_query(), a.clone(), reply)
        })
        .unwrap();
        assert_eq!(
            page.items
                .iter()
                .map(|m| m.input.title.as_str())
                .collect::<Vec<_>>(),
            order
        );
        if criterion == SortCriterion::SharedMeanRating {
            assert_eq!(page.items[0].average_rating_hundredths, Some(750));
            assert_eq!(page.items[1].average_rating_hundredths, Some(683));
        }
    }
}

#[test]
fn advanced_ordering_media_keys_and_status_sequences_are_available_to_sqlite_queries() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let profile = create(&profiles, "Viewer", None).unwrap().active.unwrap();
    let groups = [
        (
            MediaType::Book,
            "BOOK",
            serde_json::json!({"page_count":10,"authors":["First"]}),
            serde_json::json!({}),
            vec![SortCriterion::BookPageCount, SortCriterion::BookAuthor],
        ),
        (
            MediaType::Film,
            "FILM",
            serde_json::json!({"duration":60,"directors":["First"]}),
            serde_json::json!({}),
            vec![SortCriterion::FilmDuration, SortCriterion::FilmDirector],
        ),
        (
            MediaType::Series,
            "SERIES",
            serde_json::json!({"seasons_count":1,"episodes_count":2,"episode_duration":{"kind":"minutes","minutes":30}}),
            serde_json::json!({}),
            vec![
                SortCriterion::SeriesSeasonsCount,
                SortCriterion::SeriesEpisodesCount,
                SortCriterion::SeriesEpisodeDuration,
            ],
        ),
        (
            MediaType::Anime,
            "ANIME",
            serde_json::json!({"seasons_count":1,"episodes_count":2,"episode_duration":{"kind":"minutes","minutes":30}}),
            serde_json::json!({}),
            vec![
                SortCriterion::AnimeSeasonsCount,
                SortCriterion::AnimeEpisodesCount,
                SortCriterion::AnimeEpisodeDuration,
            ],
        ),
        (
            MediaType::Manga,
            "MANGA",
            serde_json::json!({"format":"SERIES","chapters_count":2,"volume_count":1,"authors":["First"]}),
            serde_json::json!({"format":"ONE_SHOT"}),
            vec![
                SortCriterion::MangaChaptersCount,
                SortCriterion::MangaVolumeCount,
                SortCriterion::MangaAuthor,
            ],
        ),
        (
            MediaType::Comics,
            "COMICS",
            serde_json::json!({"format":"SERIES","volume_count":1,"writers":["First"]}),
            serde_json::json!({"format":"STANDALONE_ALBUM"}),
            vec![
                SortCriterion::ComicsVolumeCount,
                SortCriterion::ComicsAuthor,
            ],
        ),
    ];
    let order = |scope, criterion| {
        run(&profiles, |reply| {
            Job::ChangePersonal(
                profile.clone(),
                PersonalChange::ReplaceSort {
                    scope,
                    keys: vec![SortKey {
                        criterion,
                        direction: SortDirection::Descending,
                    }],
                },
                reply,
            )
        })
        .unwrap()
    };
    for (media_type, code, known, unknown, criteria) in groups {
        for (prefix, mut details) in [("A", unknown), ("Z", known)] {
            details["media_type"] = serde_json::json!(code);
            let input = serde_json::from_value(serde_json::json!({
                "title": format!("{prefix} {code}"),
                "release_state": if prefix == "Z" { Some("COMPLETE") } else { None },
                "details": details,
            }))
            .unwrap();
            let media = create_entry(&profiles, &profile, input);
            if prefix == "Z" {
                catalog_job(&profiles, |reply| {
                    Job::UpdateLibraryTracking(
                        media.my_tracking.unwrap().entry_id,
                        profile.clone(),
                        TrackingChange::Status {
                            status: ConsumptionStatus::Finished,
                        },
                        reply,
                    )
                })
                .unwrap();
            }
        }
        let query = LibraryQuery {
            media_type: Some(media_type),
            ..library_query()
        };
        for criterion in criteria.into_iter().chain([
            SortCriterion::ReleaseState,
            SortCriterion::ConsumptionStatus,
        ]) {
            order(SortScope::Library, criterion);
            let page = catalog_job(&profiles, |reply| {
                Job::ListLibrary(query.clone(), profile.clone(), reply)
            })
            .unwrap();
            assert_eq!(
                page.items[0].input.title,
                format!("Z {code}"),
                "{criterion:?}"
            );
        }
    }
    order(SortScope::Catalog, SortCriterion::MediaType);
    let query = CatalogQuery {
        size: 20,
        ..library_query().into()
    };
    let page = catalog_job(&profiles, |reply| Job::ListCatalog(query, reply)).unwrap();
    assert_eq!(
        page.items
            .as_chunks::<2>()
            .0
            .iter()
            .map(|works| works[0].input.details.media_type())
            .collect::<Vec<_>>(),
        [
            MediaType::Comics,
            MediaType::Manga,
            MediaType::Anime,
            MediaType::Series,
            MediaType::Film,
            MediaType::Book
        ],
    );
}

#[test]
fn tracking_comments_belong_to_the_active_library_entry() {
    use crate::catalog::TrackingChange;

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let first = create(&profiles, "First profile", None)
        .unwrap()
        .active
        .unwrap();
    let work = catalog_job(&profiles, |reply| {
        Job::CreateAndAddToLibrary(
            Box::new(work("Personal comments", "BOOK")),
            first.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap()
    .media;
    let first_entry = work.my_tracking.unwrap().entry_id;
    let update = |entry: &str, profile: &ProfileContext, comment: Option<&str>| {
        catalog_job(&profiles, |reply| {
            Job::UpdateLibraryTracking(
                entry.into(),
                profile.clone(),
                TrackingChange::Comment {
                    personal_comment: comment.map(str::to_owned),
                },
                reply,
            )
        })
    };
    let read = || {
        catalog_job(&profiles, |reply| Job::GetMedia(work.id.clone(), reply))
            .unwrap()
            .my_tracking
            .unwrap()
            .personal_comment
    };
    let note = format!("{}\nZ", "😀".repeat(3998));
    assert_eq!(
        update(&first_entry, &first, Some(&note))
            .unwrap()
            .my_tracking
            .unwrap()
            .personal_comment
            .as_deref(),
        Some(note.as_str()),
    );
    for invalid in [format!("{note}😀"), String::from("Bad\0text")] {
        assert!(matches!(
            update(&first_entry, &first, Some(&invalid)),
            Err(CatalogError::InvalidField("personal_comment"))
        ));
    }
    assert_eq!(read().as_deref(), Some(note.as_str()));
    let second = create(&profiles, "Second profile", Some(first.clone()))
        .unwrap()
        .active
        .unwrap();
    let second_entry = catalog_job(&profiles, |reply| {
        Job::AddToLibrary(work.id.clone(), second.clone(), reply)
    })
    .unwrap()
    .media
    .my_tracking
    .unwrap()
    .entry_id;
    assert_eq!(read(), None);
    assert!(matches!(
        update(&first_entry, &second, Some("Foreign")),
        Err(CatalogError::MissingLibraryEntry)
    ));
    assert!(matches!(
        update(&first_entry, &first, Some("Stale")),
        Err(CatalogError::Storage(ProfileError::StaleContext))
    ));
    update(&second_entry, &second, Some("Second note")).unwrap();
    assert_eq!(read().as_deref(), Some("Second note"));
    let first = select(&profiles, &first, Some(second))
        .unwrap()
        .active
        .unwrap();
    assert_eq!(read().as_deref(), Some(note.as_str()));
    update(&first_entry, &first, Some(" \n\t ")).unwrap();
    assert_eq!(read(), None);
    update(&first_entry, &first, Some("Edited")).unwrap();
    update(&first_entry, &first, None).unwrap();
    assert_eq!(read(), None);
    update(&first_entry, &first, Some("Removed with the entry")).unwrap();
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(work.id.clone(), first.clone(), reply)
    })
    .unwrap();
    let new_tracking = catalog_job(&profiles, |reply| {
        Job::AddToLibrary(work.id.clone(), first.clone(), reply)
    })
    .unwrap()
    .media
    .my_tracking
    .unwrap();
    assert_ne!(new_tracking.entry_id, first_entry);
    assert_eq!(new_tracking.personal_comment, None);
}

#[test]
fn collection_memberships_are_scoped_atomic_and_filter_library_draws() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let first = create(&profiles, "First", None).unwrap().active.unwrap();
    let mut work_ids = Vec::new();
    let mut entries = Vec::new();
    for (name, kind) in [
        ("A Chronicle", "BOOK"),
        ("Z Chronicle", "FILM"),
        ("Other", "BOOK"),
    ] {
        let media = catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(
                Box::new(work(name, kind)),
                first.clone(),
                None,
                WorkSagaChanges::default(),
                reply,
            )
        })
        .unwrap()
        .media;
        work_ids.push(media.id);
        entries.push(Uuid::parse_str(&media.my_tracking.unwrap().entry_id).unwrap());
    }
    let collection = Uuid::new_v4();
    let second_collection = Uuid::new_v4();
    let change = |expected: &ProfileContext, change| {
        run(&profiles, |reply| {
            Job::ChangePersonal(expected.clone(), change, reply)
        })
    };
    let list = |expected: &ProfileContext, entry| {
        run(&profiles, |reply| {
            Job::ListCollections(expected.clone(), entry, reply)
        })
    };
    change(
        &first,
        PersonalChange::CreateCollectionWithEntry {
            id: collection,
            name: "  Club  chronicle ".into(),
            entry: entries[0],
        },
    )
    .unwrap();
    assert!(
        change(
            &first,
            PersonalChange::CreateCollection {
                id: Uuid::new_v4(),
                name: "CLUB CHRONICLE".into(),
            }
        )
        .is_err()
    );
    assert!(
        change(
            &first,
            PersonalChange::AddCollectionMembers {
                collection,
                entries: vec![entries[1], Uuid::new_v4()],
            }
        )
        .is_err()
    );
    assert_eq!(list(&first, Some(entries[0])).unwrap()[0].work_count, 1);
    change(
        &first,
        PersonalChange::AddCollectionMembers {
            collection,
            entries: vec![entries[1], entries[1], entries[0]],
        },
    )
    .unwrap();
    change(
        &first,
        PersonalChange::CreateCollectionWithEntry {
            id: second_collection,
            name: "Other group".into(),
            entry: entries[0],
        },
    )
    .unwrap();
    assert_eq!(
        list(&first, Some(entries[0]))
            .unwrap()
            .iter()
            .filter(|row| row.contains_entry)
            .count(),
        2
    );

    let query = LibraryQuery {
        collection_id: Some(collection.to_string()),
        title: Some("Chronicle".into()),
        size: 1,
        ..library_query()
    };
    let page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(query.clone(), first.clone(), reply)
    })
    .unwrap();
    assert_eq!(page.total, 2);
    let forced = LibraryQuery {
        media_type: Some(MediaType::Film),
        page: 10,
        ..query.clone()
    };
    assert_eq!(
        catalog_job(&profiles, |reply| Job::PickLibrary(
            forced,
            first.clone(),
            reply
        ))
        .unwrap(),
        Some(work_ids[1].clone())
    );
    let excluded = LibraryQuery {
        exclude_collection_id: Some(collection.to_string()),
        ..library_query()
    };
    assert_eq!(
        catalog_job(&profiles, |reply| Job::ListLibrary(
            excluded,
            first.clone(),
            reply
        ))
        .unwrap()
        .total,
        1
    );

    let other = create(&profiles, "Second", Some(first.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(list(&first, None).is_err());
    assert!(list(&other, None).unwrap().is_empty());
    change(
        &other,
        PersonalChange::CreateCollection {
            id: Uuid::new_v4(),
            name: "Club chronicle".into(),
        },
    )
    .unwrap();
    assert!(
        change(
            &other,
            PersonalChange::RenameCollection {
                collection,
                name: "Foreign".into()
            }
        )
        .is_err()
    );
    assert!(
        change(
            &other,
            PersonalChange::CreateCollectionWithEntry {
                id: Uuid::new_v4(),
                name: "Must roll back".into(),
                entry: entries[0],
            }
        )
        .is_err()
    );
    assert_eq!(list(&other, None).unwrap().len(), 1);
    assert_eq!(
        catalog_job(&profiles, |reply| Job::ListLibrary(
            query.clone(),
            other.clone(),
            reply
        ))
        .unwrap()
        .total,
        0
    );

    let first = select(&profiles, &first, Some(other))
        .unwrap()
        .active
        .unwrap();
    change(
        &first,
        PersonalChange::RenameCollection {
            collection,
            name: "Renamed".into(),
        },
    )
    .unwrap();
    change(
        &first,
        PersonalChange::SetComment {
            entry: entries[0],
            comment: Some("Preserved".into()),
        },
    )
    .unwrap();
    change(&first, PersonalChange::DeleteCollection { collection }).unwrap();
    let work = catalog_job(&profiles, |reply| Job::GetMedia(work_ids[0].clone(), reply)).unwrap();
    assert_eq!(
        work.my_tracking.unwrap().personal_comment.as_deref(),
        Some("Preserved")
    );
    assert_eq!(list(&first, Some(entries[0])).unwrap().len(), 1);
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(work_ids[0].clone(), first.clone(), reply)
    })
    .unwrap();
    catalog_job(&profiles, |reply| {
        Job::AddToLibrary(work_ids[0].clone(), first.clone(), reply)
    })
    .unwrap();
    assert_eq!(list(&first, None).unwrap()[0].work_count, 0);
}

#[test]
fn saga_matching_keeps_rust_whitespace_and_nfc_semantics() {
    use crate::profiles::foundation::normalized_name;
    assert_eq!(normalized_name("  E\u{301}TE\u{301}\t A  "), "été a");
    assert_eq!(
        normalized_name("Veilleurs\u{85}du large"),
        "veilleurs du large"
    );
    assert_eq!(
        normalized_name("Veilleurs\u{feff}du large"),
        "veilleurs\u{feff}du large"
    );
}
