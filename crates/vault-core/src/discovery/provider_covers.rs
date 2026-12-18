use std::time::Duration;

use reqwest::Url;
use tokio::time::Instant;

use super::{
    Discovery, ExternalError, ExternalNamespace, ExternalPreviewBinding, ExternalProvider,
    ExternalReference, MediaType, ProviderResponse, Transport, network_failure,
};
use crate::covers::{CoverProvenance, PreparedCover, prepare_cover};
use crate::network::transport::ProviderBudget;
use crate::profiles::{ProfileContext, ProfileError, Profiles};

const WIKIDATA_API: &str = "https://www.wikidata.org/w/api.php";
const COMMONS_API: &str = "https://commons.wikimedia.org/w/api.php";

pub(super) struct ProviderCovers {
    transport: Transport,
    budget: ProviderBudget,
    thumbnails: tokio::sync::Semaphore,
}

impl Default for ProviderCovers {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(Duration::from_millis(250)),
            thumbnails: tokio::sync::Semaphore::new(2),
        }
    }
}

impl Discovery {
    /// Fetch an attributed thumbnail without preparing a cover for persistence.
    pub async fn external_thumbnail(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        credential: Option<&str>,
    ) -> Result<Option<ExternalThumbnail>, ExternalError> {
        if reference.public_url().is_none() {
            return Ok(None);
        }
        let Ok(_permit) = self.provider_covers.thumbnails.try_acquire() else {
            return Ok(None);
        };
        let Some(poster) = self
            .cover_candidate(media_type, reference, None, credential, true)
            .await?
        else {
            return Ok(None);
        };
        let image = self.provider_covers.image(&poster).await?;
        if image.bytes().len() > 128 * 1024 {
            return Ok(None);
        }
        Ok(Some(ExternalThumbnail {
            jpeg: image.bytes().to_vec(),
            source_url: poster.source.into(),
            credit: poster.credit,
            rights_policy: poster.policy,
        }))
    }

    /// Prepare a verified shared cover outside the catalog transaction.
    pub async fn prepare_external_cover(
        &self,
        profiles: &Profiles,
        binding: &ExternalPreviewBinding,
        credential: Option<&str>,
    ) -> Result<Option<(PreparedCover, Option<ProfileContext>)>, ExternalError> {
        let (lease, preview) = self.snapshots.lease_for_rebind(binding)?;
        let context = profiles.get().await?.active;
        if context.as_ref() != lease.context() {
            return Err(ProfileError::StaleContext.into());
        }
        let Some(poster) = self
            .cover_candidate(
                preview.media_type,
                &preview.reference,
                binding.edition_id.as_deref(),
                credential,
                false,
            )
            .await?
        else {
            return Ok(None);
        };
        let image = self.provider_covers.image(&poster).await?;
        if profiles.get().await?.active != context {
            return Err(ProfileError::StaleContext.into());
        }
        let edition = binding.edition_id.as_deref();
        let source = preview
            .sources
            .iter()
            .find(|source| match edition {
                Some(id) if preview.reference.provider == ExternalProvider::OpenLibrary => {
                    source.reference.namespace == ExternalNamespace::Edition
                        && source.reference.external_id == id
                }
                _ => source.reference == preview.reference,
            })
            .ok_or(ExternalError::RightsUnavailable)?;
        let verified_at = source
            .verified_at
            .clone()
            .ok_or(ExternalError::RightsUnavailable)?;
        Ok(Some((
            image.from_provider(CoverProvenance {
                reference: source.reference.clone(),
                source_url: poster.source.into(),
                credit: poster.credit,
                rights_policy: poster.policy.into(),
                verified_at,
            }),
            context,
        )))
    }

    async fn cover_candidate(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition: Option<&str>,
        credential: Option<&str>,
        thumbnail: bool,
    ) -> Result<Option<Poster>, ExternalError> {
        let Some(source) = reference.public_url().and_then(|url| Url::parse(&url).ok()) else {
            return Ok(None);
        };
        let (image, source, credit, policy) = match (reference.provider, media_type) {
            (ExternalProvider::Wikidata, MediaType::Film) => {
                return self
                    .provider_covers
                    .poster(
                        &reference.external_id,
                        if thumbnail { "120" } else { "240" },
                    )
                    .await;
            }
            (ExternalProvider::Tmdb, MediaType::Film | MediaType::Series) => {
                let Some(secret) = credential else {
                    return Ok(None);
                };
                let path = self.tmdb.poster_path(media_type, reference, secret).await?;
                let image = path.as_deref().and_then(|path| {
                    let name = path.strip_prefix('/')?;
                    if name.len() > 128
                        || !name.ends_with(".jpg")
                        || !name.bytes().all(|byte| {
                            byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.')
                        })
                    {
                        return None;
                    }
                    Url::parse(&format!("https://image.tmdb.org/t/p/w154/{name}")).ok()
                });
                (image, source, "TMDB", "LicenseRef-TMDB-Personal-Cover")
            }
            (ExternalProvider::Tvmaze, MediaType::Series) => {
                let endpoint = format!("https://api.tvmaze.com/shows/{}", reference.external_id);
                let started = Instant::now();
                let reply = self.provider_covers.fetch(&endpoint, &[], started).await?;
                let data = ProviderResponse::decode(reply, started)?.data;
                if data["id"].as_u64() != reference.external_id.parse::<u64>().ok() {
                    return Ok(None);
                }
                let image = data["image"]["medium"].as_str().and_then(|url| {
                    fixed_url(url, "static.tvmaze.com", "/uploads/images/medium_portrait/")
                });
                (image, source, "TVmaze", "LicenseRef-TVmaze-Personal-Cover")
            }
            (ExternalProvider::MangaUpdates, MediaType::Manga) => {
                let url = self.manga_updates.cover_url(reference, thumbnail).await?;
                let image = url
                    .as_deref()
                    .and_then(|url| fixed_url(url, "cdn.mangaupdates.com", "/image/"));
                (
                    image,
                    source,
                    "MangaUpdates",
                    "LicenseRef-MangaUpdates-Personal-Cover",
                )
            }
            (ExternalProvider::MyAnimeList, MediaType::Anime | MediaType::Manga) => {
                let Some(secret) = credential else {
                    return Ok(None);
                };
                let url = self
                    .my_anime_list
                    .cover_url(media_type, reference, secret)
                    .await?;
                let image = url
                    .as_deref()
                    .and_then(|url| fixed_url(url, "cdn.myanimelist.net", "/images/"));
                (
                    image,
                    source,
                    "MyAnimeList",
                    "LicenseRef-MyAnimeList-Personal-Cover",
                )
            }
            (ExternalProvider::OpenLibrary, MediaType::Book | MediaType::Comics) => {
                let source = if let Some(id) = edition {
                    ExternalReference {
                        provider: reference.provider,
                        namespace: ExternalNamespace::Edition,
                        external_id: id.to_owned(),
                    }
                    .public_url()
                    .and_then(|url| Url::parse(&url).ok())
                } else {
                    Some(source)
                };
                let Some(source) = source else {
                    return Ok(None);
                };
                let endpoint = format!("{source}.json");
                let started = Instant::now();
                let reply = self.provider_covers.fetch(&endpoint, &[], started).await?;
                let data = ProviderResponse::decode(reply, started)?.data;
                let expected_work = format!("/works/{}", reference.external_id);
                if data["key"].as_str() != Some(source.path())
                    || (edition.is_some()
                        && !data["works"].as_array().is_some_and(|works| {
                            matches!(works.as_slice(), [work] if work["key"].as_str() == Some(expected_work.as_str()))
                        }))
                {
                    return Ok(None);
                }
                let image = data["covers"][0]
                    .as_u64()
                    .filter(|id| *id != 0)
                    .and_then(|id| {
                        let size = if thumbnail { 'S' } else { 'M' };
                        Url::parse(&format!(
                            "https://covers.openlibrary.org/b/id/{id}-{size}.jpg?default=false"
                        ))
                        .ok()
                    });
                (
                    image,
                    source,
                    "Open Library",
                    "LicenseRef-OpenLibrary-Personal-Cover",
                )
            }
            _ => return Ok(None),
        };
        Ok(image.map(|image| Poster {
            image,
            source,
            credit: credit.into(),
            policy,
        }))
    }
}

#[derive(serde::Serialize)]
pub struct ExternalThumbnail {
    pub jpeg: Vec<u8>,
    pub source_url: String,
    pub credit: String,
    pub rights_policy: &'static str,
}

impl ProviderCovers {
    async fn image(&self, poster: &Poster) -> Result<PreparedCover, ExternalError> {
        let response = self
            .fetch(poster.image.as_str(), &[], Instant::now())
            .await?;
        tokio::task::spawn_blocking(move || prepare_cover(&response.body))
            .await
            .map_err(|_| ProfileError::Internal)?
            .map_err(|_| ExternalError::RightsUnavailable)
    }

    async fn fetch(
        &self,
        endpoint: &str,
        query: &[(&str, &str)],
        started: Instant,
    ) -> Result<crate::network::transport::TransportResponse, ExternalError> {
        self.transport
            .get(
                &self.budget,
                endpoint,
                query,
                "Vault desktop catalog",
                started,
            )
            .await
            .map_err(|failure| network_failure(failure, started, true))
    }

    async fn poster(&self, id: &str, width: &str) -> Result<Option<Poster>, ExternalError> {
        let started = Instant::now();
        let data = self
            .fetch(
                WIKIDATA_API,
                &[
                    ("action", "wbgetclaims"),
                    ("entity", id),
                    ("property", "P3383"),
                    ("format", "json"),
                ],
                started,
            )
            .await?;
        let response = ProviderResponse::decode(data, started)?;
        let Some(statements) = response.data["claims"]["P3383"].as_array() else {
            return Ok(None);
        };
        let preferred = statements
            .iter()
            .any(|statement| statement["rank"] == "preferred");
        let mut files = statements
            .iter()
            .filter(|statement| {
                statement["rank"] == if preferred { "preferred" } else { "normal" }
                    && statement["qualifiers"].is_null()
            })
            .filter_map(|statement| statement["mainsnak"]["datavalue"]["value"].as_str());
        let Some(name) = files.next() else {
            return Ok(None);
        };
        if files.any(|other| other != name) || name.contains('|') || name.len() > 255 {
            return Ok(None);
        }
        let title = format!("File:{name}");
        let data = self
            .fetch(
                COMMONS_API,
                &[
                    ("action", "query"),
                    ("titles", &title),
                    ("prop", "imageinfo"),
                    ("iiprop", "url|extmetadata"),
                    ("iiurlwidth", width),
                    (
                        "iiextmetadatafilter",
                        "LicenseShortName|LicenseUrl|Artist|Restrictions",
                    ),
                    ("format", "json"),
                    ("formatversion", "2"),
                ],
                started,
            )
            .await?;
        let response = ProviderResponse::decode(data, started)?;
        let info = &response.data["query"]["pages"][0]["imageinfo"][0];
        Ok(eligible_poster(info))
    }
}

struct Poster {
    image: Url,
    source: Url,
    credit: String,
    policy: &'static str,
}

fn eligible_poster(info: &serde_json::Value) -> Option<Poster> {
    let metadata = &info["extmetadata"];
    let (policy, license_path) = match metadata["LicenseShortName"]["value"].as_str()? {
        "CC0" => ("CC0-1.0", "/publicdomain/zero/1.0"),
        "CC BY 4.0" => ("CC-BY-4.0", "/licenses/by/4.0"),
        "CC BY-SA 4.0" => ("CC-BY-SA-4.0", "/licenses/by-sa/4.0"),
        _ => return None,
    };
    let license = Url::parse(metadata["LicenseUrl"]["value"].as_str()?).ok()?;
    let suffix = license.path().strip_prefix(license_path)?;
    if !matches!(license.scheme(), "http" | "https")
        || !fixed_origin(&license, "creativecommons.org")
        || license.query().is_some()
        || !matches!(suffix, "" | "/" | "/deed.en")
    {
        return None;
    }
    if metadata["Restrictions"]["value"]
        .as_str()
        .is_some_and(|value| !value.trim().is_empty())
    {
        return None;
    }
    let credit = metadata["Artist"]["value"].as_str()?.trim();
    if credit.is_empty()
        || credit.len() > 512
        || credit.contains(['<', '>'])
        || credit.chars().any(char::is_control)
    {
        return None;
    }
    let source = fixed_url(
        info["descriptionurl"].as_str()?,
        "commons.wikimedia.org",
        "/wiki/File:",
    )?;
    let mut image = Url::parse(info["thumburl"].as_str()?).ok()?;
    let allowed_path = (fixed_origin(&image, "thumb.wikimedia.org")
        && image.path().starts_with("/wikipedia/commons/thumb/"))
        || (fixed_origin(&image, "upload.wikimedia.org")
            && image.path().starts_with("/wikipedia/commons/"));
    if image.scheme() != "https"
        || !allowed_path
        || !image.query_pairs().all(|(key, value)| {
            matches!(
                (key.as_ref(), value.as_ref()),
                ("utm_source", "commons.wikimedia.org")
                    | ("utm_campaign", "imageinfo")
                    | ("utm_content", "thumbnail")
            )
        })
    {
        return None;
    }
    image.set_query(None);
    Some(Poster {
        image,
        source,
        credit: credit.into(),
        policy,
    })
}

fn fixed_url(value: &str, host: &str, prefix: &str) -> Option<Url> {
    let url = Url::parse(value).ok()?;
    (url.scheme() == "https"
        && fixed_origin(&url, host)
        && url.path().starts_with(prefix)
        && url.query().is_none())
    .then_some(url)
}

fn fixed_origin(url: &Url, host: &str) -> bool {
    url.host_str() == Some(host)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_uses_attributed_covers_with_a_verified_license_and_fixed_urls() {
        let mut info = json!({
            "descriptionurl": "https://commons.wikimedia.org/wiki/File:Test.jpg",
            "thumburl": "https://upload.wikimedia.org/wikipedia/commons/a/a0/Test.jpg",
            "extmetadata": {
                "LicenseShortName": {"value": "CC BY 4.0"},
                "LicenseUrl": {"value": "https://creativecommons.org/licenses/by/4.0/"},
                "Artist": {"value": "Artist"},
                "Restrictions": {"value": ""}
            }
        });
        assert!(eligible_poster(&info).is_some());
        info["extmetadata"]["Restrictions"]["value"] = json!("copyright");
        assert!(eligible_poster(&info).is_none());
        assert!(
            fixed_url(
                "https://upload.wikimedia.org@example.com/wikipedia/commons/x",
                "upload.wikimedia.org",
                "/wikipedia/commons/"
            )
            .is_none()
        );
    }

    #[test]
    fn normalizes_commons_thumbnail_tracking_and_a_cc0_deed_url() {
        let mut info = json!({
            "descriptionurl": "https://commons.wikimedia.org/wiki/File:THE_OLD_SILO_FARM_(2009)_by_Alvin_Soprano.png",
            "thumburl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Test.png/500px-Test.png?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail",
            "extmetadata": {
                "LicenseShortName": {"value": "CC0"},
                "LicenseUrl": {"value": "http://creativecommons.org/publicdomain/zero/1.0/deed.en"},
                "Artist": {"value": "Emma Gabriel Davison"},
                "Restrictions": {"value": ""}
            }
        });
        let poster = eligible_poster(&info).unwrap();
        assert_eq!(poster.policy, "CC0-1.0");
        assert_eq!(poster.image.query(), None);
        info["thumburl"] =
            json!("https://thumb.wikimedia.org/wikipedia/commons/thumb/Test.png?source=other");
        assert!(eligible_poster(&info).is_none());
    }
}
