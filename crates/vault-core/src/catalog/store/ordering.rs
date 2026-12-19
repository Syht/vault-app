use crate::{
    catalog::MediaType as Kind,
    profiles::foundation::{SortCriterion, SortDirection, SortKey},
};

const TITLE: &str = "m.normalized_title COLLATE BINARY";

pub(super) fn order_by(keys: &[SortKey], media_type: Option<Kind>) -> String {
    let mut order = Vec::new();
    let mut explicit_title = false;
    for key in keys {
        let Some(expressions) = expressions(key.criterion, media_type) else {
            continue;
        };
        explicit_title |= key.criterion == SortCriterion::Title;
        let direction = match key.direction {
            SortDirection::Ascending => "ASC",
            SortDirection::Descending => "DESC",
        };
        for expression in expressions {
            order.push(format!("{expression} {direction} NULLS LAST"));
        }
    }
    if !explicit_title {
        order.push(TITLE.into());
    }
    order.push("m.id".into());
    order.join(", ")
}

fn expressions(criterion: SortCriterion, media_type: Option<Kind>) -> Option<Vec<&'static str>> {
    use SortCriterion::*;
    let (required_type, expression) = match criterion {
        Title => (None, TITLE),
        ReleaseDate => {
            return Some(vec![
                "substr(m.release_date, 1, 4)",
                "nullif(substr(m.release_date, 6, 2), '')",
                "nullif(substr(m.release_date, 9, 2), '')",
            ]);
        }
        SharedMeanRating => (
            None,
            "(SELECT (SUM(r.rating_half_points) * 100 + COUNT(r.rating_half_points)) / (2 * COUNT(r.rating_half_points)) FROM library_entry r WHERE r.media_id = m.id)",
        ),
        PersonalRating => (None, "mine.rating_half_points"),
        MediaType => (
            None,
            "CASE m.media_type WHEN 'BOOK' THEN 1 WHEN 'FILM' THEN 2 WHEN 'SERIES' THEN 3 WHEN 'ANIME' THEN 4 WHEN 'MANGA' THEN 5 WHEN 'COMICS' THEN 6 END",
        ),
        ReleaseState => (
            None,
            "CASE m.release_state WHEN 'UPCOMING' THEN 1 WHEN 'ONGOING' THEN 2 WHEN 'HIATUS' THEN 3 WHEN 'COMPLETE' THEN 4 WHEN 'CANCELED' THEN 5 END",
        ),
        ConsumptionStatus => (
            None,
            "CASE mine.status WHEN 'TO_CONSUME' THEN 1 WHEN 'IN_PROGRESS' THEN 2 WHEN 'FINISHED' THEN 3 WHEN 'DROPPED' THEN 4 END",
        ),
        BookPageCount => (Some(Kind::Book), "m.page_count"),
        BookAuthor => (
            Some(Kind::Book),
            "(SELECT normalized_name FROM media_contributor WHERE media_id = m.id AND role = 'authors' ORDER BY position LIMIT 1) COLLATE BINARY",
        ),
        FilmDuration => (Some(Kind::Film), "m.duration"),
        FilmDirector => (
            Some(Kind::Film),
            "(SELECT normalized_name FROM media_contributor WHERE media_id = m.id AND role = 'directors' ORDER BY position LIMIT 1) COLLATE BINARY",
        ),
        SeriesSeasonsCount => (Some(Kind::Series), "m.seasons_count"),
        SeriesEpisodesCount => (Some(Kind::Series), "m.episodes_count"),
        SeriesEpisodeDuration => (Some(Kind::Series), "m.episode_duration_minutes"),
        AnimeSeasonsCount => (Some(Kind::Anime), "m.seasons_count"),
        AnimeEpisodesCount => (Some(Kind::Anime), "m.episodes_count"),
        AnimeEpisodeDuration => (Some(Kind::Anime), "m.episode_duration_minutes"),
        MangaChaptersCount => (Some(Kind::Manga), "m.chapters_count"),
        MangaVolumeCount => (Some(Kind::Manga), "m.volume_count"),
        MangaAuthor => (
            Some(Kind::Manga),
            "(SELECT normalized_name FROM media_contributor WHERE media_id = m.id AND role = 'authors' ORDER BY position LIMIT 1) COLLATE BINARY",
        ),
        ComicsVolumeCount => (Some(Kind::Comics), "m.volume_count"),
        ComicsAuthor => (
            Some(Kind::Comics),
            "(SELECT normalized_name FROM media_contributor WHERE media_id = m.id AND role = 'writers' ORDER BY position LIMIT 1) COLLATE BINARY",
        ),
    };
    (required_type.is_none() || required_type == media_type).then_some(vec![expression])
}
