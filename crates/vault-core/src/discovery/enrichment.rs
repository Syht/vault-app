use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::{
    ExternalError, ExternalFieldCode as Field, ExternalFieldValue as Value, ExternalOfferedFields,
};
use crate::catalog::{MediaDetails as Details, MediaInput, PartialDate, normalize_title};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentMode {
    Replace,
    Complement,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EnrichmentSelection {
    pub field: Field,
    pub mode: EnrichmentMode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentDifference {
    Unavailable,
    Identical,
    Missing,
    MorePrecise,
    Complementary,
    Conflicting,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct EnrichmentField {
    pub field: Field,
    pub current: serde_json::Value,
    pub proposed: serde_json::Value,
    pub complement: Option<Vec<String>>,
    pub difference: EnrichmentDifference,
}

fn display(value: Option<&Value<'_>>) -> Result<serde_json::Value, ExternalError> {
    use serde_json::to_value;
    match value {
        None => Ok(serde_json::Value::Null),
        Some(Value::Text(value)) => to_value(value),
        Some(Value::Names(value)) => to_value(value),
        Some(Value::Genres(value)) => to_value(value),
        Some(Value::Date(value)) => to_value(value),
        Some(Value::MangaFormat(value)) => to_value(value),
        Some(Value::ComicsFormat(value)) => to_value(value),
        Some(Value::Count(value)) => to_value(value),
        Some(Value::State(value)) => to_value(value),
        Some(Value::SourceMaterial(value)) => to_value(value),
        Some(Value::Demographic(value)) => to_value(value),
    }
    .map_err(|_| crate::profiles::ProfileError::Internal.into())
}

fn more_precise(current: PartialDate, proposed: PartialDate) -> bool {
    matches!((current.bounds(), proposed.bounds()), (Some((start, end)), Some((first, last)))
        if first >= start && last <= end && (first > start || last < end))
}

fn combined(current: Option<&Value<'_>>, proposed: &Value<'_>) -> Option<Vec<String>> {
    match (current, proposed) {
        (Some(Value::Names(old)), Value::Names(new)) => Some(complement_names(old, new)),
        (None, Value::Names(names)) => Some(names.to_vec()),
        (Some(Value::Genres(old)), Value::Genres(new)) => {
            Some(old.union(new).map(|name| (*name).to_owned()).collect())
        }
        (None, Value::Genres(genres)) => {
            Some(genres.iter().map(|name| (*name).to_owned()).collect())
        }
        _ => None,
    }
}

pub(crate) fn complement_names(old: &[String], new: &[String]) -> Vec<String> {
    let mut keys: HashSet<_> = old.iter().map(|name| normalize_title(name)).collect();
    let mut result = old.to_vec();
    result.extend(
        new.iter()
            .filter(|name| keys.insert(normalize_title(name)))
            .cloned(),
    );
    result
}

pub(crate) fn compare(
    current: &MediaInput,
    offered: &ExternalOfferedFields,
) -> Result<Vec<EnrichmentField>, ExternalError> {
    let current = ExternalOfferedFields::from_input(current);
    Field::ALL
        .into_iter()
        .filter_map(|field| {
            let current = current.value(field);
            let proposed = offered.value(field);
            if current.is_none() && proposed.is_none() {
                return None;
            }
            Some(compare_field(field, current, proposed))
        })
        .collect()
}

fn compare_field(
    field: Field,
    current: Option<Value<'_>>,
    proposed: Option<Value<'_>>,
) -> Result<EnrichmentField, ExternalError> {
    let complement = proposed
        .as_ref()
        .and_then(|value| combined(current.as_ref(), value));
    let current_display = display(current.as_ref())?;
    let difference = match (&current, &proposed) {
        (_, None) => EnrichmentDifference::Unavailable,
        (None, Some(_)) => EnrichmentDifference::Missing,
        (Some(old), Some(new)) if old == new => EnrichmentDifference::Identical,
        (Some(Value::Date(old)), Some(Value::Date(new))) if more_precise(*old, *new) => {
            EnrichmentDifference::MorePrecise
        }
        (Some(Value::Names(_) | Value::Genres(_)), Some(_))
            if current_display
                .as_array()
                .zip(complement.as_ref())
                .is_some_and(|(old, union)| old.len() < union.len()) =>
        {
            EnrichmentDifference::Complementary
        }
        _ => EnrichmentDifference::Conflicting,
    };
    Ok(EnrichmentField {
        field,
        current: current_display,
        proposed: display(proposed.as_ref())?,
        complement,
        difference,
    })
}

pub(crate) fn select(
    input: &mut MediaInput,
    offered: &ExternalOfferedFields,
    selections: &[EnrichmentSelection],
) -> Result<Vec<EnrichmentSelection>, ExternalError> {
    if selections.len() > Field::ALL.len() {
        return Err(ExternalError::InvalidInput("fields"));
    }
    let current = ExternalOfferedFields::from_input(input);
    let mut selected = Vec::new();
    for (index, selection) in selections.iter().enumerate() {
        let field = selection.field;
        if selections[..index].iter().any(|old| old.field == field) {
            return Err(ExternalError::InvalidInput("fields"));
        }
        let proposed = offered
            .value(field)
            .ok_or(ExternalError::InvalidInput(field.code()))?;
        let old = current.value(field);
        if old.as_ref() == Some(&proposed) {
            continue;
        }
        let list = if selection.mode == EnrichmentMode::Complement {
            Some(
                combined(old.as_ref(), &proposed)
                    .ok_or(ExternalError::InvalidInput(field.code()))?,
            )
        } else {
            None
        };
        apply(input, field, proposed, list)?;
        selected.push(*selection);
    }
    crate::catalog::validation::normalize_input(input)?;
    let updated = ExternalOfferedFields::from_input(input);
    if let Some(selection) = selected
        .iter()
        .find(|selection| updated.value(selection.field).is_none())
    {
        return Err(ExternalError::InvalidInput(selection.field.code()));
    }
    selected.retain(|selection| current.value(selection.field) != updated.value(selection.field));
    Ok(selected)
}

fn apply(
    input: &mut MediaInput,
    field: Field,
    proposed: Value<'_>,
    list: Option<Vec<String>>,
) -> Result<(), ExternalError> {
    match (field, &mut input.details, proposed) {
        (Field::Title, _, Value::Text(value)) => input.title = value.to_owned(),
        (Field::OriginalTitle, _, Value::Text(value)) => {
            input.original_title = Some(value.to_owned())
        }
        (Field::ReleaseDate, _, Value::Date(value)) => input.release_date = Some(value),
        (Field::EndDate, _, Value::Date(value)) => input.end_date = Some(value),
        (Field::ReleaseState, _, Value::State(value)) => input.release_state = Some(value),
        (Field::Genres, _, Value::Genres(value)) => {
            input.genres = list.unwrap_or_else(|| value.into_iter().map(str::to_owned).collect())
        }
        (Field::Author, Details::Book { authors, .. }, Value::Names(value))
        | (Field::Mangaka, Details::Manga { authors, .. }, Value::Names(value))
        | (
            Field::Director,
            Details::Film {
                directors: authors, ..
            },
            Value::Names(value),
        )
        | (
            Field::Studio,
            Details::Anime {
                studios: authors, ..
            },
            Value::Names(value),
        )
        | (
            Field::Illustrator,
            Details::Manga {
                illustrators: authors,
                ..
            }
            | Details::Comics {
                illustrators: authors,
                ..
            },
            Value::Names(value),
        )
        | (
            Field::Scenarist,
            Details::Comics {
                writers: authors, ..
            },
            Value::Names(value),
        )
        | (
            Field::Colorist,
            Details::Comics {
                colorists: authors, ..
            },
            Value::Names(value),
        ) => {
            *authors = list.unwrap_or_else(|| value.to_vec());
        }
        (Field::Edition, Details::Book { edition, .. }, Value::Text(value))
        | (
            Field::Publisher,
            Details::Comics {
                publisher: edition, ..
            },
            Value::Text(value),
        ) => *edition = Some(value.to_owned()),
        (
            Field::PageCount,
            Details::Book {
                page_count: count, ..
            },
            Value::Count(value),
        )
        | (
            Field::SeasonsCount,
            Details::Series {
                seasons_count: count,
                ..
            },
            Value::Count(value),
        )
        | (
            Field::EpisodesCount,
            Details::Series {
                episodes_count: count,
                ..
            }
            | Details::Anime {
                episodes_count: count,
                ..
            },
            Value::Count(value),
        )
        | (
            Field::Duration,
            Details::Film {
                duration: count, ..
            },
            Value::Count(value),
        )
        | (
            Field::ChaptersCount,
            Details::Manga {
                chapters_count: count,
                ..
            },
            Value::Count(value),
        )
        | (
            Field::VolumeCount,
            Details::Manga {
                volume_count: count,
                ..
            }
            | Details::Comics {
                volume_count: count,
                ..
            },
            Value::Count(value),
        ) => *count = Some(value),
        (Field::Format, Details::Manga { format, .. }, Value::MangaFormat(value)) => {
            *format = value
        }
        (Field::Format, Details::Comics { format, .. }, Value::ComicsFormat(value)) => {
            *format = value
        }
        (
            Field::SourceMaterial,
            Details::Anime {
                source_material, ..
            },
            Value::SourceMaterial(value),
        ) => *source_material = Some(value),
        (Field::Demographic, Details::Manga { demographic, .. }, Value::Demographic(value)) => {
            *demographic = Some(value)
        }
        _ => return Err(ExternalError::InvalidInput(field.code())),
    }
    Ok(())
}
