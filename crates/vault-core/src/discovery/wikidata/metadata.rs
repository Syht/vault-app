use std::collections::BTreeSet;

use serde_json::Value;

use crate::catalog::{ComicsFormat, Demographic, MangaFormat, PartialDate, SourceMaterial};

use super::classification::{Kind, MANGA_CLASSES};
use super::{EntityMap, MetadataLanguage, entity_id, item_id};
use crate::discovery::{ExternalOfferedDetails, ExternalOfferedFields, text};

const STUDIO: &str = "Q1107679";
const CHAPTER: &str = "Q1980247";
const VOLUME: &str = "Q1238720";
const RELATED_LIMIT: usize = 16;

pub(super) fn title(entity: &Value, language: MetadataLanguage) -> Option<&str> {
    preferred_title(entity, language)
        .or_else(|| {
            unique(unqualified(entity, "P1476"), |value| {
                text(&value["text"], 255)
            })
        })
        .or_else(|| label(entity, language))
}

pub(super) fn preferred_title(entity: &Value, language: MetadataLanguage) -> Option<&str> {
    text(&entity["labels"][language.code()]["value"], 255)
}

pub(super) fn label(entity: &Value, language: MetadataLanguage) -> Option<&str> {
    [language.code(), language.fallback().code(), "ja", "mul"]
        .into_iter()
        .find_map(|language| text(&entity["labels"][language]["value"], 255))
}

fn statements<'a>(
    entity: &'a Value,
    property: &str,
    scope: impl Fn(&Value) -> bool,
) -> Vec<&'a Value> {
    let mut preferred = Vec::new();
    let mut normal = Vec::new();
    for statement in entity["claims"][property]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|value| scope(value))
    {
        let snak = &statement["mainsnak"];
        let value = if snak["snaktype"] == "value" {
            &snak["datavalue"]["value"]
        } else {
            &Value::Null
        };
        match statement["rank"].as_str() {
            Some("preferred") => preferred.push(value),
            Some("normal") => normal.push(value),
            _ => {}
        }
    }
    if preferred.is_empty() {
        normal
    } else {
        preferred
    }
}

fn no_qualifiers(qualifiers: &Value) -> bool {
    qualifiers.is_null()
        || qualifiers
            .as_object()
            .is_some_and(serde_json::Map::is_empty)
}

pub(super) fn unqualified<'a>(entity: &'a Value, property: &str) -> Vec<&'a Value> {
    statements(entity, property, |statement| {
        no_qualifiers(&statement["qualifiers"])
    })
}

fn unique<'a, T: PartialEq>(
    values: Vec<&'a Value>,
    convert: impl Fn(&'a Value) -> Option<T>,
) -> Option<T> {
    let mut result = None;
    for value in values {
        let converted = convert(value)?;
        if result.as_ref().is_some_and(|earlier| earlier != &converted) {
            return None;
        }
        result = Some(converted);
    }
    result
}

pub(super) fn item_ids(values: Vec<&Value>) -> BTreeSet<&str> {
    values.into_iter().filter_map(entity_id).collect()
}

pub(super) fn unique_id<'a>(entity: &'a Value, property: &str) -> Option<&'a str> {
    unique(unqualified(entity, property), entity_id)
}

fn item_uri(url: &str) -> Option<&str> {
    item_id(
        url.strip_prefix("https://www.wikidata.org/entity/")
            .or_else(|| url.strip_prefix("http://www.wikidata.org/entity/"))?,
    )
}

pub(super) fn is_edition_or_part(entity: &Value) -> bool {
    ["P629", "P433", "P478"]
        .into_iter()
        .any(|property| !statements(entity, property, |_| true).is_empty())
}

pub(super) fn has_original_comic_identity(entity: &Value) -> bool {
    unique(unqualified(entity, "P1476"), |value| {
        text(&value["text"], 255)
    })
    .is_some()
        && ["P58", "P50"]
            .into_iter()
            .any(|property| !item_ids(unqualified(entity, property)).is_empty())
        && ["P577", "P580"]
            .into_iter()
            .any(|property| unique(unqualified(entity, property), calendar_date).is_some())
}

fn comics_writer(entity: &Value, kind: Kind) -> &'static str {
    if kind == Kind::OriginalComic && statements(entity, "P58", |_| true).is_empty() {
        "P50"
    } else {
        "P58"
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct CalendarDate {
    pub(super) year: u16,
    date: PartialDate,
}

fn calendar_date(value: &Value) -> Option<CalendarDate> {
    if item_uri(value["calendarmodel"].as_str()?) != Some("Q1985727")
        || ["before", "after", "timezone"].into_iter().any(|key| {
            value
                .get(key)
                .is_some_and(|value| value.as_i64() != Some(0))
        })
    {
        return None;
    }
    let precision = value["precision"].as_u64()?;
    if precision < 9 {
        return None;
    }
    let raw = value["time"]
        .as_str()?
        .strip_prefix('+')?
        .strip_suffix("T00:00:00Z")?;
    let (year, month_day) = raw.split_once('-')?;
    if year.len() < 4 || !year.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let year = year
        .parse::<u16>()
        .ok()
        .filter(|year| (1..=9999).contains(year))?;
    let (month, day) = month_day.split_once('-')?;
    let numeric_pair =
        |part: &str| part.len() == 2 && part.bytes().all(|byte| byte.is_ascii_digit());
    if !numeric_pair(month)
        || !numeric_pair(day)
        || (precision >= 10 && !("01"..="12").contains(&month))
    {
        return None;
    }
    let canonical = match precision {
        9 => format!("{year:04}"),
        10 => format!("{year:04}-{month}"),
        _ => format!("{year:04}-{month_day}"),
    };
    Some(CalendarDate {
        year,
        date: PartialDate::from_iso(&canonical)?,
    })
}

pub(super) fn release(entity: &Value, kind: Kind) -> Option<CalendarDate> {
    if kind == Kind::Film {
        return unique(unqualified(entity, "P577"), calendar_date);
    }
    let start = unqualified(entity, "P580");
    if start.is_empty() && matches!(kind, Kind::OneShotManga | Kind::OriginalComic) {
        unique(unqualified(entity, "P577"), calendar_date)
    } else {
        unique(start, calendar_date)
    }
}

fn unsigned_decimal(raw: &str) -> Option<(i64, i64)> {
    let raw = raw.strip_prefix('+').unwrap_or(raw);
    let (integer, fraction) = raw
        .split_once('.')
        .map_or((raw, ""), |(left, right)| (left, right));
    if !(1..=10).contains(&integer.len())
        || fraction.len() > 9
        || raw.ends_with('.')
        || !integer
            .bytes()
            .chain(fraction.bytes())
            .all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    let fraction = fraction.trim_end_matches('0');
    let scale = 10_i64.pow(u32::try_from(fraction.len()).ok()?);
    let amount = integer
        .parse::<i64>()
        .ok()?
        .checked_mul(scale)?
        .checked_add(if fraction.is_empty() {
            0
        } else {
            fraction.parse().ok()?
        })?;
    Some((amount, scale))
}

fn quantity(value: &Value, multiply: i64, divide: i64) -> Option<i32> {
    let (amount, scale) = unsigned_decimal(value["amount"].as_str()?)?;
    for key in ["lowerBound", "upperBound"] {
        if let Some(bound) = value.get(key).filter(|bound| !bound.is_null())
            && unsigned_decimal(bound.as_str()?) != Some((amount, scale))
        {
            return None;
        }
    }
    let numerator = amount.checked_mul(multiply)?;
    let denominator = scale.checked_mul(divide)?;
    if numerator % denominator != 0 {
        return None;
    }
    i32::try_from(numerator / denominator)
        .ok()
        .filter(|&value| value > 0)
}

fn duration(value: &Value) -> Option<i32> {
    match item_uri(value["unit"].as_str()?)? {
        "Q7727" => quantity(value, 1, 1),
        "Q11574" => quantity(value, 1, 60),
        "Q25235" => quantity(value, 60, 1),
        _ => None,
    }
}

fn single_qualifier<'a>(qualifiers: &'a Value, property: &str) -> Option<&'a str> {
    if qualifiers.as_object()?.len() != 1 {
        return None;
    }
    let snaks = qualifiers[property].as_array()?;
    let [snak] = snaks.as_slice() else {
        return None;
    };
    if snak.get("snaktype").is_some_and(|kind| kind != "value") {
        return None;
    }
    entity_id(&snak["datavalue"]["value"])
}

fn part_count(entity: &Value, part: &str) -> Option<i32> {
    let scoped = statements(entity, "P2635", |statement| {
        let qualifiers = &statement["qualifiers"];
        if no_qualifiers(qualifiers) {
            Some(part)
                == statement["mainsnak"]["datavalue"]["value"]["unit"]
                    .as_str()
                    .and_then(item_uri)
        } else {
            single_qualifier(qualifiers, "P518") == Some(part)
        }
    });
    unique(scoped, |value| {
        let unit = value["unit"].as_str()?;
        (unit == "1" || item_uri(unit) == Some(part))
            .then(|| quantity(value, 1, 1))
            .flatten()
    })
}

fn explicit_studios(entity: &Value) -> Vec<&Value> {
    statements(entity, "P272", |statement| {
        ["P3831", "P2868"]
            .into_iter()
            .any(|property| single_qualifier(&statement["qualifiers"], property) == Some(STUDIO))
    })
}

fn ordered_names(
    values: Vec<&Value>,
    related: &EntityMap,
    language: MetadataLanguage,
    retain: impl Fn(&Value) -> bool,
) -> Option<Vec<String>> {
    if values.len() > 100 {
        return None;
    }
    let mut keys = BTreeSet::new();
    let mut names = Vec::new();
    for value in values {
        let entity = related.get(entity_id(value)?)?;
        if retain(entity) {
            let name = label(entity, language)?;
            if keys.insert(crate::catalog::identity::contributor_key(name)) {
                names.push(name.to_owned());
            }
        }
    }
    Some(names)
}

fn studios(entity: &Value, related: &EntityMap, language: MetadataLanguage) -> Vec<String> {
    let explicit = explicit_studios(entity);
    if explicit.is_empty() {
        ordered_names(unqualified(entity, "P272"), related, language, |company| {
            item_ids(unqualified(company, "P31")).contains(STUDIO)
        })
    } else {
        ordered_names(explicit, related, language, |_| true)
    }
    .unwrap_or_default()
}

fn adaptation(entity: &Value, related: &EntityMap) -> Option<SourceMaterial> {
    unique(unqualified(entity, "P144"), |value| {
        let source = related.get(entity_id(value)?)?;
        let mut categories = Vec::new();
        for id in item_ids(unqualified(source, "P31")) {
            let category = match id {
                id if MANGA_CLASSES.contains(&id) => SourceMaterial::Manga,
                "Q747381" | "Q104213567" => SourceMaterial::LightNovel,
                "Q689445" => SourceMaterial::VisualNovel,
                "Q7889" => SourceMaterial::VideoGame,
                "Q7978994" => SourceMaterial::Webtoon,
                _ => continue,
            };
            if !categories.contains(&category) {
                categories.push(category);
            }
        }
        if categories.contains(&SourceMaterial::VisualNovel) {
            categories.retain(|category| *category != SourceMaterial::VideoGame);
        }
        let [category] = categories.as_slice() else {
            return None;
        };
        Some(*category)
    })
}

pub(super) fn related(entity: &Value, kind: Kind) -> (Vec<String>, Vec<String>) {
    let labels: &[&str] = match kind {
        Kind::Film => &["P57"],
        Kind::Anime => &[],
        Kind::Manga | Kind::OneShotManga => &["P50", "P110"],
        Kind::Comics | Kind::OriginalComic => {
            &[comics_writer(entity, kind), "P110", "P6338", "P123"]
        }
    };
    let claims: &[&str] = match kind {
        Kind::Anime => &["P144"],
        Kind::Film => &["P179"],
        _ => &[],
    };
    let mut rich_ids = claims
        .iter()
        .flat_map(|property| item_ids(unqualified(entity, property)))
        .collect::<BTreeSet<_>>();
    if kind == Kind::Anime {
        let explicit = explicit_studios(entity);
        rich_ids.extend(item_ids(if explicit.is_empty() {
            unqualified(entity, "P272")
        } else {
            explicit
        }));
    }
    let labels = labels
        .iter()
        .flat_map(|property| item_ids(unqualified(entity, property)))
        .filter(|id| !rich_ids.contains(id))
        .collect::<BTreeSet<_>>()
        .into_iter()
        .take(RELATED_LIMIT)
        .map(str::to_owned)
        .collect();
    let claims = rich_ids
        .into_iter()
        .take(RELATED_LIMIT)
        .map(str::to_owned)
        .collect();
    (labels, claims)
}

pub(super) fn offered(
    entity: &Value,
    kind: Kind,
    title: &str,
    related: &EntityMap,
    language: MetadataLanguage,
) -> ExternalOfferedFields {
    let named = |property| {
        unique_id(entity, property)
            .and_then(|id| related.get(id))
            .and_then(|entity| label(entity, language))
            .map(str::to_owned)
    };
    let names = |property| {
        ordered_names(unqualified(entity, property), related, language, |_| true)
            .unwrap_or_default()
    };
    let details = match kind {
        Kind::Film => ExternalOfferedDetails::Film {
            directors: names("P57"),
            duration: unique(unqualified(entity, "P2047"), duration),
            suggested_saga: unique_id(entity, "P179")
                .and_then(|id| related.get(id))
                .filter(|series| item_ids(unqualified(series, "P31")).contains("Q24856"))
                .and_then(|entity| label(entity, language))
                .map(str::to_owned),
        },
        Kind::Anime => ExternalOfferedDetails::Anime {
            studios: studios(entity, related, language),
            episodes_count: unique(unqualified(entity, "P1113"), |value| {
                (value["unit"] == "1")
                    .then(|| quantity(value, 1, 1))
                    .flatten()
            }),
            source_material: adaptation(entity, related),
        },
        Kind::Manga | Kind::OneShotManga => ExternalOfferedDetails::Manga {
            format: (kind == Kind::OneShotManga).then_some(MangaFormat::OneShot),
            authors: names("P50"),
            illustrators: names("P110"),
            chapters_count: (kind == Kind::Manga)
                .then(|| part_count(entity, CHAPTER))
                .flatten(),
            volume_count: (kind == Kind::Manga)
                .then(|| part_count(entity, VOLUME))
                .flatten(),
            demographic: unique_id(entity, "P2360").and_then(|id| {
                Some(match id {
                    "Q231302" => Demographic::Shonen,
                    "Q237338" => Demographic::Seinen,
                    "Q242492" => Demographic::Shojo,
                    "Q503106" => Demographic::Josei,
                    _ => return None,
                })
            }),
        },
        Kind::Comics | Kind::OriginalComic => ExternalOfferedDetails::Comics {
            format: Some(if kind == Kind::OriginalComic {
                ComicsFormat::StandaloneAlbum
            } else {
                ComicsFormat::Series
            }),
            writers: names(comics_writer(entity, kind)),
            volume_count: (kind == Kind::Comics)
                .then(|| part_count(entity, VOLUME))
                .flatten(),
            illustrators: names("P110"),
            colorists: names("P6338"),
            publisher: named("P123"),
        },
    };
    let release_date = release(entity, kind).map(|date| date.date);
    let end_date = if matches!(kind, Kind::Film | Kind::OneShotManga | Kind::OriginalComic) {
        None
    } else {
        unique(unqualified(entity, "P582"), calendar_date)
            .map(|date| date.date)
            .filter(|end| {
                release_date.is_none_or(|start| {
                    start
                        .bounds()
                        .zip(end.bounds())
                        .is_some_and(|(start, end)| start.0 <= end.1)
                })
            })
    };
    ExternalOfferedFields {
        title: title.to_owned(),
        original_title: unique(unqualified(entity, "P1476"), |value| {
            text(&value["text"], 255)
        })
        .filter(|original| *original != title)
        .map(str::to_owned),
        release_date,
        end_date,
        release_state: None,
        genres: item_ids(unqualified(entity, "P136"))
            .into_iter()
            .filter_map(genre)
            .collect::<BTreeSet<_>>()
            .into_iter()
            .map(str::to_owned)
            .collect(),
        details,
    }
}

fn genre(id: &str) -> Option<&'static str> {
    Some(match id {
        "Q188473" => "ACTION",
        "Q319221" | "Q15712918" => "ADVENTURE",
        "Q157443" => "COMEDY",
        "Q130232" => "DRAMA",
        "Q157394" | "Q15637301" => "FANTASY",
        "Q200092" | "Q12767035" => "HORROR",
        "Q1200678" | "Q15637305" => "MYSTERY",
        "Q1054574" | "Q104536775" => "ROMANCE",
        "Q471839" | "Q24925" | "Q1782964" => "SCI-FI",
        "Q2484376" => "THRILLER",
        "Q172980" => "WESTERN",
        "Q959790" => "CRIME",
        "Q369747" => "WAR",
        "Q93204" => "DOCUMENTARY",
        "Q61942616" => "SUPERNATURAL",
        "Q101240934" => "HISTORICAL",
        "Q103111961" => "POST-APOCALYPTIC",
        _ => return None,
    })
}
