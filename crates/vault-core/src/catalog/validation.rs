use uuid::{Uuid, Variant};

use super::{CatalogError, GENRES, MediaDetails, MediaInput, titles::normalize_title};

pub(super) const MAX_CENTS: i64 = 999_999_999_999_999;

pub(super) fn media_id(value: &str) -> Result<Uuid, CatalogError> {
    entity_id(value, "id")
}

pub(super) fn entity_id(value: &str, field: &'static str) -> Result<Uuid, CatalogError> {
    Uuid::parse_str(value)
        .ok()
        .filter(|id| {
            id.get_version_num() == 4
                && id.get_variant() == Variant::RFC4122
                && id.to_string() == value
        })
        .ok_or(CatalogError::InvalidField(field))
}

pub(super) fn title_key(input: &MediaInput) -> Result<String, CatalogError> {
    let normalized = normalize_title(&input.title);
    if normalized.is_empty() || normalized.chars().count() > 768 {
        return Err(CatalogError::InvalidField("title"));
    }
    let text = |value: &str, max, field| {
        if value.contains('\0') || value.chars().count() > max {
            Err(CatalogError::InvalidField(field))
        } else {
            Ok(())
        }
    };
    text(&input.title, 255, "title")?;
    if input
        .description
        .as_ref()
        .is_some_and(|value| value.contains('\0'))
    {
        return Err(CatalogError::InvalidField("description"));
    }
    for (field, date) in [
        ("release_date", &input.release_date),
        ("end_date", &input.end_date),
    ] {
        if date.as_deref().is_some_and(|value| !is_date(value)) {
            return Err(CatalogError::InvalidField(field));
        }
    }
    for genre in &input.genres {
        if !is_genre(genre) {
            return Err(CatalogError::InvalidField("genres"));
        }
    }
    let fields: &[(&str, &Option<String>)] = match &input.details {
        MediaDetails::Book {
            author, edition, ..
        } => &[("author", author), ("edition", edition)],
        MediaDetails::Film { director, saga, .. } => &[("director", director), ("saga", saga)],
        MediaDetails::Series {
            showrunner,
            network,
            ..
        } => &[("showrunner", showrunner), ("network", network)],
        MediaDetails::Anime { studio, .. } => &[("studio", studio)],
        MediaDetails::Manga {
            mangaka,
            illustrator,
            ..
        } => &[("mangaka", mangaka), ("illustrator", illustrator)],
        MediaDetails::Comics {
            scenarist,
            illustrator,
            colorist,
            publisher,
            ..
        } => &[
            ("scenarist", scenarist),
            ("illustrator", illustrator),
            ("colorist", colorist),
            ("publisher", publisher),
        ],
    };
    for &(field, value) in fields {
        if let Some(value) = value {
            text(value, 255, field)?;
        }
    }
    Ok(normalized)
}

pub(super) fn is_genre(value: &str) -> bool {
    GENRES.contains(&value)
}

pub(crate) fn is_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    fn number(bytes: &[u8]) -> Option<u16> {
        bytes.iter().try_fold(0, |value, &digit| {
            digit
                .is_ascii_digit()
                .then(|| value * 10 + u16::from(digit - b'0'))
        })
    }
    let (Some(year), Some(month), Some(day)) = (
        number(&bytes[..4]),
        number(&bytes[5..7]),
        number(&bytes[8..]),
    ) else {
        return false;
    };
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    year > 0 && (1..=max_day).contains(&day)
}

pub(super) fn nonnegative_integer(
    value: Option<i32>,
    field: &'static str,
) -> Result<Option<i32>, CatalogError> {
    if value.is_some_and(|number| number < 0) {
        Err(CatalogError::InvalidField(field))
    } else {
        Ok(value)
    }
}

pub(super) fn nonnegative_cents(value: &str) -> Option<i64> {
    let (negative, digits) = if let Some(rest) = value.strip_prefix('-') {
        (true, rest)
    } else {
        (false, value.strip_prefix('+').unwrap_or(value))
    };
    let (whole, fractional) = digits.split_once('.').unwrap_or((digits, ""));
    if (whole.is_empty() && fractional.is_empty())
        || !fractional.bytes().all(|digit| digit.is_ascii_digit())
    {
        return None;
    }
    // Reject negative amounts even if rounding would turn them into zero.
    if negative
        && whole
            .bytes()
            .chain(fractional.bytes())
            .any(|digit| digit != b'0')
    {
        return None;
    }
    let whole = whole.bytes().try_fold(0_i64, |amount, digit| {
        if !digit.is_ascii_digit() {
            return None;
        }
        amount.checked_mul(10)?.checked_add(i64::from(digit - b'0'))
    })?;
    let [tens, units, rounding] = [0, 1, 2]
        .map(|index| i64::from(fractional.as_bytes().get(index).copied().unwrap_or(b'0') - b'0'));
    let magnitude = whole
        .checked_mul(100)?
        .checked_add(tens * 10 + units + i64::from(rounding >= 5))?;
    (magnitude <= MAX_CENTS).then_some(magnitude)
}

pub(super) fn format_cents(cents: i64) -> String {
    let magnitude = cents.unsigned_abs();
    let sign = if cents < 0 { "-" } else { "" };
    format!("{sign}{}.{:02}", magnitude / 100, magnitude % 100)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_exact_calendar_dates() {
        for date in ["0001-01-01", "2000-02-29", "2024-02-29", "9999-12-31"] {
            assert!(is_date(date));
        }
        for date in [
            "0000-01-01",
            "1900-02-29",
            "2025-02-29",
            "2025-04-31",
            "2025-12-00",
            "2025-13-01",
            "2025-1-01",
            "2025-01",
            "2025-01-01Z",
            "2025-０1-1",
        ] {
            assert!(!is_date(date));
        }
    }

    #[test]
    fn rounds_and_checks_exact_decimal_amounts() {
        for (decimal, expected) in [
            ("1.005", 101),
            ("1.004999", 100),
            ("0.004999", 0),
            ("0.005", 1),
            ("0", 0),
            ("-0.00", 0),
            ("+.5", 50),
            ("1.", 100),
            ("9999999999999.994", MAX_CENTS),
        ] {
            assert_eq!(nonnegative_cents(decimal), Some(expected), "{decimal}");
            assert_eq!(nonnegative_cents(&format_cents(expected)), Some(expected));
        }
        for decimal in [
            "9999999999999.995",
            "-1",
            "-1.005",
            "-0.005",
            "-0.0000000001",
            "-.0001",
            "-9999999999999.99",
            "-9999999999999.995",
            "10000000000000",
            "99999999999999999999999",
            "NaN",
            "1e2",
            "1,25",
            "",
            "-",
            ".",
            "1.2.3",
            " 1",
        ] {
            assert_eq!(nonnegative_cents(decimal), None, "{decimal}");
        }
    }
}
