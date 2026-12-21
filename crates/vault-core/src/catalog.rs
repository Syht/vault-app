//! Shared catalog models and persistence.

mod date;
pub mod identity;
pub(crate) mod store;
#[cfg(test)]
mod tests;
mod titles;
pub(crate) use titles::normalize_title;
mod tracking;
pub(crate) mod validation;
pub mod warnings;

use serde::{Deserialize, Serialize};

use crate::covers::CoverRef;
use crate::profiles::ProfileError;
pub use date::PartialDate;
pub use tracking::{Tracking, TrackingChange, TrackingProgress};
pub(crate) use validation::is_date;

macro_rules! catalog_enum {
    ($name:ident { $($variant:ident => $code:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        pub enum $name { $(#[serde(rename = $code)] $variant),+ }

        impl $name {
            pub(crate) fn code(self) -> &'static str { match self { $(Self::$variant => $code),+ } }
            pub(crate) fn from_code(value: &str) -> Option<Self> {
                match value { $($code => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

catalog_enum!(MediaType { Book => "BOOK", Film => "FILM", Series => "SERIES", Anime => "ANIME", Manga => "MANGA", Comics => "COMICS" });
catalog_enum!(ReleaseState { Upcoming => "UPCOMING", Ongoing => "ONGOING", Hiatus => "HIATUS", Complete => "COMPLETE", Canceled => "CANCELED" });
catalog_enum!(MangaFormat { OneShot => "ONE_SHOT", Series => "SERIES" });
catalog_enum!(ComicsFormat { StandaloneAlbum => "STANDALONE_ALBUM", Series => "SERIES" });
catalog_enum!(SourceMaterial { Original => "ORIGINAL", Manga => "MANGA", LightNovel => "LIGHT_NOVEL", NovelOrShortStory => "NOVEL_OR_SHORT_STORY", VisualNovel => "VISUAL_NOVEL", VideoGame => "VIDEO_GAME", Webtoon => "WEBTOON", Comics => "COMICS", Film => "FILM", TvSeries => "TV_SERIES", OtherSource => "OTHER_SOURCE" });
catalog_enum!(Demographic { Shonen => "SHONEN", Seinen => "SEINEN", Shojo => "SHOJO", Josei => "JOSEI", Kodomo => "KODOMO" });
catalog_enum!(ConsumptionStatus { ToConsume => "TO_CONSUME", InProgress => "IN_PROGRESS", Finished => "FINISHED", Dropped => "DROPPED" });

pub(crate) const GENRES: &[&str] = &[
    "ACTION",
    "ADVENTURE",
    "COMEDY",
    "DRAMA",
    "FANTASY",
    "HORROR",
    "MYSTERY",
    "ROMANCE",
    "SCI-FI",
    "THRILLER",
    "WESTERN",
    "CRIME",
    "HISTORICAL",
    "MUSICAL",
    "BIOGRAPHY",
    "DOCUMENTARY",
    "ANIMATION",
    "FAMILY",
    "WAR",
    "SPORT",
    "SUPERNATURAL",
    "PSYCHOLOGICAL",
    "SLICE OF LIFE",
    "MARTIAL ARTS",
    "MECHA",
    "SUPERHERO",
    "NOIR",
    "CYBERPUNK",
    "POST-APOCALYPTIC",
    "STEAMPUNK",
    "NON-FICTION",
    "DYSTOPIAN",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum EpisodeDuration {
    Minutes { minutes: i32 },
    Variable,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "media_type",
    rename_all = "SCREAMING_SNAKE_CASE",
    deny_unknown_fields
)]
pub enum MediaDetails {
    Book {
        #[serde(default)]
        authors: Vec<String>,
        edition: Option<String>,
        page_count: Option<i32>,
    },
    Film {
        #[serde(default)]
        directors: Vec<String>,
        duration: Option<i32>,
    },
    Series {
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        #[serde(default)]
        creators: Vec<String>,
        episode_duration: Option<EpisodeDuration>,
    },
    Anime {
        #[serde(default)]
        studios: Vec<String>,
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        episode_duration: Option<EpisodeDuration>,
        source_material: Option<SourceMaterial>,
    },
    Manga {
        format: MangaFormat,
        #[serde(default)]
        authors: Vec<String>,
        #[serde(default)]
        illustrators: Vec<String>,
        chapters_count: Option<i32>,
        volume_count: Option<i32>,
        demographic: Option<Demographic>,
    },
    Comics {
        format: ComicsFormat,
        #[serde(default)]
        writers: Vec<String>,
        volume_count: Option<i32>,
        #[serde(default)]
        illustrators: Vec<String>,
        #[serde(default)]
        colorists: Vec<String>,
        publisher: Option<String>,
    },
}

impl MediaDetails {
    pub(crate) fn media_type(&self) -> MediaType {
        match self {
            Self::Book { .. } => MediaType::Book,
            Self::Film { .. } => MediaType::Film,
            Self::Series { .. } => MediaType::Series,
            Self::Anime { .. } => MediaType::Anime,
            Self::Manga { .. } => MediaType::Manga,
            Self::Comics { .. } => MediaType::Comics,
        }
    }

    pub(crate) fn is_serialized(&self) -> bool {
        matches!(
            self,
            Self::Series { .. }
                | Self::Anime { .. }
                | Self::Manga {
                    format: MangaFormat::Series,
                    ..
                }
                | Self::Comics {
                    format: ComicsFormat::Series,
                    ..
                }
        )
    }

    fn allows_release_state(&self, state: Option<ReleaseState>) -> bool {
        self.is_serialized() || !matches!(state, Some(ReleaseState::Ongoing | ReleaseState::Hiatus))
    }

    fn allows_end_date(&self, state: Option<ReleaseState>) -> bool {
        self.is_serialized()
            && matches!(
                state,
                None | Some(ReleaseState::Complete | ReleaseState::Canceled)
            )
    }

    fn contributor_lists(&mut self) -> Vec<(&'static str, &mut Vec<String>)> {
        match self {
            Self::Book { authors, .. } => vec![("authors", authors)],
            Self::Film { directors, .. } => vec![("directors", directors)],
            Self::Series { creators, .. } => vec![("creators", creators)],
            Self::Anime { studios, .. } => vec![("studios", studios)],
            Self::Manga {
                authors,
                illustrators,
                ..
            } => {
                vec![("authors", authors), ("illustrators", illustrators)]
            }
            Self::Comics {
                writers,
                illustrators,
                colorists,
                ..
            } => {
                vec![
                    ("writers", writers),
                    ("illustrators", illustrators),
                    ("colorists", colorists),
                ]
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MediaInput {
    pub title: String,
    pub original_title: Option<String>,
    pub description: Option<String>,
    pub release_date: Option<PartialDate>,
    pub end_date: Option<PartialDate>,
    pub release_state: Option<ReleaseState>,
    #[serde(default)]
    pub genres: Vec<String>,
    pub details: MediaDetails,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Media {
    pub id: String,
    pub created_at: String,
    pub input: MediaInput,
    pub in_my_library: bool,
    pub referenced_by_library: bool,
    pub average_rating_hundredths: Option<u16>,
    pub my_tracking: Option<Tracking>,
    pub shared_cover: Option<CoverRef>,
    pub personal_cover: Option<CoverRef>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CatalogQuery {
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub release_state: Option<ReleaseState>,
    #[serde(default)]
    pub missing_release_state: bool,
    pub genre: Option<String>,
    pub saga_id: Option<String>,
    pub exclude_saga_id: Option<String>,
    pub page: u32,
    pub size: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogPage {
    pub items: Vec<Media>,
    pub total: u64,
}

pub const DASHBOARD_LIMIT: std::ops::RangeInclusive<u32> = 1..=12;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DashboardSummary {
    pub total: u64,
    pub by_status: Vec<DashboardStatusCount>,
    pub by_media_type: Vec<DashboardMediaTypeCount>,
    pub in_progress: Vec<Media>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DashboardStatusCount {
    pub status: ConsumptionStatus,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DashboardMediaTypeCount {
    pub media_type: MediaType,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LibraryQuery {
    pub collection_id: Option<String>,
    pub exclude_collection_id: Option<String>,
    pub genre: Option<String>,
    pub saga_id: Option<String>,
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub status: Option<ConsumptionStatus>,
    pub page: u32,
    pub size: u32,
}

impl From<LibraryQuery> for CatalogQuery {
    fn from(query: LibraryQuery) -> Self {
        Self {
            title: query.title,
            media_type: query.media_type,
            release_state: None,
            missing_release_state: false,
            genre: query.genre,
            saga_id: query.saga_id,
            exclude_saga_id: None,
            page: query.page,
            size: query.size,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LibraryAddOutcome {
    Created,
    Reused,
    AlreadyPresent,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LibraryAddResult {
    pub media: Media,
    pub outcome: LibraryAddOutcome,
    pub cover_applied: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CatalogError {
    Storage(ProfileError),
    InvalidField(&'static str),
    MissingMedia,
    MissingLibraryEntry,
    ReviewRequired,
    ReviewExpired,
    ImmutableType,
    MediaReferenced,
    CoverChanged,
}

impl From<ProfileError> for CatalogError {
    fn from(error: ProfileError) -> Self {
        Self::Storage(error)
    }
}

impl From<rusqlite::Error> for CatalogError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Storage(error.into())
    }
}
