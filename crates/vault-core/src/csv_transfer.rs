//! Vault CSV v1 wire format. Parsing and encoding do not touch the database.

use csv::{ReaderBuilder, StringRecord, Terminator, WriterBuilder};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;

pub use crate::catalog::store::csv_import::{
    CsvAction, CsvCandidate, CsvDecision, CsvPlan, CsvReviewRow, CsvSaga, CsvSagaDecision,
};

use crate::{
    catalog::{MediaInput, PartialDate, validation::normalize_input},
    discovery::ExternalSource,
};

pub const MAX_BYTES: usize = 10 * 1024 * 1024;
pub const MAX_WORKS: usize = 5000;

const COMMON: &[&str] = &[
    "media_type",
    "title",
    "original_title",
    "description",
    "release_date",
    "end_date",
    "release_state",
    "genres",
];
const DETAILS: &[(&str, &[&str])] = &[
    ("BOOK", &["authors", "edition", "page_count"]),
    ("FILM", &["directors", "duration"]),
    (
        "SERIES",
        &[
            "seasons_count",
            "episodes_count",
            "creators",
            "episode_duration",
        ],
    ),
    (
        "ANIME",
        &[
            "studios",
            "seasons_count",
            "episodes_count",
            "episode_duration",
            "source_material",
        ],
    ),
    (
        "MANGA",
        &[
            "format",
            "authors",
            "illustrators",
            "chapters_count",
            "volume_count",
            "demographic",
        ],
    ),
    (
        "COMICS",
        &[
            "format",
            "writers",
            "volume_count",
            "illustrators",
            "colorists",
            "publisher",
        ],
    ),
];
const LISTS: &[&str] = &[
    "genres",
    "authors",
    "directors",
    "creators",
    "studios",
    "illustrators",
    "writers",
    "colorists",
];
const NUMBERS: &[&str] = &[
    "page_count",
    "duration",
    "seasons_count",
    "episodes_count",
    "chapters_count",
    "volume_count",
];
const TECHNICAL: &[&str] = &["sagas", "vault_transfer"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CsvError {
    Limit,
    Separator,
    Header(String),
    Record(u64),
    Encoding,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RowError {
    pub column: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CsvWork {
    pub input: MediaInput,
    pub sagas: Vec<String>,
    pub sources: Vec<ExternalSource>,
}

#[derive(Debug, Clone)]
pub struct ParsedRow {
    pub line: u64,
    pub work: Result<CsvWork, RowError>,
    pub invalid_transfer: bool,
}

#[derive(Debug)]
pub struct CsvExport {
    pub bytes: Vec<u8>,
    pub spreadsheet_warning: bool,
}

pub struct CsvSnapshot {
    pub works: Vec<CsvWork>,
    pub saga_name_collision: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Transfer {
    version: u8,
    sources: Vec<ExternalSource>,
}

fn headers() -> Vec<&'static str> {
    let mut result = COMMON.to_vec();
    for (_, fields) in DETAILS {
        for field in *fields {
            if !result.contains(field) {
                result.push(field);
            }
        }
    }
    result.extend_from_slice(TECHNICAL);
    result
}

fn has_required(record: &StringRecord) -> bool {
    ["media_type", "title"]
        .iter()
        .all(|required| record.iter().any(|field| field == *required))
}

/// Read a manually prepared file or a Vault export, keeping row errors separate.
pub fn parse(bytes: &[u8], delimiter: Option<u8>) -> Result<Vec<ParsedRow>, CsvError> {
    if bytes.len() > MAX_BYTES {
        return Err(CsvError::Limit);
    }
    let bytes = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
    std::str::from_utf8(bytes).map_err(|_| CsvError::Encoding)?;
    let delimiter = match delimiter {
        Some(value @ (b';' | b',')) => value,
        Some(_) => return Err(CsvError::Separator),
        None => {
            let candidates: Vec<_> = (*b";,")
                .into_iter()
                .filter(|delimiter| {
                    ReaderBuilder::new()
                        .delimiter(*delimiter)
                        .from_reader(bytes)
                        .headers()
                        .is_ok_and(has_required)
                })
                .collect();
            match candidates.as_slice() {
                [delimiter] => *delimiter,
                _ => return Err(CsvError::Separator),
            }
        }
    };
    let record_lines = validate_quoting(bytes, delimiter)?;
    let mut reader = ReaderBuilder::new()
        .delimiter(delimiter)
        .flexible(true)
        .from_reader(bytes);
    let header = reader.headers().map_err(|_| CsvError::Record(1))?.clone();
    if !has_required(&header) {
        return Err(CsvError::Header("media_type/title".into()));
    }
    let known = headers();
    let mut unique = HashSet::new();
    for field in &header {
        if !known.contains(&field) || !unique.insert(field) {
            return Err(CsvError::Header(field.into()));
        }
    }
    let mut rows = Vec::new();
    for record in reader.records() {
        if rows.len() == MAX_WORKS {
            return Err(CsvError::Limit);
        }
        let record = record
            .map_err(|error| CsvError::Record(error.position().map_or(1, csv::Position::line)))?;
        let line = *record_lines.get(rows.len() + 1).ok_or(CsvError::Encoding)?;
        let mut invalid_transfer = false;
        let work = if record.len() == header.len() {
            decode(&header, &record, &mut invalid_transfer)
        } else {
            Err(RowError {
                column: "record".into(),
            })
        };
        rows.push(ParsedRow {
            line,
            work,
            invalid_transfer,
        });
    }
    Ok(rows)
}

// The CSV reader supports permissive quoting. Reject malformed quotes before
// reading rows so an unterminated cell cannot absorb subsequent works.
fn validate_quoting(bytes: &[u8], delimiter: u8) -> Result<Vec<u64>, CsvError> {
    enum Cell {
        Start,
        Text,
        Quoted,
        AfterQuote,
    }

    let mut cell = Cell::Start;
    let mut line = 1;
    let mut at_record_start = true;
    let mut record_lines = Vec::new();
    for (index, &byte) in bytes.iter().enumerate() {
        let newline = matches!(byte, b'\r' | b'\n');
        if at_record_start && !newline {
            if record_lines.len() > MAX_WORKS {
                return Err(CsvError::Limit);
            }
            record_lines.push(line);
            at_record_start = false;
        }
        if newline && !matches!(cell, Cell::Quoted) {
            at_record_start = true;
        }
        cell = match (cell, byte) {
            (Cell::Quoted, b'"') => Cell::AfterQuote,
            (Cell::Quoted, _) => Cell::Quoted,
            (Cell::Start | Cell::AfterQuote, b'"') => Cell::Quoted,
            (_, b'\r' | b'\n') => Cell::Start,
            (_, value) if value == delimiter => Cell::Start,
            (Cell::AfterQuote, _) | (Cell::Text, b'"') => return Err(CsvError::Record(line)),
            _ => Cell::Text,
        };
        if byte == b'\n' || (byte == b'\r' && bytes.get(index + 1) != Some(&b'\n')) {
            line += 1;
        }
    }
    if matches!(cell, Cell::Quoted) {
        return Err(CsvError::Record(line));
    }
    Ok(record_lines)
}

fn decode(
    header: &StringRecord,
    row: &StringRecord,
    invalid_transfer: &mut bool,
) -> Result<CsvWork, RowError> {
    let invalid = |field: &str| RowError {
        column: field.into(),
    };
    let fields = header.iter().zip(row.iter());
    let media_type = fields
        .clone()
        .find_map(|(key, value)| (key == "media_type").then_some(value))
        .unwrap_or_default();
    let (_, applicable) = DETAILS
        .iter()
        .find(|(kind, _)| *kind == media_type)
        .ok_or_else(|| invalid("media_type"))?;
    let mut common = Map::new();
    let mut details = Map::new();
    let mut sagas = Vec::new();
    let mut sources = Vec::new();
    details.insert("media_type".into(), Value::String(media_type.into()));
    for (field, value) in fields {
        if field == "media_type" || value.is_empty() {
            continue;
        }
        if field == "sagas" {
            sagas = list(value).ok_or_else(|| invalid(field))?;
        } else if field == "vault_transfer" {
            match serde_json::from_str::<Transfer>(value) {
                Ok(transfer) if transfer.version == 1 => sources = transfer.sources,
                _ => *invalid_transfer = true,
            }
        } else {
            let target = if COMMON.contains(&field) {
                &mut common
            } else if applicable.contains(&field) {
                &mut details
            } else {
                return Err(invalid(field));
            };
            target.insert(
                field.into(),
                decode_value(field, value).ok_or_else(|| invalid(field))?,
            );
        }
    }
    if !common.contains_key("title") {
        return Err(invalid("title"));
    }
    if applicable.contains(&"format") && !details.contains_key("format") {
        return Err(invalid("format"));
    }
    common.insert("details".into(), Value::Object(details));
    let mut input: MediaInput =
        serde_json::from_value(Value::Object(common)).map_err(|_| invalid("media"))?;
    normalize_input(&mut input).map_err(|error| match error {
        crate::catalog::CatalogError::InvalidField(field) => invalid(field),
        _ => invalid("media"),
    })?;
    Ok(CsvWork {
        input,
        sagas,
        sources,
    })
}

fn list(value: &str) -> Option<Vec<String>> {
    if value.trim_start().starts_with('[') {
        serde_json::from_str(value).ok()
    } else {
        Some(value.split('|').map(str::trim).map(str::to_owned).collect())
    }
}

fn decode_value(field: &str, value: &str) -> Option<Value> {
    if LISTS.contains(&field) {
        return serde_json::to_value(list(value)?).ok();
    }
    if NUMBERS.contains(&field) {
        return Some(Value::from(value.parse::<i32>().ok()?));
    }
    if matches!(field, "release_date" | "end_date") {
        return serde_json::to_value(PartialDate::from_iso(value)?).ok();
    }
    if field == "episode_duration" {
        return Some(if value == "variable" {
            serde_json::json!({"kind":"variable"})
        } else {
            serde_json::json!({"kind":"minutes","minutes":value.parse::<i32>().ok()?})
        });
    }
    Some(Value::String(value.into()))
}

/// Encode without truncation. No writer bytes are exposed until all limits pass.
pub fn encode(works: &[CsvWork]) -> Result<CsvExport, CsvError> {
    if works.len() > MAX_WORKS {
        return Err(CsvError::Limit);
    }
    let columns = headers();
    let mut writer = WriterBuilder::new()
        .delimiter(b';')
        .terminator(Terminator::CRLF)
        .from_writer(vec![0xef, 0xbb, 0xbf]);
    writer
        .write_record(&columns)
        .map_err(|_| CsvError::Encoding)?;
    let mut spreadsheet_warning = false;
    for work in works {
        let input = serde_json::to_value(&work.input).map_err(|_| CsvError::Encoding)?;
        let mut row = Vec::with_capacity(columns.len());
        for field in &columns {
            let cell = match *field {
                "release_date" => work
                    .input
                    .release_date
                    .map(PartialDate::to_iso)
                    .unwrap_or_default(),
                "end_date" => work
                    .input
                    .end_date
                    .map(PartialDate::to_iso)
                    .unwrap_or_default(),
                "sagas" if !work.sagas.is_empty() => {
                    serde_json::to_string(&work.sagas).map_err(|_| CsvError::Encoding)?
                }
                "vault_transfer" if !work.sources.is_empty() => serde_json::to_string(&Transfer {
                    version: 1,
                    sources: work.sources.clone(),
                })
                .map_err(|_| CsvError::Encoding)?,
                "episode_duration" => {
                    let value = &input["details"]["episode_duration"];
                    match value["kind"].as_str() {
                        Some("variable") => "variable".into(),
                        Some("minutes") => value["minutes"].to_string(),
                        _ => String::new(),
                    }
                }
                field => match input.get(field).or_else(|| input["details"].get(field)) {
                    None | Some(Value::Null) => String::new(),
                    Some(Value::String(text)) => text.clone(),
                    Some(value) => value.to_string(),
                },
            };
            spreadsheet_warning |= cell.starts_with(['=', '+', '-', '@', '\t', '\r', '\n'])
                || cell.trim_start().starts_with(['=', '+', '-', '@']);
            row.push(cell);
        }
        writer.write_record(row).map_err(|_| CsvError::Encoding)?;
        writer.flush().map_err(|_| CsvError::Encoding)?;
        if writer.get_ref().len() > MAX_BYTES {
            return Err(CsvError::Limit);
        }
    }
    Ok(CsvExport {
        bytes: writer.into_inner().map_err(|_| CsvError::Encoding)?,
        spreadsheet_warning,
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn bundled_templates_parse() {
        use super::parse;

        let directory = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../frontend/public/csv-templates");
        for name in [
            "book", "film", "series", "anime", "manga", "comics", "mixed",
        ] {
            let bytes = std::fs::read(directory.join(format!("{name}.csv"))).unwrap();
            let rows = parse(&bytes, None).unwrap();
            assert!(!rows.is_empty(), "{name}");
            let works: Vec<_> = rows
                .into_iter()
                .map(|row| {
                    assert!(!row.invalid_transfer, "{name}");
                    row.work.unwrap_or_else(|error| panic!("{name}: {error:?}"))
                })
                .collect();
            if name != "mixed" {
                let expected = COMMON
                    .iter()
                    .copied()
                    .chain(
                        DETAILS
                            .iter()
                            .find(|(kind, _)| kind.eq_ignore_ascii_case(name))
                            .unwrap()
                            .1
                            .iter()
                            .copied(),
                    )
                    .chain(["sagas"]);
                let header = std::str::from_utf8(&bytes).unwrap().lines().next().unwrap();
                assert_eq!(
                    header.split(';').collect::<Vec<_>>(),
                    expected.collect::<Vec<_>>(),
                    "{name}"
                );
            } else {
                assert!(works.iter().any(|work| !work.sources.is_empty()));
            }
            let exported = encode(&works).unwrap();
            let restored: Vec<_> = parse(&exported.bytes, None)
                .unwrap()
                .into_iter()
                .map(|row| {
                    assert!(!row.invalid_transfer, "{name}");
                    row.work.unwrap()
                })
                .collect();
            assert_eq!(restored, works, "{name}");
        }
    }
    use super::*;

    #[test]
    fn round_trips_six_media_types_and_literal_values() {
        let rows = parse(
            b"media_type;title;format;authors;description;episodes_count\r\nBOOK;=Example;;A|B;\"first\nsecond\";\r\nFILM;Film;;;;\r\nSERIES;Series;;;;0\r\nANIME;Anime;;;;\r\nMANGA;Manga;SERIES;;;\r\nCOMICS;Comics;SERIES;;;\r\n",
            None,
        ).unwrap();
        let works: Vec<_> = rows.into_iter().map(|row| row.work.unwrap()).collect();
        let export = encode(&works).unwrap();
        assert!(export.spreadsheet_warning);
        assert!(export.bytes.starts_with(&[0xef, 0xbb, 0xbf]));
        let restored: Vec<_> = parse(&export.bytes, None)
            .unwrap()
            .into_iter()
            .map(|row| row.work.unwrap())
            .collect();
        assert_eq!(restored, works);
    }

    #[test]
    fn reports_physical_lines_for_crlf_blank_rows_and_multiline_values() {
        let rows = parse(
            b"\xef\xbb\xbfmedia_type;title;description\r\n\r\nFILM;First;\"line one\r\nline two\"\r\n\r\nBOOK;Second;\r\n",
            None,
        )
        .unwrap();
        assert_eq!(rows.iter().map(|row| row.line).collect::<Vec<_>>(), [3, 6]);
        assert!(rows.iter().all(|row| row.work.is_ok()));
    }

    #[test]
    fn reports_row_errors_without_losing_valid_rows() {
        let rows = parse(b"media_type,title,format,vault_transfer\nMANGA,Missing,,\nFILM,Wrong format,SERIES,\nBOOK,Valid,,\nBOOK,Malformed,,invalid\n", None).unwrap();
        assert_eq!(rows[0].line, 2);
        assert_eq!(rows[0].work.as_ref().unwrap_err().column, "format");
        assert_eq!(rows[1].work.as_ref().unwrap_err().column, "format");
        assert!(rows[2].work.is_ok());
        assert!(rows[3].work.is_ok());
        assert!(rows[3].invalid_transfer);
        let rows = parse(b"media_type;title\nFILM;Extra;cell\nBOOK;Valid\n", None).unwrap();
        assert_eq!(rows[0].work.as_ref().unwrap_err().column, "record");
        assert!(rows[1].work.is_ok());
        assert!(matches!(
            parse(b"media_type,title,title\n", None),
            Err(CsvError::Header(_))
        ));
        assert!(matches!(
            parse(
                b"media_type;title\nFILM;\"missing close\nBOOK;Another\n",
                None
            ),
            Err(CsvError::Record(_))
        ));
    }

    #[test]
    fn refuses_oversized_input_and_output() {
        assert!(matches!(
            parse(&vec![0; MAX_BYTES + 1], None),
            Err(CsvError::Limit)
        ));
        let mut bytes = b"media_type,title\n".to_vec();
        bytes.extend(b"FILM,A\n".repeat(MAX_WORKS + 1));
        assert!(matches!(parse(&bytes, None), Err(CsvError::Limit)));
        let work = parse(b"media_type,title\nFILM,A\n", None)
            .unwrap()
            .remove(0)
            .work
            .unwrap();
        assert!(matches!(
            encode(&vec![work; MAX_WORKS + 1]),
            Err(CsvError::Limit)
        ));
    }
}
