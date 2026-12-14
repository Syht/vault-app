//! Shared catalog models and persistence.

pub(crate) mod store;
#[cfg(test)]
mod tests;
mod titles;
mod tracking;
mod validation;

use serde::{Deserialize, Serialize};

use crate::covers::CoverRef;
use crate::profiles::ProfileError;
pub use tracking::{Tracking, TrackingChange, TrackingProgress};
pub(crate) use validation::is_date;

macro_rules! catalog_enum {
    ($name:ident { $($variant:ident => $code:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        pub enum $name { $(#[serde(rename = $code)] $variant),+ }

        impl $name {
            fn code(self) -> &'static str { match self { $(Self::$variant => $code),+ } }
            fn from_code(value: &str) -> Option<Self> {
                match value { $($code => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

catalog_enum!(MediaType { Book => "BOOK", Film => "FILM", Series => "SERIES", Anime => "ANIME", Manga => "MANGA", Comics => "COMICS" });
catalog_enum!(ReleaseState { Upcoming => "UPCOMING", Ongoing => "ONGOING", Hiatus => "HIATUS", Complete => "COMPLETE", Canceled => "CANCELED" });
catalog_enum!(EpisodeFormat { VariableLength => "VARIABLE_LENGTH", FiveMin => "FIVE_MIN", TenMin => "TEN_MIN", TwentyMin => "TWENTY_MIN", ThirtyMin => "THIRTY_MIN", FortyMin => "FORTY_MIN", FiftyMin => "FIFTY_MIN" });
catalog_enum!(AdaptedFrom { Manga => "MANGA", LightNovel => "LIGHT_NOVEL", VisualNovel => "VISUAL_NOVEL", VideoGame => "VIDEO_GAME", Webtoon => "WEBTOON", AnimeOriginal => "ANIME_ORIGINAL", Drama => "DRAMA" });
catalog_enum!(Demographic { Shonen => "SHONEN", Seinen => "SEINEN", Shojo => "SHOJO", Josei => "JOSEI" });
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
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "media_type",
    rename_all = "SCREAMING_SNAKE_CASE",
    deny_unknown_fields
)]
pub enum MediaDetails {
    Book {
        author: Option<String>,
        edition: Option<String>,
        page_count: Option<i32>,
    },
    Film {
        director: Option<String>,
        duration: Option<i32>,
        box_office: Option<String>,
        budget: Option<String>,
        saga: Option<String>,
    },
    Series {
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        showrunner: Option<String>,
        network: Option<String>,
        episode_format: Option<EpisodeFormat>,
    },
    Anime {
        studio: Option<String>,
        episodes_count: Option<i32>,
        adapted_from: Option<AdaptedFrom>,
    },
    Manga {
        mangaka: Option<String>,
        illustrator: Option<String>,
        chapters_count: Option<i32>,
        volume_count: Option<i32>,
        demographic: Option<Demographic>,
    },
    Comics {
        scenarist: Option<String>,
        volume_count: Option<i32>,
        illustrator: Option<String>,
        colorist: Option<String>,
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
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MediaInput {
    pub title: String,
    pub description: Option<String>,
    pub release_date: Option<String>,
    pub end_date: Option<String>,
    pub release_state: ReleaseState,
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
    pub genre: Option<String>,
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
            genre: None,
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
    DuplicateMedia,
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
