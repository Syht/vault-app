use std::collections::HashSet;

use uuid::{Uuid, Variant};

use super::{
    CatalogError, ComicsFormat, EpisodeDuration, GENRES, MangaFormat, MediaDetails, MediaInput,
    PartialDate, ReleaseState, titles::normalize_title,
};

pub(crate) fn media_id(value: &str) -> Result<Uuid, CatalogError> {
    entity_id(value, "id")
}

pub(super) fn entity_id(value: &str, field: &'static str) -> Result<Uuid, CatalogError> {
    Uuid::parse_str(value)
        .ok()
        .filter(|id| {
            id.get_version_num() == 4
                && id.get_variant() == Variant::RFC4122
                && id.to_string() == value
        })
        .ok_or(CatalogError::InvalidField(field))
}

pub(crate) fn normalize_input(
    input: &mut MediaInput,
) -> Result<(String, Option<String>), CatalogError> {
    let title = title_key(&input.title, "title")?;
    clean_text(&mut input.original_title, Some(255), "original_title")?;
    let original_title = input
        .original_title
        .as_deref()
        .map(|title| title_key(title, "original_title"))
        .transpose()?;
    clean_text(&mut input.description, None, "description")?;

    let serialized = input.details.is_serialized();
    if !serialized
        && matches!(
            input.release_state,
            Some(ReleaseState::Ongoing | ReleaseState::Hiatus)
        )
    {
        return Err(CatalogError::InvalidField("release_state"));
    }
    let start_bounds = input
        .release_date
        .map(|date| {
            date.bounds()
                .ok_or(CatalogError::InvalidField("release_date"))
        })
        .transpose()?;
    if let Some(end_date) = input.end_date {
        let (_, latest) = end_date
            .bounds()
            .ok_or(CatalogError::InvalidField("end_date"))?;
        if !serialized
            || matches!(
                input.release_state,
                Some(ReleaseState::Upcoming | ReleaseState::Ongoing | ReleaseState::Hiatus)
            )
            || start_bounds.is_some_and(|(earliest, _)| latest < earliest)
        {
            return Err(CatalogError::InvalidField("end_date"));
        }
    }

    if input.genres.iter().any(|genre| !is_genre(genre)) {
        return Err(CatalogError::InvalidField("genres"));
    }
    input.genres.sort_unstable();
    input.genres.dedup();

    for (field, contributors) in input.details.contributor_lists() {
        if contributors.len() > 100 {
            return Err(CatalogError::InvalidField(field));
        }
        let mut names = HashSet::new();
        for name in contributors {
            check_text(name, Some(255), field)?;
            let key = normalize_title(name);
            if key.is_empty() || !names.insert(key) {
                return Err(CatalogError::InvalidField(field));
            }
        }
    }

    match &mut input.details {
        MediaDetails::Book {
            edition,
            page_count,
            series,
            ..
        } => {
            clean_text(edition, Some(255), "edition")?;
            clean_text(series, Some(255), "series")?;
            minimum(*page_count, 1, "page_count")?;
        }
        MediaDetails::Film { duration, saga, .. } => {
            minimum(*duration, 1, "duration")?;
            clean_text(saga, Some(255), "saga")?;
        }
        MediaDetails::Series {
            seasons_count,
            episodes_count,
            episode_duration,
            ..
        }
        | MediaDetails::Anime {
            seasons_count,
            episodes_count,
            episode_duration,
            ..
        } => {
            minimum(*seasons_count, 0, "seasons_count")?;
            minimum(*episodes_count, 0, "episodes_count")?;
            if let Some(EpisodeDuration::Minutes { minutes }) = episode_duration {
                minimum(Some(*minutes), 1, "episode_duration")?;
            }
        }
        MediaDetails::Manga {
            format,
            chapters_count,
            volume_count,
            ..
        } => {
            if *format == MangaFormat::OneShot && chapters_count.is_some() {
                return Err(CatalogError::InvalidField("chapters_count"));
            }
            if *format == MangaFormat::OneShot && volume_count.is_some() {
                return Err(CatalogError::InvalidField("volume_count"));
            }
            minimum(*chapters_count, 0, "chapters_count")?;
            minimum(*volume_count, 0, "volume_count")?;
        }
        MediaDetails::Comics {
            format,
            volume_count,
            publisher,
            cycle,
            ..
        } => {
            if *format == ComicsFormat::StandaloneAlbum && volume_count.is_some() {
                return Err(CatalogError::InvalidField("volume_count"));
            }
            minimum(*volume_count, 0, "volume_count")?;
            clean_text(publisher, Some(255), "publisher")?;
            clean_text(cycle, Some(255), "cycle")?;
            if *format == ComicsFormat::Series && cycle.is_some() {
                return Err(CatalogError::InvalidField("cycle"));
            }
        }
    }
    Ok((title, original_title))
}

fn title_key(value: &str, field: &'static str) -> Result<String, CatalogError> {
    check_text(value, Some(255), field)?;
    let normalized = normalize_title(value);
    if normalized.is_empty() || normalized.chars().count() > 768 {
        return Err(CatalogError::InvalidField(field));
    }
    Ok(normalized)
}

fn check_text(value: &str, max: Option<usize>, field: &'static str) -> Result<(), CatalogError> {
    if value.contains('\0') || max.is_some_and(|max| value.chars().count() > max) {
        return Err(CatalogError::InvalidField(field));
    }
    Ok(())
}

fn clean_text(
    value: &mut Option<String>,
    max: Option<usize>,
    field: &'static str,
) -> Result<(), CatalogError> {
    if let Some(text) = value.as_deref() {
        check_text(text, max, field)?;
        if text.trim().is_empty() {
            *value = None;
        }
    }
    Ok(())
}

fn minimum(value: Option<i32>, minimum: i32, field: &'static str) -> Result<(), CatalogError> {
    if value.is_some_and(|number| number < minimum) {
        return Err(CatalogError::InvalidField(field));
    }
    Ok(())
}

pub(super) fn is_genre(value: &str) -> bool {
    GENRES.contains(&value)
}

pub(crate) fn is_date(value: &str) -> bool {
    matches!(PartialDate::from_iso(value), Some(PartialDate::Day { .. }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_exact_calendar_dates() {
        for date in ["0001-01-01", "2000-02-29", "2024-02-29", "9999-12-31"] {
            assert!(is_date(date));
        }
        for date in [
            "0000-01-01",
            "1900-02-29",
            "2025-02-29",
            "2025-04-31",
            "2025-12-00",
            "2025-13-01",
            "2025-1-01",
            "2025-01",
            "2025-01-01Z",
            "2025-０1-1",
        ] {
            assert!(!is_date(date));
        }
    }
}
