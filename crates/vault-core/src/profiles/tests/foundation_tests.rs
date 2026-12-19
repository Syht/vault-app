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
        change(SagaChange::ReplaceMembers {
            saga: id,
            works: vec![book, film],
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
