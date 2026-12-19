use std::{collections::BTreeSet, time::Duration};

use serde_json::Value;

use crate::network::{application_user_agent, transport::ProviderBudget};

use super::{
    ExternalError, ExternalNamespace, ExternalOfferedDetails, ExternalOfferedFields,
    ExternalProvider, ExternalReference, ExternalSearchCandidate, ExternalSource, Instant,
    MediaType, MetadataLanguage, PartialDate, ProviderResponse, ReleaseState, Transport,
    VerifiedPreview, constrained_text, network_failure, text,
};

const API: &str = "https://api.themoviedb.org/3";
const POLICY: &str = "LicenseRef-TMDB-API-Terms";
const CREDIT: &str = "TMDB";

pub(super) struct Tmdb {
    transport: Transport,
    budget: ProviderBudget,
}

impl Default for Tmdb {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(Duration::from_secs(2)),
        }
    }
}

impl Tmdb {
    pub(super) async fn poster_path(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        credential: &str,
    ) -> Result<Option<String>, ExternalError> {
        let binding = Binding::for_media(media_type).ok_or(ExternalError::UnsupportedType)?;
        let id = binding
            .reference_id(reference)
            .ok_or(ExternalError::InvalidInput("reference"))?;
        let response = self
            .request(&format!("{}/{id}", binding.endpoint), &[], credential, true)
            .await?;
        if response.data["id"].as_u64() != Some(id) {
            return Err(response.invalid());
        }
        Ok(response.data["poster_path"].as_str().map(str::to_owned))
    }

    pub(super) async fn check_credential(&self, credential: &str) -> Result<(), ExternalError> {
        self.request("configuration", &[], credential, false)
            .await?;
        Ok(())
    }

    pub(super) async fn search(
        &self,
        media_type: MediaType,
        query: &str,
        page: u16,
        credential: &str,
        language: MetadataLanguage,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let binding = Binding::for_media(media_type).ok_or(ExternalError::UnsupportedType)?;
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let response = self
            .request(
                &format!("search/{}", binding.endpoint),
                &[
                    ("query", query),
                    ("page", &page.to_string()),
                    ("include_adult", "false"),
                    ("language", locale(language)),
                ],
                credential,
                false,
            )
            .await?;
        search_results(&response.data, binding, page, language).ok_or_else(|| response.invalid())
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
        let binding = Binding::for_media(media_type).ok_or(ExternalError::UnsupportedType)?;
        let id = binding
            .reference_id(reference)
            .ok_or(ExternalError::InvalidInput("reference"))?;
        let response = self
            .request(
                &format!("{}/{id}", binding.endpoint),
                &[("language", locale(language))],
                credential,
                true,
            )
            .await?;
        normalize(&response.data, binding, reference, id).ok_or_else(|| response.invalid())
    }

    async fn request(
        &self,
        path: &str,
        query: &[(&str, &str)],
        credential: &str,
        lookup: bool,
    ) -> Result<ProviderResponse, ExternalError> {
        let started = Instant::now();
        let response = self
            .transport
            .send(&self.budget, started, |client| {
                client
                    .get(format!("{API}/{path}"))
                    .query(query)
                    .bearer_auth(credential)
                    .header("Accept", "application/json")
                    .header("User-Agent", application_user_agent())
            })
            .await
            .map_err(|error| network_failure(error, started, lookup))?;
        ProviderResponse::decode(response, started)
    }
}

#[derive(Clone, Copy)]
struct Binding {
    media_type: MediaType,
    endpoint: &'static str,
    namespace: ExternalNamespace,
    title_key: &'static str,
    original_key: &'static str,
    date_key: &'static str,
}

impl Binding {
    fn for_media(media_type: MediaType) -> Option<Self> {
        let (endpoint, namespace, title_key, original_key, date_key) = match media_type {
            MediaType::Film => (
                "movie",
                ExternalNamespace::TmdbMovie,
                "title",
                "original_title",
                "release_date",
            ),
            MediaType::Series => (
                "tv",
                ExternalNamespace::TmdbTv,
                "name",
                "original_name",
                "first_air_date",
            ),
            _ => return None,
        };
        Some(Self {
            media_type,
            endpoint,
            namespace,
            title_key,
            original_key,
            date_key,
        })
    }

    fn reference(self, id: u64) -> ExternalReference {
        ExternalReference {
            provider: ExternalProvider::Tmdb,
            namespace: self.namespace,
            external_id: id.to_string(),
        }
    }

    fn reference_id(self, reference: &ExternalReference) -> Option<u64> {
        let id = reference.external_id.parse().ok()?;
        (id > 0 && *reference == self.reference(id)).then_some(id)
    }

    fn supported(self, item: &Value) -> bool {
        if item["adult"] == true {
            return false;
        }
        // Keep Japanese animated television in the Anime discovery workflow.
        self.media_type != MediaType::Series
            || item["original_language"] != "ja"
            || !(item["genre_ids"]
                .as_array()
                .into_iter()
                .flatten()
                .any(|id| id == 16)
                || item["genres"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .any(|genre| genre["id"] == 16))
    }

    fn date(self, item: &Value) -> Option<PartialDate> {
        PartialDate::from_iso(item[self.date_key].as_str()?)
    }

    fn title(self, item: &Value) -> Option<&str> {
        text(&item[self.title_key], 255).or_else(|| text(&item[self.original_key], 255))
    }
}

fn locale(language: MetadataLanguage) -> &'static str {
    match language {
        MetadataLanguage::En => "en-US",
        MetadataLanguage::Fr => "fr-FR",
    }
}

fn search_results(
    data: &Value,
    binding: Binding,
    page: u16,
    language: MetadataLanguage,
) -> Option<(Vec<ExternalSearchCandidate>, bool)> {
    if data["page"].as_u64()? != u64::from(page) {
        return None;
    }
    let mut seen = BTreeSet::new();
    let candidates = data["results"]
        .as_array()?
        .iter()
        .take(20)
        .filter_map(|item| {
            let id = item["id"].as_u64().filter(|id| *id != 0)?;
            let title = binding.title(item)?;
            if !binding.supported(item) || !seen.insert(id) {
                return None;
            }
            let title_language_fallback =
                (item["original_language"].as_str().is_some_and(|code| {
                    code != language.code() && text(&item[binding.original_key], 255) == Some(title)
                }))
                .then_some(true);
            Some(ExternalSearchCandidate {
                reference: binding.reference(id),
                title: title.to_owned(),
                authors: Vec::new(),
                first_publish_year: year(binding.date(item)),
                suggested_edition: None,
                title_language_fallback,
            })
        })
        .collect();
    Some((candidates, data["total_pages"].as_u64()? > u64::from(page)))
}

fn normalize(
    data: &Value,
    binding: Binding,
    reference: &ExternalReference,
    id: u64,
) -> Option<VerifiedPreview> {
    if data["id"].as_u64()? != id || !binding.supported(data) {
        return None;
    }
    let title = binding.title(data)?;
    let release_date = binding.date(data);
    let release_state = match (
        binding.media_type,
        data["status"].as_str().unwrap_or_default(),
    ) {
        (MediaType::Film, "Released") | (MediaType::Series, "Ended") => {
            Some(ReleaseState::Complete)
        }
        (MediaType::Series, "Returning Series") if release_date.is_some() => {
            Some(ReleaseState::Ongoing)
        }
        (_, "Canceled") => Some(ReleaseState::Canceled),
        _ => None,
    };
    let complete = release_state == Some(ReleaseState::Complete);
    let end_date = (binding.media_type == MediaType::Series && complete)
        .then(|| PartialDate::from_iso(data["last_air_date"].as_str()?))
        .flatten()
        .filter(|end| {
            release_date
                .zip(end.bounds())
                .is_some_and(|(start, (_, latest_end))| {
                    start
                        .bounds()
                        .is_some_and(|(earliest_start, _)| earliest_start <= latest_end)
                })
        });
    let details = if binding.media_type == MediaType::Film {
        ExternalOfferedDetails::Film {
            directors: Vec::new(),
            duration: positive_count(&data["runtime"]),
            suggested_saga: text(&data["belongs_to_collection"]["name"], 255).map(str::to_owned),
        }
    } else {
        ExternalOfferedDetails::Series {
            seasons_count: complete
                .then(|| positive_count(&data["number_of_seasons"]))
                .flatten(),
            episodes_count: complete
                .then(|| positive_count(&data["number_of_episodes"]))
                .flatten(),
        }
    };
    VerifiedPreview::single_source(
        binding.media_type,
        reference,
        ExternalOfferedFields {
            title: title.to_owned(),
            original_title: text(&data[binding.original_key], 255)
                .filter(|original| *original != title)
                .map(str::to_owned),
            release_date,
            end_date,
            release_state,
            details,
            genres: genres(data),
        },
        year(release_date),
        POLICY,
        CREDIT,
    )
}

fn positive_count(value: &Value) -> Option<i32> {
    i32::try_from(value.as_u64()?)
        .ok()
        .filter(|count| *count > 0)
}

fn year(date: Option<PartialDate>) -> Option<u16> {
    date?.bounds().map(|(start, _)| start.0)
}

fn genres(data: &Value) -> Vec<String> {
    data["genres"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|genre| {
            Some(
                match genre["id"].as_u64()? {
                    28 => "ACTION",
                    12 => "ADVENTURE",
                    16 => "ANIMATION",
                    35 => "COMEDY",
                    80 => "CRIME",
                    99 => "DOCUMENTARY",
                    18 => "DRAMA",
                    10751 => "FAMILY",
                    14 => "FANTASY",
                    36 => "HISTORICAL",
                    27 => "HORROR",
                    9648 => "MYSTERY",
                    10749 => "ROMANCE",
                    878 => "SCI-FI",
                    53 => "THRILLER",
                    10752 => "WAR",
                    37 => "WESTERN",
                    _ => return None,
                }
                .to_owned(),
            )
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let binding = Binding::for_media(match reference.namespace {
        ExternalNamespace::TmdbMovie => MediaType::Film,
        ExternalNamespace::TmdbTv => MediaType::Series,
        _ => return None,
    })?;
    let id = binding.reference_id(reference)?;
    Some(format!(
        "https://www.themoviedb.org/{}/{id}",
        binding.endpoint
    ))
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
    fn search_checks_page_identity_and_excludes_japanese_animation_in_series() {
        let binding = Binding::for_media(MediaType::Series).unwrap();
        let data = json!({"page": 2, "total_pages": 4, "results": [
            {"id": 41, "name": "Anime", "genre_ids": [16], "original_language": "ja"},
            {"id": 42, "name": "Series", "genre_ids": [], "first_air_date": "2023-02-01"},
            {"id": 42, "name": "Duplicate"},
            {"id": 0, "name": "Invalid"}
        ]});
        assert!(search_results(&data, binding, 1, MetadataLanguage::En).is_none());
        let (results, more) = search_results(&data, binding, 2, MetadataLanguage::En).unwrap();
        assert_eq!(results.len(), 1);
        assert!(more);
        assert_eq!(results[0].reference, binding.reference(42));
        assert_eq!(results[0].first_publish_year, Some(2023));
    }

    #[test]
    fn preview_preserves_facts_and_checks_reference_and_rights() {
        let binding = Binding::for_media(MediaType::Film).unwrap();
        let reference = binding.reference(42);
        let data = json!({"id": 42, "title": "Le film", "original_title": "The film",
            "release_date": "2024-01-03", "runtime": 140, "status": "Released",
            "genres": [{"id": 28}], "overview": "Editorial text", "poster_path": "/poster.jpg"});
        assert!(normalize(&data, binding, &reference, 43).is_none());
        let preview = normalize(&data, binding, &reference, 42).unwrap();
        assert_eq!(preview.offered.title, "Le film");
        assert_eq!(preview.offered.original_title.as_deref(), Some("The film"));
        assert_eq!(preview.offered.genres, ["ACTION"]);
        assert!(preview.validate_rights().is_ok());
        assert_eq!(
            reference.public_url().as_deref(),
            Some("https://www.themoviedb.org/movie/42")
        );
        let mut spoof = reference;
        spoof.external_id = "42?redirect=1".into();
        assert!(spoof.public_url().is_none());
    }

    #[test]
    fn open_series_does_not_offer_planned_totals_or_end_date() {
        let binding = Binding::for_media(MediaType::Series).unwrap();
        let reference = binding.reference(42);
        let data = json!({"id": 42, "name": "The series", "status": "Returning Series",
            "first_air_date": "2020-01-02", "last_air_date": "2021-01-02",
            "number_of_episodes": 25, "number_of_seasons": 2});
        let preview = normalize(&data, binding, &reference, 42).unwrap();
        assert_eq!(preview.offered.release_state, Some(ReleaseState::Ongoing));
        assert!(preview.offered.end_date.is_none());
        assert!(matches!(
            preview.offered.details,
            ExternalOfferedDetails::Series {
                episodes_count: None,
                seasons_count: None
            }
        ));
    }
}
