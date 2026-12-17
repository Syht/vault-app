use serde::Serialize;

use super::{CatalogError, MediaDetails, MediaInput, PartialDate, ReleaseState, TrackingProgress};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WarningCode {
    UpcomingStartPast,
    ActiveStartFuture,
    CompletedEndFuture,
    UpcomingPublishedUnits,
    CompletedZeroUnits,
    ProgressAbovePublished,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct FieldWarning {
    pub code: WarningCode,
    pub field: &'static str,
}

pub fn validate_draft(
    input: &MediaInput,
    today: PartialDate,
    progress: Option<TrackingProgress>,
) -> Result<Vec<FieldWarning>, CatalogError> {
    use WarningCode::*;
    super::identity::check_input_size(input)?;
    let mut input = input.clone();
    super::validation::normalize_input(&mut input)?;
    let Some((today, _)) = today.bounds().filter(|(start, end)| start == end) else {
        return Err(CatalogError::InvalidField("local_date"));
    };
    let start = input.release_date.and_then(PartialDate::bounds);
    let end = input.end_date.and_then(PartialDate::bounds);
    let mut result = Vec::new();
    let mut warn = |code, field| result.push(FieldWarning { code, field });
    match input.release_state {
        Some(ReleaseState::Upcoming) if start.is_some_and(|(_, latest)| latest < today) => {
            warn(UpcomingStartPast, "release_date");
        }
        Some(ReleaseState::Ongoing | ReleaseState::Hiatus | ReleaseState::Complete)
            if start.is_some_and(|(earliest, _)| earliest > today) =>
        {
            warn(ActiveStartFuture, "release_date");
        }
        _ => {}
    }
    if input.release_state == Some(ReleaseState::Complete)
        && end.is_some_and(|(earliest, _)| earliest > today)
    {
        warn(CompletedEndFuture, "end_date");
    }

    let (seasons, episodes, chapters, volumes) = match input.details {
        MediaDetails::Series {
            seasons_count,
            episodes_count,
            ..
        }
        | MediaDetails::Anime {
            seasons_count,
            episodes_count,
            ..
        } => (seasons_count, episodes_count, None, None),
        MediaDetails::Manga {
            chapters_count,
            volume_count,
            ..
        } => (None, None, chapters_count, volume_count),
        MediaDetails::Comics { volume_count, .. } => (None, None, None, volume_count),
        _ => (None, None, None, None),
    };
    for (field, count) in [
        ("seasons_count", seasons),
        ("episodes_count", episodes),
        ("chapters_count", chapters),
        ("volume_count", volumes),
    ] {
        match (input.release_state, count) {
            (Some(ReleaseState::Upcoming), Some(count)) if count > 0 => {
                warn(UpcomingPublishedUnits, field);
            }
            (Some(ReleaseState::Complete), Some(0)) => warn(CompletedZeroUnits, field),
            _ => {}
        }
    }

    let mut compare = |field, position, total: Option<i32>| {
        if total.is_some_and(|total| position > total) {
            warn(ProgressAbovePublished, field);
        }
    };
    match progress {
        Some(TrackingProgress::Chapter { chapter }) => compare("chapter", chapter, chapters),
        Some(TrackingProgress::Volume { volume }) => compare("volume", volume, volumes),
        Some(TrackingProgress::Episode { season, episode }) => {
            compare("season", season, seasons);
            if season == 1 && seasons == Some(1) {
                compare("episode", episode, episodes);
            }
        }
        _ => {}
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::MediaDetails;

    #[test]
    fn compares_episode_totals_only_in_a_known_single_season() {
        let mut input = MediaInput {
            title: "Series".into(),
            original_title: None,
            description: None,
            release_date: PartialDate::from_iso("2026"),
            end_date: None,
            release_state: Some(ReleaseState::Upcoming),
            genres: vec![],
            details: MediaDetails::Series {
                creators: vec![],
                seasons_count: Some(1),
                episodes_count: Some(4),
                episode_duration: None,
            },
        };
        let today = PartialDate::from_iso("2026-07-01").unwrap();
        let progress = Some(TrackingProgress::Episode {
            season: 1,
            episode: 5,
        });
        let warnings = validate_draft(&input, today, progress).unwrap();
        assert_eq!(
            warnings
                .iter()
                .filter(|warning| warning.code == WarningCode::UpcomingPublishedUnits)
                .count(),
            2
        );
        assert!(warnings.contains(&FieldWarning {
            code: WarningCode::ProgressAbovePublished,
            field: "episode"
        }));
        assert!(
            !warnings
                .iter()
                .any(|warning| warning.code == WarningCode::UpcomingStartPast)
        );
        let MediaDetails::Series { seasons_count, .. } = &mut input.details else {
            unreachable!()
        };
        *seasons_count = None;
        assert!(
            !validate_draft(&input, today, progress)
                .unwrap()
                .iter()
                .any(|warning| warning.code == WarningCode::ProgressAbovePublished)
        );
    }
}
