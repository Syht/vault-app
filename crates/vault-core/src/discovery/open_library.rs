use serde_json::Value;
use tokio::time::Instant;

use crate::catalog::{MediaType, PartialDate, identity::contributor_key};
use crate::network::transport::ProviderBudget;
use crate::network::{
    OPEN_LIBRARY_SEARCH_FIELDS, OPEN_LIBRARY_SEARCH_URL, PROJECT_CONTACT,
    identified_open_library_client, open_library_id,
};

use super::search_cache::SearchCache;
use super::{
    ExternalAttribution, ExternalEditionHint, ExternalError, ExternalFieldCode, ExternalNamespace,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalProvider, ExternalReference,
    ExternalSearchCandidate, ExternalSource, MetadataLanguage, ProviderResponse, Transport,
    VerifiedPreview, busy, constrained_text, network_failure, text,
};

const BASE_URL: &str = "https://openlibrary.org";
const POLICY: &str = "LicenseRef-OpenLibrary-Factual-Metadata";
const CREDIT: &str = "Open Library";
const WORK_FIELDS: &str = "key,title,author_name,first_publish_year";
const COMICS_WORK_FIELDS: &str = "key,title,author_name,first_publish_year,subject";
const SEARCH_LIMIT: usize = 12;

pub(super) struct OpenLibrary {
    transport: Transport,
    client: Option<ClientIdentity>,
    operation: tokio::sync::Mutex<()>,
    cache: SearchCache,
}

struct ClientIdentity {
    user_agent: String,
    budget: ProviderBudget,
}

impl Default for OpenLibrary {
    fn default() -> Self {
        Self::with_contact(option_env!("VAULT_OPEN_LIBRARY_CONTACT").or(Some(PROJECT_CONTACT)))
    }
}

impl OpenLibrary {
    fn with_contact(contact: Option<&str>) -> Self {
        Self {
            transport: Transport::default(),
            client: identified_open_library_client(contact).map(|(user_agent, interval)| {
                ClientIdentity {
                    user_agent,
                    budget: ProviderBudget::new(interval),
                }
            }),
            operation: tokio::sync::Mutex::new(()),
            cache: SearchCache::default(),
        }
    }

    pub(super) async fn search(
        &self,
        media_type: MediaType,
        query: &str,
        page: u16,
        language: MetadataLanguage,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let cache_key = format!("{}:{page}:{query}", language.code());
        let started = Instant::now();
        let client = self
            .client
            .as_ref()
            .ok_or(ExternalError::ProviderUnconfigured)?;
        if let Some(result) = self.cache.get(media_type, &cache_key, started) {
            return Ok(result);
        }
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        if let Some(result) = self.cache.get(media_type, &cache_key, Instant::now()) {
            return Ok(result);
        }

        let comics_fields;
        let (lookup, fields) = if media_type == MediaType::Comics {
            let quoted = query.replace('\\', "\\\\").replace('"', "\\\"");
            comics_fields = format!("{OPEN_LIBRARY_SEARCH_FIELDS},subject");
            (
                (
                    "q",
                    format!(
                        r#"title:"{quoted}" AND (subject:"comics" OR subject:"graphic novels" OR subject:"bandes dessinées")"#
                    ),
                ),
                comics_fields.as_str(),
            )
        } else {
            (("title", query.to_owned()), OPEN_LIBRARY_SEARCH_FIELDS)
        };
        let response = self
            .get(
                client,
                OPEN_LIBRARY_SEARCH_URL,
                &[
                    (lookup.0, &lookup.1),
                    ("fields", fields),
                    ("lang", language.code()),
                    ("limit", &SEARCH_LIMIT.to_string()),
                    ("page", &page.to_string()),
                ],
                started,
                false,
            )
            .await?;
        let documents =
            documents(&response.data, SEARCH_LIMIT).ok_or_else(|| response.invalid())?;
        let mut candidates = Vec::new();
        for candidate in documents
            .iter()
            .filter(|document| media_type != MediaType::Comics || is_comics(document))
            .filter_map(search_candidate)
        {
            if !candidates
                .iter()
                .any(|existing: &ExternalSearchCandidate| existing.reference == candidate.reference)
            {
                candidates.push(candidate);
            }
        }
        if media_type != MediaType::Comics && !documents.is_empty() && candidates.is_empty() {
            return Err(response.invalid());
        }
        let more = response.data["numFound"]
            .as_u64()
            .or_else(|| response.data["num_found"].as_u64())
            .is_some_and(|total| total > u64::from(page) * SEARCH_LIMIT as u64);
        let result = (candidates, more);
        self.cache
            .insert(media_type, &cache_key, result.clone(), Instant::now());
        Ok(result)
    }

    pub(super) async fn preview(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition_id: Option<&str>,
    ) -> Result<VerifiedPreview, ExternalError> {
        let work_id = work_id(&reference.external_id)
            .filter(|_| reference.namespace == ExternalNamespace::Work)
            .ok_or(ExternalError::InvalidInput("reference"))?;
        let edition_id = edition_id
            .map(|id| self::edition_id(id).ok_or(ExternalError::InvalidEdition))
            .transpose()?;
        let started = Instant::now();
        let client = self
            .client
            .as_ref()
            .ok_or(ExternalError::ProviderUnconfigured)?;
        let _operation = self.operation.try_lock().map_err(|_| busy(started))?;
        let query = format!("key:\"/works/{work_id}\"");
        let fields = if media_type == MediaType::Comics {
            COMICS_WORK_FIELDS
        } else {
            WORK_FIELDS
        };
        let response = self
            .get(
                client,
                OPEN_LIBRARY_SEARCH_URL,
                &[("q", &query), ("fields", fields), ("limit", "1")],
                started,
                true,
            )
            .await?;
        let documents = documents(&response.data, 1).ok_or_else(|| response.invalid())?;
        let work = documents.first().ok_or(ExternalError::NotFound)?;
        let mut verified = if media_type == MediaType::Comics {
            if !is_comics(work) || work["key"].as_str().and_then(self::work_id) != Some(work_id) {
                return Err(ExternalError::UnsupportedType);
            }
            let year = year(work);
            VerifiedPreview::single_source(
                media_type,
                reference,
                ExternalOfferedFields {
                    title: text(&work["title"], 255)
                        .ok_or_else(|| response.invalid())?
                        .to_owned(),
                    original_title: None,
                    release_date: year
                        .and_then(|year| PartialDate::from_iso(&format!("{year:04}"))),
                    end_date: None,
                    release_state: None,
                    genres: Vec::new(),
                    details: ExternalOfferedDetails::Comics {
                        format: None,
                        writers: Vec::new(),
                        volume_count: None,
                        illustrators: Vec::new(),
                        colorists: Vec::new(),
                        publisher: None,
                    },
                },
                year,
                POLICY,
                CREDIT,
            )
            .ok_or_else(|| response.invalid())?
        } else {
            work_preview(work, work_id).ok_or_else(|| response.invalid())?
        };
        if let Some(edition_id) = edition_id {
            let url = format!("{}/books/{edition_id}.json", BASE_URL);
            let response = self.get(client, &url, &[], started, true).await?;
            add_edition(&mut verified, response, edition_id)?;
        }
        Ok(verified)
    }

    async fn get(
        &self,
        client: &ClientIdentity,
        endpoint: &str,
        query: &[(&str, &str)],
        started: Instant,
        lookup: bool,
    ) -> Result<ProviderResponse, ExternalError> {
        let response = self
            .transport
            .get(&client.budget, endpoint, query, &client.user_agent, started)
            .await
            .map_err(|failure| network_failure(failure, started, lookup))?;
        ProviderResponse::decode(response, started)
    }
}

fn documents(value: &Value, limit: usize) -> Option<&[Value]> {
    value
        .get("docs")?
        .as_array()
        .filter(|docs| docs.len() <= limit)
        .map(Vec::as_slice)
}

fn is_comics(document: &Value) -> bool {
    let mut supported = false;
    for subject in document["subject"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
    {
        let subject = subject.to_lowercase();
        if matches!(subject.as_str(), "manga" | "manhwa" | "manhua") {
            return false;
        }
        supported |= matches!(
            subject.as_str(),
            "comics"
                | "comic books"
                | "comic books, strips, etc."
                | "graphic novels"
                | "bandes dessinées"
        );
    }
    supported
}

fn search_candidate(document: &Value) -> Option<ExternalSearchCandidate> {
    Some(ExternalSearchCandidate {
        title_language_fallback: None,
        reference: reference(work_id(document["key"].as_str()?)?, ExternalNamespace::Work),
        title: text(&document["title"], 255)?.to_owned(),
        authors: authors(document),
        first_publish_year: year(document),
        suggested_edition: suggested_edition(&document["editions"]["docs"][0]),
    })
}

fn suggested_edition(edition: &Value) -> Option<ExternalEditionHint> {
    Some(ExternalEditionHint {
        external_id: edition_id(edition["key"].as_str()?)?.to_owned(),
        title: text(&edition["title"], 255)?.to_owned(),
        language: text(&edition["language"][0], 16).map(str::to_owned),
    })
}

fn work_preview(document: &Value, expected: &str) -> Option<VerifiedPreview> {
    if work_id(document["key"].as_str()?)? != expected {
        return None;
    }
    let title = text(&document["title"], 255)?.to_owned();
    let authors = authors(document);
    let release_date = year(document).and_then(|year| PartialDate::from_iso(&format!("{year:04}")));
    let reference = reference(expected, ExternalNamespace::Work);
    let mut fields = vec![ExternalFieldCode::Title];
    if !authors.is_empty() {
        fields.push(ExternalFieldCode::Author);
    }
    if release_date.is_some() {
        fields.push(ExternalFieldCode::ReleaseDate);
    }
    let source = source(reference.clone(), fields)?;
    Some(VerifiedPreview {
        media_type: MediaType::Book,
        reference,
        edition_id: None,
        offered: ExternalOfferedFields {
            title,
            original_title: None,
            release_date,
            end_date: None,
            release_state: None,
            genres: Vec::new(),
            details: ExternalOfferedDetails::Book {
                authors,
                edition: None,
                page_count: None,
            },
        },
        first_publish_year: year(document),
        sources: vec![source],
    })
}

fn add_edition(
    preview: &mut VerifiedPreview,
    response: ProviderResponse,
    expected: &str,
) -> Result<(), ExternalError> {
    let edition = &response.data;
    if edition["key"].as_str().and_then(edition_id) != Some(expected) {
        return Err(response.invalid());
    }
    let belongs = edition["works"].as_array().is_some_and(|works| {
        matches!(works.as_slice(), [work] if work["key"].as_str().and_then(work_id) == Some(preview.reference.external_id.as_str()))
    });
    if !belongs {
        return Err(ExternalError::InvalidEdition);
    }
    preview.edition_id = Some(expected.to_owned());
    if preview.media_type == MediaType::Comics {
        let reference = reference(expected, ExternalNamespace::Edition);
        preview
            .sources
            .push(source(reference, []).ok_or_else(|| response.invalid())?);
        return Ok(());
    }
    let ExternalOfferedDetails::Book {
        edition: offered_edition,
        page_count,
        ..
    } = &mut preview.offered.details
    else {
        return Err(response.invalid());
    };
    *offered_edition = text(&edition["edition_name"], 255).map(str::to_owned);
    *page_count = edition["number_of_pages"]
        .as_i64()
        .and_then(|pages| i32::try_from(pages).ok())
        .filter(|&pages| pages > 0);
    let reference = reference(expected, ExternalNamespace::Edition);
    let fields = [
        offered_edition.as_ref().map(|_| ExternalFieldCode::Edition),
        page_count.map(|_| ExternalFieldCode::PageCount),
    ];
    preview
        .sources
        .push(source(reference, fields.into_iter().flatten()).ok_or_else(|| response.invalid())?);
    Ok(())
}

fn reference(id: &str, namespace: ExternalNamespace) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::OpenLibrary,
        namespace,
        external_id: id.to_owned(),
    }
}

fn source(
    reference: ExternalReference,
    fields: impl IntoIterator<Item = ExternalFieldCode>,
) -> Option<ExternalSource> {
    let canonical_url = public_url(&reference)?;
    let attributions = fields
        .into_iter()
        .map(|field| ExternalAttribution {
            field,
            source_url: canonical_url.clone(),
            rights_policy: POLICY.to_owned(),
            credit: CREDIT.to_owned(),
            modified: false,
        })
        .collect();
    Some(ExternalSource {
        reference,
        canonical_url,
        verified_at: None,
        attributions,
    })
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let (path, id) = match reference.namespace {
        ExternalNamespace::Work => ("works", work_id(&reference.external_id)),
        ExternalNamespace::Edition => ("books", edition_id(&reference.external_id)),
        _ => return None,
    };
    let id = id.filter(|id| *id == reference.external_id)?;
    Some(format!("{BASE_URL}/{path}/{id}"))
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    let reference = &source.reference;
    source.public_url().is_some()
        && source.attributions.iter().all(|attribution| {
            attribution.rights_policy == POLICY
                && attribution.credit == CREDIT
                && attribution.source_url == source.canonical_url
                && matches!(
                    (reference.namespace, attribution.field),
                    (
                        ExternalNamespace::Work,
                        ExternalFieldCode::Title
                            | ExternalFieldCode::Author
                            | ExternalFieldCode::ReleaseDate
                    ) | (
                        ExternalNamespace::Edition,
                        ExternalFieldCode::Edition | ExternalFieldCode::PageCount
                    )
                )
        })
}

fn authors(work: &Value) -> Vec<String> {
    let Some(authors) = work["author_name"]
        .as_array()
        .filter(|names| names.len() <= 100)
    else {
        return Vec::new();
    };
    let Some(names) = authors
        .iter()
        .map(|author| text(author, 255))
        .collect::<Option<Vec<_>>>()
    else {
        return Vec::new();
    };
    let mut keys = std::collections::BTreeSet::new();
    names
        .into_iter()
        .filter(|name| keys.insert(contributor_key(name)))
        .map(str::to_owned)
        .collect()
}

fn year(work: &Value) -> Option<u16> {
    work["first_publish_year"]
        .as_u64()
        .filter(|year| (1..=9999).contains(year))
        .map(|year| year as u16)
}

fn work_id(key: &str) -> Option<&str> {
    open_library_id(key, "/works/", 'W')
}

fn edition_id(key: &str) -> Option<&str> {
    open_library_id(key, "/books/", 'M')
}

#[cfg(test)]
pub(crate) fn test_preview(id: &str, title: &str, edition: Option<&str>) -> VerifiedPreview {
    use serde_json::json;

    let mut verified = work_preview(
        &json!({
            "key": format!("/works/{id}"),
            "title": title,
            "author_name": ["A. Writer"],
            "first_publish_year": 1980,
            "description": "Excluded provider prose",
        }),
        id,
    )
    .unwrap();
    if let Some(edition) = edition {
        add_edition(
            &mut verified,
            ProviderResponse {
                data: json!({
                    "key": format!("/books/{edition}"),
                    "works": [{"key": format!("/works/{id}")}],
                    "edition_name": "Revised",
                    "number_of_pages": 240,
                }),
                status: 200,
                started: Instant::now(),
            },
            edition,
        )
        .unwrap();
    }
    verified
}

#[cfg(test)]
mod tests;
