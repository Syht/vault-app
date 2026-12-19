use std::{collections::BTreeMap, fmt};

use serde::{
    Deserialize, Deserializer,
    de::{Error, MapAccess, Visitor},
};
use serde_json::value::RawValue;

use crate::{
    catalog::{MediaDetails, MediaInput, PartialDate, ReleaseState},
    discovery::{ExternalAttribution, ExternalReference, ExternalSource},
};

#[derive(Deserialize)]
#[serde(remote = "MediaInput", deny_unknown_fields)]
struct PortableMetadata {
    title: String,
    original_title: Option<String>,
    description: Option<String>,
    release_date: Option<PartialDate>,
    end_date: Option<PartialDate>,
    release_state: Option<ReleaseState>,
    #[serde(default)]
    genres: Vec<String>,
    #[serde(deserialize_with = "details")]
    details: MediaDetails,
}

pub(super) fn metadata<'de, D: Deserializer<'de>>(input: D) -> Result<MediaInput, D::Error> {
    PortableMetadata::deserialize(input)
}

fn details<'de, D: Deserializer<'de>>(input: D) -> Result<MediaDetails, D::Error> {
    struct DetailFields;

    impl<'de> Visitor<'de> for DetailFields {
        type Value = BTreeMap<String, &'de RawValue>;

        fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
            formatter.write_str("work details")
        }

        fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
            let mut fields = BTreeMap::new();
            while let Some((key, value)) = map.next_entry::<String, &RawValue>()? {
                if fields.insert(key, value).is_some() {
                    return Err(A::Error::custom("duplicate work detail"));
                }
            }
            Ok(fields)
        }
    }

    let mut fields = input.deserialize_map(DetailFields)?;
    let obsolete = match fields
        .get("media_type")
        .and_then(|value| serde_json::from_str::<String>(value.get()).ok())
        .as_deref()
    {
        Some("BOOK") => Some("series"),
        Some("FILM") => Some("saga"),
        Some("COMICS") => Some("cycle"),
        _ => None,
    };
    if let Some(value) = obsolete.and_then(|key| fields.remove(key))
        && let Some(value) =
            serde_json::from_str::<Option<String>>(value.get()).map_err(D::Error::custom)?
    {
        let serialized_comics = obsolete == Some("cycle")
            && fields.get("format").is_some_and(|format| {
                serde_json::from_str::<String>(format.get()).is_ok_and(|format| format == "SERIES")
            });
        if super::validate_text(&value).is_err() || value.chars().count() > 255 || serialized_comics
        {
            return Err(D::Error::custom("invalid historical grouping field"));
        }
    }
    let json = serde_json::to_string(&fields).map_err(D::Error::custom)?;
    serde_json::from_str(&json).map_err(D::Error::custom)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    struct WireDetails {
        #[serde(deserialize_with = "details")]
        details: MediaDetails,
    }

    #[test]
    fn keeps_only_valid_historical_grouping_fields_out_of_the_model() {
        let valid = serde_json::from_str::<WireDetails>(
            r#"{"details":{"media_type":"BOOK","series":"  A series  ","page_count":10}}"#,
        )
        .unwrap();
        assert!(matches!(
            valid.details,
            MediaDetails::Book {
                page_count: Some(10),
                ..
            }
        ));

        for invalid in [
            r#"{"media_type":"BOOK","series":" "}"#,
            r#"{"media_type":"BOOK","series":null,"series":"Duplicate"}"#,
            r#"{"media_type":"BOOK","series":null,"unrecognized":null}"#,
            r#"{"media_type":"BOOK","cycle":"Wrong variant"}"#,
            r#"{"media_type":"FILM","saga":"A\u0000B"}"#,
            r#"{"media_type":"COMICS","format":"SERIES","cycle":"Wrong format"}"#,
        ] {
            let json = format!(r#"{{"details":{invalid}}}"#);
            assert!(
                serde_json::from_str::<WireDetails>(&json).is_err(),
                "{invalid}"
            );
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableSource {
    reference: ExternalReference,
    canonical_url: String,
    verified_at: Option<String>,
    attributions: Vec<PortableAttribution>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum PortableAttribution {
    Current(ExternalAttribution),
    Obsolete(ObsoleteAttribution),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ObsoleteAttribution {
    #[serde(rename = "field")]
    _field: ObsoleteField,
    source_url: String,
    rights_policy: String,
    credit: String,
    #[serde(rename = "modified")]
    _modified: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum ObsoleteField {
    Saga,
}

pub(super) fn sources<'de, D: Deserializer<'de>>(
    input: D,
) -> Result<Vec<ExternalSource>, D::Error> {
    Vec::<PortableSource>::deserialize(input)?
        .into_iter()
        .map(|source| {
            let mut attributions = Vec::new();
            let mut discarded = false;
            for attribution in source.attributions {
                match attribution {
                    PortableAttribution::Current(value) => attributions.push(value),
                    PortableAttribution::Obsolete(value) if !discarded => {
                        for text in [&value.source_url, &value.rights_policy, &value.credit] {
                            super::validate_text(text).map_err(|_| {
                                D::Error::custom("invalid historical saga attribution")
                            })?;
                        }
                        discarded = true;
                    }
                    PortableAttribution::Obsolete(_) => {
                        return Err(D::Error::custom("duplicate historical saga attribution"));
                    }
                }
            }
            Ok(ExternalSource {
                reference: source.reference,
                canonical_url: source.canonical_url,
                verified_at: source.verified_at,
                attributions,
            })
        })
        .collect()
}
