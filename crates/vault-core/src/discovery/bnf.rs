use std::{collections::BTreeSet, time::Duration};

use quick_xml::{
    Reader, XmlVersion,
    events::{BytesStart, Event},
};

use crate::network::{application_user_agent, transport::ProviderBudget};

use super::{
    ExternalError, ExternalNamespace, ExternalOfferedDetails, ExternalOfferedFields,
    ExternalProvider, ExternalReference, ExternalSearchCandidate, ExternalSource, Instant,
    MediaType, PartialDate, Transport, VerifiedPreview, constrained_text, invalid_response,
    network_failure,
};

const API: &str = "https://catalogue.bnf.fr/api/SRU";
const ARK_PREFIX: &str = "ark:/12148/cb";
const POLICY: &str = "LicenseRef-Etalab-Open-Licence-2.0";
const CREDIT: &str = "Bibliothèque nationale de France";
const LIMIT: usize = 20;

pub(super) struct Bnf {
    transport: Transport,
    budget: ProviderBudget,
}

impl Default for Bnf {
    fn default() -> Self {
        Self {
            transport: Transport::default(),
            budget: ProviderBudget::new(Duration::from_secs(1)),
        }
    }
}

impl Bnf {
    pub(super) async fn search(
        &self,
        media_type: MediaType,
        query: &str,
        page: u16,
    ) -> Result<(Vec<ExternalSearchCandidate>, bool), ExternalError> {
        let title = constrained_text(query, 255).ok_or(ExternalError::InvalidInput("query"))?;
        let title = title.replace('\\', "\\\\").replace('"', "\\\"");
        let mut query = format!(r#"(bib.title all "{title}") and (bib.doctype any "a")"#);
        if media_type == MediaType::Comics {
            query.push_str(r#" and (bib.subject adj "bandes dessinees" or bib.subject adj "comics" or bib.subject adj "romans graphiques")"#);
        }
        let offset = (usize::from(page) - 1) * LIMIT;
        let (total, records) = self.request(&query, LIMIT, offset + 1).await?;
        let mut seen = BTreeSet::new();
        let candidates = records
            .iter()
            .filter_map(|record| {
                let reference = reference(&record.ark)?;
                let title = record.title()?;
                (record.matches(media_type) && seen.insert(reference.external_id.clone())).then(
                    || ExternalSearchCandidate {
                        title_language_fallback: None,
                        reference,
                        title,
                        authors: record.contributors(&["070", "690"]),
                        first_publish_year: record.year(),
                        suggested_edition: None,
                    },
                )
            })
            .collect();
        Ok((candidates, total > offset + LIMIT))
    }

    pub(super) async fn preview(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition: Option<&str>,
    ) -> Result<VerifiedPreview, ExternalError> {
        if edition.is_some() {
            return Err(ExternalError::InvalidEdition);
        }
        public_url(reference).ok_or(ExternalError::InvalidInput("reference"))?;
        let query = format!(r#"bib.persistentid any "{}""#, reference.external_id);
        let (_, records) = self.request(&query, 2, 1).await?;
        records
            .iter()
            .find(|record| record.ark == reference.external_id && record.matches(media_type))
            .and_then(|record| record.preview(media_type, reference))
            .ok_or(ExternalError::NotFound)
    }

    async fn request(
        &self,
        query: &str,
        limit: usize,
        start_record: usize,
    ) -> Result<(usize, Vec<Record>), ExternalError> {
        let started = Instant::now();
        let response = self
            .transport
            .send(&self.budget, started, |client| {
                client
                    .get(API)
                    .query(&[
                        ("version", "1.2"),
                        ("operation", "searchRetrieve"),
                        ("recordSchema", "unimarcXchange"),
                        ("query", query),
                        ("maximumRecords", &limit.to_string()),
                        ("startRecord", &start_record.to_string()),
                    ])
                    .header("Accept", "application/xml")
                    .header("User-Agent", application_user_agent())
            })
            .await
            .map_err(|error| network_failure(error, started, false))?;
        std::str::from_utf8(&response.body)
            .ok()
            .and_then(parse)
            .ok_or_else(|| invalid_response(response.status.as_u16(), started))
    }
}

#[derive(Default)]
struct Record {
    ark: String,
    fields: Vec<Field>,
}

#[derive(Default)]
struct Field {
    tag: String,
    values: Vec<(String, String)>,
}

impl Field {
    fn values<'a>(&'a self, code: &'a str) -> impl Iterator<Item = &'a str> {
        self.values.iter().filter_map(move |(key, value)| {
            (key == code)
                .then(|| constrained_text(value, 255))
                .flatten()
        })
    }

    fn first(&self, code: &str) -> Option<&str> {
        self.values.iter().find_map(|(key, value)| {
            (key == code)
                .then(|| constrained_text(value, 255))
                .flatten()
        })
    }
}

impl Record {
    fn first(&self, tag: &str, code: &str) -> Option<&str> {
        self.fields
            .iter()
            .filter(|field| field.tag == tag)
            .find_map(|field| field.first(code))
    }

    fn title(&self) -> Option<String> {
        let title = self.first("200", "a")?;
        let full = [Some(title), self.first("200", "h"), self.first("200", "i")]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(" — ");
        Some(constrained_text(&full, 255).unwrap_or(title).to_owned())
    }

    fn year(&self) -> Option<u16> {
        ["214", "210"]
            .into_iter()
            .filter_map(|tag| self.first(tag, "d"))
            .find_map(|value| {
                let digits = value.trim_matches(['[', ']', ' ']);
                (digits.len() == 4)
                    .then(|| digits.parse().ok())
                    .flatten()
                    .filter(|year| *year != 0)
            })
    }

    fn matches(&self, media_type: MediaType) -> bool {
        let mut comics = false;
        for value in self
            .fields
            .iter()
            .filter(|field| field.tag == "608")
            .flat_map(|field| field.values("a"))
        {
            let genre = value.to_lowercase();
            if ["mangas", "manhuas", "manhwas"]
                .iter()
                .any(|term| genre.starts_with(term))
            {
                return false;
            }
            comics |= ["bandes dessinées", "comics", "romans graphiques"]
                .iter()
                .any(|term| genre.starts_with(term));
        }
        match media_type {
            MediaType::Book => !comics,
            MediaType::Comics => comics,
            _ => false,
        }
    }

    fn contributors(&self, roles: &[&str]) -> Vec<String> {
        let mut seen = BTreeSet::new();
        self.fields
            .iter()
            .filter(|field| matches!(field.tag.as_str(), "700" | "701" | "702"))
            .filter(|field| field.values("4").any(|role| roles.contains(&role)))
            .filter_map(|field| {
                let surname = field.first("a")?;
                let name = field
                    .first("b")
                    .into_iter()
                    .chain([surname])
                    .collect::<Vec<_>>()
                    .join(" ");
                let key = crate::catalog::normalize_title(&name);
                (!key.is_empty() && seen.insert(key))
                    .then(|| constrained_text(&name, 255).map(str::to_owned))
                    .flatten()
            })
            .take(100)
            .collect()
    }

    fn preview(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
    ) -> Option<VerifiedPreview> {
        let year = self.year();
        let details = if media_type == MediaType::Book {
            ExternalOfferedDetails::Book {
                authors: self.contributors(&["070"]),
                edition: self.first("205", "a").map(str::to_owned),
                page_count: self.first("215", "a").and_then(|pages| {
                    let count: i32 = pages.strip_suffix(" p.")?.trim().parse().ok()?;
                    (count > 0).then_some(count)
                }),
            }
        } else {
            ExternalOfferedDetails::Comics {
                format: None,
                writers: self.contributors(&["070", "690"]),
                volume_count: None,
                illustrators: self.contributors(&["350", "440"]),
                colorists: self.contributors(&["148"]),
                publisher: self
                    .first("214", "c")
                    .or_else(|| self.first("210", "c"))
                    .map(str::to_owned),
            }
        };
        VerifiedPreview::single_source(
            media_type,
            reference,
            ExternalOfferedFields {
                title: self.title()?,
                original_title: None,
                release_date: year.and_then(|year| PartialDate::from_iso(&format!("{year:04}"))),
                end_date: None,
                release_state: None,
                genres: Vec::new(),
                details,
            },
            year,
            POLICY,
            CREDIT,
        )
    }
}

fn attribute(element: &BytesStart<'_>, name: &str) -> Option<String> {
    element
        .try_get_attribute(name)
        .ok()??
        .normalized_value(XmlVersion::Implicit1_0)
        .ok()
        .map(|value| value.into_owned())
}

fn parse(xml: &str) -> Option<(usize, Vec<Record>)> {
    let mut reader = Reader::from_str(xml);
    let mut records = Vec::new();
    let mut record = None;
    let mut field = None;
    let mut value = None;
    let mut total_text = String::new();
    let mut total = None;
    let mut read_total = false;

    loop {
        match reader.read_event().ok()? {
            Event::Start(element) => match element.local_name().as_ref() {
                "numberOfRecords" => read_total = true,
                "record"
                    if attribute(&element, "type")
                        .is_some_and(|kind| kind.eq_ignore_ascii_case("Bibliographic")) =>
                {
                    let ark = attribute(&element, "id").unwrap_or_default();
                    record = Some(Record {
                        ark,
                        ..Record::default()
                    });
                }
                "datafield" if record.is_some() => {
                    field = Some(Field {
                        tag: attribute(&element, "tag")?,
                        ..Field::default()
                    });
                }
                "subfield" if field.is_some() => {
                    value = Some((attribute(&element, "code")?, String::new()))
                }
                "diagnostic" => return None,
                _ => {}
            },
            Event::End(element) => match element.local_name().as_ref() {
                "numberOfRecords" => {
                    read_total = false;
                    total = total_text.trim().parse().ok();
                }
                "subfield" => {
                    if let (Some(field), Some(value)) = (&mut field, value.take()) {
                        field.values.push(value);
                    }
                }
                "datafield" => {
                    if let (Some(record), Some(field)) = (&mut record, field.take()) {
                        record.fields.push(field);
                    }
                }
                "record" => records.extend(record.take()),
                _ => {}
            },
            Event::Text(text) => {
                if read_total {
                    total_text.push_str(&text.xml10_content());
                }
                if let Some((_, value)) = &mut value {
                    value.push_str(&text.xml10_content());
                }
            }
            Event::CData(text) => {
                if let Some((_, value)) = &mut value {
                    value.push_str(&text.xml10_content());
                }
            }
            Event::GeneralRef(entity) => {
                if let Some((_, value)) = &mut value {
                    if let Some(character) = entity.resolve_char_ref().ok()? {
                        value.push(character);
                    } else {
                        value.push_str(quick_xml::escape::resolve_xml_entity(
                            &entity.xml10_content(),
                        )?);
                    }
                }
            }
            Event::DocType(_) => return None,
            Event::Eof => return Some((total?, records)),
            _ => {}
        }
    }
}

fn reference(ark: &str) -> Option<ExternalReference> {
    let suffix = ark.strip_prefix(ARK_PREFIX)?;
    let (number, check) = suffix.split_at_checked(8)?;
    (number.bytes().all(|byte| byte.is_ascii_digit())
        && check.len() == 1
        && check
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit()))
    .then(|| ExternalReference {
        provider: ExternalProvider::Bnf,
        namespace: ExternalNamespace::BnfRecord,
        external_id: ark.to_owned(),
    })
}

pub(super) fn public_url(value: &ExternalReference) -> Option<String> {
    (*value == reference(&value.external_id)?)
        .then(|| format!("https://catalogue.bnf.fr/{}", value.external_id))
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
    use super::*;

    #[test]
    fn extracts_the_bibliographic_record_and_distinguishes_comics_from_books() {
        let (total, records) = parse(r#"
            <srw:searchRetrieveResponse xmlns:srw="http://www.loc.gov/zing/srw/"
              xmlns:mxc="info:lc/xmlns/marcxchange-v2">
              <srw:numberOfRecords>1</srw:numberOfRecords>
              <srw:records><srw:record><srw:recordData>
                <mxc:record id="ark:/12148/cb38225709g" format="UNIMARC" type="Bibliographic">
                  <mxc:datafield tag="200"><mxc:subfield code="a">Title &amp; other</mxc:subfield><mxc:subfield code="h">2</mxc:subfield><mxc:subfield code="i">Part title</mxc:subfield></mxc:datafield>
                  <mxc:datafield tag="608"><mxc:subfield code="a">Bandes dessinées</mxc:subfield></mxc:datafield>
                </mxc:record>
              </srw:recordData></srw:record></srw:records>
            </srw:searchRetrieveResponse>
        "#).unwrap();
        assert_eq!(total, 1);
        assert_eq!(records.len(), 1);
        assert_eq!(
            records[0].title().as_deref(),
            Some("Title & other — 2 — Part title")
        );
        assert!(records[0].matches(MediaType::Comics));
        assert!(!records[0].matches(MediaType::Book));
        assert!(reference("ark:/12148/cb38225709g/").is_none());
    }
}
