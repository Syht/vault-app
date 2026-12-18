use std::{collections::BTreeSet, time::Duration};

use serde_json::Value;

use crate::network::{application_user_agent, transport::ProviderBudget};

use super::{
    ExternalError, ExternalNamespace, ExternalOfferedDetails, ExternalOfferedFields,
    ExternalProvider, ExternalReference, ExternalSearchCandidate, ExternalSource, Instant,
    MangaFormat, MediaType, MetadataLanguage, PartialDate, ProviderResponse, ReleaseState,
    SourceMaterial, Transport, VerifiedPreview, constrained_text, network_failure, text,
};

const API: &str = "https://api.myanimelist.net/v2";
const POLICY: &str = "LicenseRef-MyAnimeList-API-Agreement";
const CREDIT: &str = "MyAnimeList";
const LIMIT: usize = 20;

pub(super) struct MyAnimeList {
    transport: Transport,
    budget: ProviderBudget,
}

impl Default for MyAnimeList {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(Duration::from_secs(1)),
        }
    }
}

impl MyAnimeList {
    pub(super) async fn cover_url(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        credential: &str,
    ) -> Result<Option<String>, ExternalError> {
        let (endpoint, namespace) = binding(media_type).ok_or(ExternalError::UnsupportedType)?;
        let id =
            reference_id(reference, namespace).ok_or(ExternalError::InvalidInput("reference"))?;
        let response = self
            .request(
                &format!("{API}/{endpoint}/{id}"),
                &[("fields", "main_picture,media_type")],
                credential,
                true,
            )
            .await?;
        if record_id(&response.data) != Some(id) || !supported(media_type, &response.data) {
            return Err(response.invalid());
        }
        Ok(response.data["main_picture"]["medium"]
            .as_str()
            .map(str::to_owned))
    }

    pub(super) async fn check_credential(&self, credential: &str) -> Result<(), ExternalError> {
        self.request(
            &format!("{API}/anime/1"),
            &[("fields", "id")],
            credential,
            false,
        )
        .await
        .map(|_| ())
    }

    pub(super) async fn search(
        &self,
        media_type: MediaType,
        query: &str,
        page: u16,
        credential: &str,
        language: MetadataLanguage,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let (endpoint, namespace) = binding(media_type).ok_or(ExternalError::UnsupportedType)?;
        let response = self
            .request(
                &format!("{API}/{endpoint}"),
                &[
                    ("q", query),
                    ("limit", &LIMIT.to_string()),
                    ("offset", &((usize::from(page) - 1) * LIMIT).to_string()),
                    ("fields", "start_date,media_type,alternative_titles"),
                ],
                credential,
                false,
            )
            .await?;
        let rows = response.data["data"]
            .as_array()
            .ok_or_else(|| response.invalid())?;
        let mut seen = BTreeSet::new();
        let candidates = rows
            .iter()
            .filter_map(|row| {
                let item = &row["node"];
                let id = record_id(item)?;
                let title = title(item, language)?.to_owned();
                (supported(media_type, item) && seen.insert(id)).then(|| ExternalSearchCandidate {
                    title_language_fallback: localized_title(item, language)
                        .is_none()
                        .then_some(true),
                    reference: reference(namespace, id),
                    title,
                    authors: Vec::new(),
                    first_publish_year: first_year(item),
                    suggested_edition: None,
                })
            })
            .collect();
        Ok((candidates, response.data["paging"]["next"].is_string()))
    }

    pub(super) async fn preview(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition: Option<&str>,
        credential: &str,
        language: MetadataLanguage,
    ) -> Result<VerifiedPreview, ExternalError> {
        if edition.is_some() {
            return Err(ExternalError::InvalidEdition);
        }
        let (endpoint, namespace) = binding(media_type).ok_or(ExternalError::UnsupportedType)?;
        let id =
            reference_id(reference, namespace).ok_or(ExternalError::InvalidInput("reference"))?;
        let fields = if media_type == MediaType::Anime {
            "media_type,start_date,end_date,status,alternative_titles,num_episodes,source,studios"
        } else {
            "media_type,start_date,end_date,status,alternative_titles,num_volumes,num_chapters,authors{first_name,last_name}"
        };
        let response = self
            .request(
                &format!("{API}/{endpoint}/{id}"),
                &[("fields", fields)],
                credential,
                true,
            )
            .await?;
        normalize(media_type, reference, id, &response.data, language)
            .ok_or_else(|| response.invalid())
    }

    async fn request(
        &self,
        url: &str,
        query: &[(&str, &str)],
        credential: &str,
        lookup: bool,
    ) -> Result<ProviderResponse, ExternalError> {
        let started = Instant::now();
        let response = self
            .transport
            .send(&self.budget, started, |client| {
                client
                    .get(url)
                    .query(query)
                    .header("Accept", "application/json")
                    .header("User-Agent", application_user_agent())
                    .header("X-MAL-CLIENT-ID", credential)
            })
            .await
            .map_err(|error| network_failure(error, started, lookup))?;
        ProviderResponse::decode(response, started)
    }
}

fn binding(media_type: MediaType) -> Option<(&'static str, ExternalNamespace)> {
    match media_type {
        MediaType::Anime => Some(("anime", ExternalNamespace::MalAnime)),
        MediaType::Manga => Some(("manga", ExternalNamespace::MalManga)),
        _ => None,
    }
}

fn normalize(
    media_type: MediaType,
    reference: &ExternalReference,
    id: u64,
    item: &Value,
    language: MetadataLanguage,
) -> Option<VerifiedPreview> {
    if record_id(item) != Some(id) || !supported(media_type, item) {
        return None;
    }
    let release_date = date(item, "start_date");
    let end_date = date(item, "end_date").filter(|end| {
        release_date
            .zip(end.bounds())
            .is_none_or(|(start, (_, latest_end))| {
                start
                    .bounds()
                    .is_some_and(|(earliest_start, _)| earliest_start <= latest_end)
            })
    });
    let state = match item["status"].as_str() {
        Some("finished_airing" | "finished") => Some(ReleaseState::Complete),
        Some("currently_airing" | "currently_publishing") => Some(ReleaseState::Ongoing),
        Some("not_yet_aired" | "not_yet_published") => Some(ReleaseState::Upcoming),
        Some("on_hiatus") => Some(ReleaseState::Hiatus),
        Some("discontinued") => Some(ReleaseState::Canceled),
        _ => None,
    };
    let is_complete = state == Some(ReleaseState::Complete);
    let details = if media_type == MediaType::Anime {
        ExternalOfferedDetails::Anime {
            studios: names(
                item["studios"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|studio| text(&studio["name"], 255).map(str::to_owned)),
            ),
            episodes_count: is_complete.then(|| count(&item["num_episodes"])).flatten(),
            source_material: match item["source"].as_str() {
                Some("original") => Some(SourceMaterial::Original),
                Some("manga" | "4_koma_manga") => Some(SourceMaterial::Manga),
                Some("light_novel") => Some(SourceMaterial::LightNovel),
                Some("novel") => Some(SourceMaterial::NovelOrShortStory),
                Some("visual_novel") => Some(SourceMaterial::VisualNovel),
                Some("game") => Some(SourceMaterial::VideoGame),
                _ => None,
            },
        }
    } else {
        ExternalOfferedDetails::Manga {
            format: match item["media_type"].as_str()? {
                "one_shot" => Some(MangaFormat::OneShot),
                "manga" | "manhwa" | "manhua" => Some(MangaFormat::Series),
                _ => None,
            },
            authors: contributors(item, "Story"),
            illustrators: contributors(item, "Art"),
            chapters_count: is_complete.then(|| count(&item["num_chapters"])).flatten(),
            volume_count: is_complete.then(|| count(&item["num_volumes"])).flatten(),
            demographic: None,
        }
    };
    VerifiedPreview::single_source(
        media_type,
        reference,
        ExternalOfferedFields {
            title: title(item, language)?.to_owned(),
            original_title: text(&item["alternative_titles"]["ja"], 255)
                .filter(|original| Some(*original) != title(item, language))
                .map(str::to_owned),
            release_date,
            end_date,
            release_state: state,
            genres: Vec::new(),
            details,
        },
        first_year(item),
        POLICY,
        CREDIT,
    )
}

fn title(item: &Value, language: MetadataLanguage) -> Option<&str> {
    localized_title(item, language).or_else(|| text(&item["title"], 255))
}

fn localized_title(item: &Value, language: MetadataLanguage) -> Option<&str> {
    text(&item["alternative_titles"][language.code()], 255)
}

fn supported(media_type: MediaType, item: &Value) -> bool {
    match media_type {
        MediaType::Anime => !matches!(item["media_type"].as_str(), Some("music")),
        MediaType::Manga => matches!(
            item["media_type"].as_str(),
            Some("manga" | "one_shot" | "manhwa" | "manhua" | "doujinshi")
        ),
        _ => false,
    }
}

fn names(values: impl Iterator<Item = String>) -> Vec<String> {
    let mut keys = BTreeSet::new();
    values
        .filter(|name| {
            let key = crate::catalog::normalize_title(name);
            !key.is_empty() && keys.insert(key)
        })
        .take(100)
        .collect()
}

fn contributors(item: &Value, role: &str) -> Vec<String> {
    names(
        item["authors"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|entry| {
                if !matches!(entry["role"].as_str(), Some("Story & Art"))
                    && entry["role"].as_str() != Some(role)
                {
                    return None;
                }
                let node = &entry["node"];
                let first = text(&node["first_name"], 255);
                let last = text(&node["last_name"], 255);
                let value = first.into_iter().chain(last).collect::<Vec<_>>().join(" ");
                constrained_text(&value, 255).map(str::to_owned)
            }),
    )
}

fn count(value: &Value) -> Option<i32> {
    i32::try_from(value.as_u64()?)
        .ok()
        .filter(|count| *count > 0)
}

fn date(item: &Value, key: &str) -> Option<PartialDate> {
    PartialDate::from_iso(item[key].as_str()?)
}

fn first_year(item: &Value) -> Option<u16> {
    date(item, "start_date")?.bounds().map(|(start, _)| start.0)
}

fn record_id(item: &Value) -> Option<u64> {
    item["id"].as_u64().filter(|id| *id != 0)
}

fn reference(namespace: ExternalNamespace, id: u64) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::MyAnimeList,
        namespace,
        external_id: id.to_string(),
    }
}

fn reference_id(value: &ExternalReference, namespace: ExternalNamespace) -> Option<u64> {
    let id = value.external_id.parse().ok()?;
    (id != 0 && *value == reference(namespace, id)).then_some(id)
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let endpoint = match reference.namespace {
        ExternalNamespace::MalAnime => "anime",
        ExternalNamespace::MalManga => "manga",
        _ => return None,
    };
    let id = reference_id(reference, reference.namespace)?;
    Some(format!("https://myanimelist.net/{endpoint}/{id}"))
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    source.public_url().is_some()
        && source.attributions.iter().all(|entry| {
            entry.rights_policy == POLICY
                && entry.credit == CREDIT
                && entry.source_url == source.canonical_url
        })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn keeps_localized_titles_and_does_not_import_planned_counts() {
        let reference = reference(ExternalNamespace::MalAnime, 42);
        let mut item = json!({
            "id": 42, "title": "Original title", "media_type": "tv",
            "alternative_titles": {"en": "English title", "ja": "Japanese title"},
            "status": "not_yet_aired", "num_episodes": 12,
            "start_date": "2026-07"
        });
        let preview = normalize(
            MediaType::Anime,
            &reference,
            42,
            &item,
            MetadataLanguage::En,
        )
        .unwrap();
        assert_eq!(preview.offered.title, "English title");
        assert_eq!(
            preview.offered.original_title.as_deref(),
            Some("Japanese title")
        );
        assert_eq!(preview.first_publish_year, Some(2026));
        assert!(matches!(
            preview.offered.details,
            ExternalOfferedDetails::Anime {
                episodes_count: None,
                ..
            }
        ));
        assert!(preview.validate_rights().is_ok());

        item["status"] = json!("finished_airing");
        let preview = normalize(
            MediaType::Anime,
            &reference,
            42,
            &item,
            MetadataLanguage::Fr,
        )
        .unwrap();
        assert_eq!(preview.offered.title, "Original title");
        assert!(matches!(
            preview.offered.details,
            ExternalOfferedDetails::Anime {
                episodes_count: Some(12),
                ..
            }
        ));
    }
}
