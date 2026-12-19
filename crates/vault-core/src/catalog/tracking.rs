use serde::{Deserialize, Serialize};

use super::{CatalogError, ConsumptionStatus, MediaType};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TrackingProgress {
    Volume { volume: i32 },
    Chapter { chapter: i32 },
    Episode { season: i32, episode: i32 },
}

impl TrackingProgress {
    pub(crate) fn from_columns(
        media_type: MediaType,
        volume: Option<i32>,
        chapter: Option<i32>,
        season: Option<i32>,
        episode: Option<i32>,
    ) -> Result<Option<Self>, CatalogError> {
        let progress = match (volume, chapter, season, episode) {
            (None, None, None, None) => return Ok(None),
            (Some(volume), None, None, None) => Self::Volume { volume },
            (None, Some(chapter), None, None) => Self::Chapter { chapter },
            (None, None, Some(season), Some(episode)) => Self::Episode { season, episode },
            _ => return Err(CatalogError::InvalidField("progress")),
        };
        progress.validate(media_type)?;
        Ok(Some(progress))
    }

    pub(super) fn validate(self, media_type: MediaType) -> Result<(), CatalogError> {
        let valid = match (self, media_type) {
            (Self::Volume { volume }, MediaType::Comics) => volume > 0,
            (Self::Chapter { chapter }, MediaType::Manga) => chapter > 0,
            (Self::Episode { season, episode }, MediaType::Anime | MediaType::Series) => {
                season > 0 && episode > 0
            }
            _ => false,
        };
        if valid {
            Ok(())
        } else {
            Err(CatalogError::InvalidField("progress"))
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tracking {
    pub entry_id: String,
    pub status: ConsumptionStatus,
    pub progress: Option<TrackingProgress>,
    pub rating_half_points: Option<u8>,
    pub personal_comment: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TrackingChange {
    Status {
        status: ConsumptionStatus,
    },
    Progress {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        progress: Option<TrackingProgress>,
    },
    Rating {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        rating_half_points: Option<u8>,
    },
    Comment {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        personal_comment: Option<String>,
    },
}

pub(super) fn validate_rating(rating: Option<u8>) -> Result<(), CatalogError> {
    if rating.is_some_and(|value| !(2..=20).contains(&value)) {
        return Err(CatalogError::InvalidField("rating_half_points"));
    }
    Ok(())
}

pub(super) fn average_rating_hundredths(sum_half_points: i64, rating_count: i64) -> Option<u16> {
    if rating_count == 0 {
        return None;
    }
    let scaled = i128::from(sum_half_points) * 50;
    let divisor = i128::from(rating_count);
    let rounded = (scaled + divisor / 2) / divisor;
    u16::try_from(rounded).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn averages_round_to_hundredths_half_up() {
        for (sum, count, average) in [
            (0, 0, None),
            (2, 1, Some(100)),
            (20, 1, Some(1000)),
            (29, 3, Some(483)),
            (31, 3, Some(517)),
            (41, 4, Some(513)),
            (i64::MAX - 7, (i64::MAX - 7) / 20, Some(1000)),
        ] {
            assert_eq!(average_rating_hundredths(sum, count), average);
        }
    }
}
