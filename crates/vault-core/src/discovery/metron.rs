use std::{collections::BTreeSet, time::Duration};

use serde_json::Value;
use tokio::time::Instant;

use crate::{
    catalog::{ComicsFormat, MediaType, PartialDate, ReleaseState},
    network::{
        application_user_agent,
        transport::{ProviderBudget, Transport},
    },
};

use super::{
    ExternalError, ExternalNamespace, ExternalOfferedDetails, ExternalOfferedFields,
    ExternalProvider, ExternalReference, ExternalSearchCandidate, ExternalSource, ProviderResponse,
    VerifiedPreview, constrained_text, network_failure,
};

const ROOT: &str = "https://metron.cloud/api/series/";
const CREDIT: &str = "Metron";
const POLICY: &str = "CC-BY-SA-4.0";

pub(super) struct Metron {
    transport: Transport,
    budget: ProviderBudget,
}

impl Default for Metron {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::rolling(20, Duration::from_secs(60)),
        }
    }
}

impl Metron {
    pub(super) async fn search(
        &self,
        query: &str,
        page: u16,
        credential: &str,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let query = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let response = self.request(ROOT, Some((query, page)), credential).await?;
        let results = response.data["results"]
            .as_array()
            .ok_or_else(|| response.invalid())?;
        let mut ids = BTreeSet::new();
        let candidates: Vec<_> = results
            .iter()
            .filter_map(|row| {
                let id = row["id"].as_u64().filter(|id| *id != 0)?;
                let title = title(row)?;
                ids.insert(id).then(|| ExternalSearchCandidate {
                    title_language_fallback: None,
                    title,
                    first_publish_year: year(&row["year_began"]),
                    reference: reference(id),
                    authors: Vec::new(),
                    suggested_edition: None,
                })
            })
            .collect();
        let partial = response.data["next"].is_string();
        Ok((candidates, partial))
    }

    pub(super) async fn preview(
        &self,
        reference: &ExternalReference,
        edition: Option<&str>,
        credential: &str,
    ) -> Result<VerifiedPreview, ExternalError> {
        if edition.is_some() {
            return Err(ExternalError::InvalidEdition);
        }
        let url = public_url(reference).ok_or(ExternalError::InvalidInput("reference"))?;
        let response = self.request(&url, None, credential).await?;
        verified(reference, &response.data).ok_or_else(|| response.invalid())
    }

    async fn request(
        &self,
        url: &str,
        query: Option<(&str, u16)>,
        credential: &str,
    ) -> Result<ProviderResponse, ExternalError> {
        let started = Instant::now();
        let response = self
            .transport
            .send(&self.budget, started, |client| {
                let request = client
                    .get(url)
                    .bearer_auth(credential)
                    .header("Accept", "application/json")
                    .header("User-Agent", application_user_agent());
                match query {
                    Some((query, page)) => {
                        request.query(&[("name", query), ("page", &page.to_string())])
                    }
                    None => request,
                }
            })
            .await
            .map_err(|error| network_failure(error, started, query.is_none()))?;
        ProviderResponse::decode(response, started)
    }
}

fn reference(id: u64) -> ExternalReference {
    ExternalReference {
        provider: ExternalProvider::Metron,
        namespace: ExternalNamespace::MetronSeries,
        external_id: id.to_string(),
    }
}

pub(super) fn public_url(reference: &ExternalReference) -> Option<String> {
    let id: u64 = reference.external_id.parse().ok()?;
    (id != 0 && *reference == self::reference(id)).then(|| format!("{ROOT}{id}/"))
}

fn year(value: &Value) -> Option<u16> {
    let year = u16::try_from(value.as_u64()?).ok()?;
    (1..=9999).contains(&year).then_some(year)
}

fn title(row: &Value) -> Option<String> {
    if let Some(name) = row["name"]
        .as_str()
        .and_then(|value| constrained_text(value, 255))
    {
        return Some(name.to_owned());
    }
    let display = row["series"]
        .as_str()
        .or_else(|| row["display_name"].as_str())?;
    let suffix = year(&row["year_began"]).map(|year| format!(" ({year})"));
    let name = suffix
        .as_deref()
        .and_then(|suffix| display.strip_suffix(suffix))
        .unwrap_or(display);
    constrained_text(name, 255).map(str::to_owned)
}

fn verified(reference: &ExternalReference, row: &Value) -> Option<VerifiedPreview> {
    if self::reference(row["id"].as_u64()?) != *reference {
        return None;
    }
    let first_publish_year = year(&row["year_began"]);
    let release_date =
        first_publish_year.and_then(|year| PartialDate::from_iso(&format!("{year:04}")));
    let format = match row["series_type"]["name"].as_str() {
        Some("Ongoing Series" | "Mini-Series" | "Limited Series" | "Maxi-Series") => {
            Some(ComicsFormat::Series)
        }
        _ => None,
    };
    let status = row["status"].as_str().map(str::to_ascii_lowercase);
    let release_state = match status.as_deref() {
        Some("completed") => Some(ReleaseState::Complete),
        Some("cancelled") => Some(ReleaseState::Canceled),
        Some("ongoing" | "continuing") if format == Some(ComicsFormat::Series) => {
            Some(ReleaseState::Ongoing)
        }
        Some("hiatus") if format == Some(ComicsFormat::Series) => Some(ReleaseState::Hiatus),
        _ => None,
    };
    let end_date = if format == Some(ComicsFormat::Series)
        && matches!(
            release_state,
            None | Some(ReleaseState::Complete | ReleaseState::Canceled)
        ) {
        year(&row["year_end"])
            .filter(|end| first_publish_year.is_none_or(|start| *end >= start))
            .and_then(|year| PartialDate::from_iso(&format!("{year:04}")))
    } else {
        None
    };
    let publisher = row["publisher"]["name"]
        .as_str()
        .and_then(|value| constrained_text(value, 255))
        .map(str::to_owned);
    VerifiedPreview::single_source(
        MediaType::Comics,
        reference,
        ExternalOfferedFields {
            title: title(row)?,
            original_title: None,
            release_date,
            end_date,
            release_state,
            genres: Vec::new(),
            details: ExternalOfferedDetails::Comics {
                format,
                writers: Vec::new(),
                volume_count: None,
                illustrators: Vec::new(),
                colorists: Vec::new(),
                publisher,
            },
        },
        first_publish_year,
        POLICY,
        CREDIT,
    )
}

pub(super) fn rights_allowed(source: &ExternalSource) -> bool {
    public_url(&source.reference).as_deref() == Some(source.canonical_url.as_str())
        && source.attributions.iter().all(|entry| {
            entry.credit == CREDIT
                && entry.rights_policy == POLICY
                && entry.source_url == source.canonical_url
        })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn keeps_series_facts_without_treating_issue_count_as_volumes() {
        let row = json!({
            "id": 14, "series": "A story (1985)", "year_began": 1985, "year_end": 1986,
            "series_type": {"name": "Mini-Series"}, "status": "Completed", "issue_count": 12,
            "publisher": {"name": "A publisher"}, "resource_url": "https://example.invalid"
        });
        let result = verified(&reference(14), &row).unwrap();
        assert_eq!(result.offered.title, "A story");
        assert_eq!(result.offered.release_date, PartialDate::from_iso("1985"));
        assert_eq!(result.offered.end_date, PartialDate::from_iso("1986"));
        assert_eq!(
            result.offered.details,
            ExternalOfferedDetails::Comics {
                format: Some(ComicsFormat::Series),
                publisher: Some("A publisher".into()),
                writers: vec![],
                illustrators: vec![],
                colorists: vec![],
                volume_count: None,
            }
        );
        assert!(rights_allowed(&result.sources[0]));
        assert!(verified(&reference(15), &row).is_none());
    }

    #[test]
    fn leaves_ambiguous_format_and_incompatible_status_unknown() {
        let row = json!({
            "id": 14, "series": "A story", "year_began": 0, "year_end": 2000,
            "series_type": {"name": "Single Issue"}, "status": "Ongoing", "issue_count": 1,
        });
        let result = verified(&reference(14), &row).unwrap();
        assert_eq!(result.offered.release_date, None);
        assert_eq!(result.offered.end_date, None);
        assert_eq!(result.offered.release_state, None);
        assert!(matches!(
            result.offered.details,
            ExternalOfferedDetails::Comics { format: None, .. }
        ));
    }
}
