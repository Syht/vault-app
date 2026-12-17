use serde::{Deserialize, Serialize};
use time::{Date, Month};

type DateKey = (u16, u8, u8);
type DateBounds = (DateKey, DateKey);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "precision", rename_all = "snake_case", deny_unknown_fields)]
pub enum PartialDate {
    Year { year: u16 },
    Month { year: u16, month: u8 },
    Day { year: u16, month: u8, day: u8 },
}

impl PartialDate {
    pub fn from_iso(value: &str) -> Option<Self> {
        let bytes = value.as_bytes();
        if !matches!(bytes.len(), 4 | 7 | 10)
            || !bytes.iter().enumerate().all(|(index, byte)| {
                if index == 4 || index == 7 {
                    *byte == b'-'
                } else {
                    byte.is_ascii_digit()
                }
            })
        {
            return None;
        }
        let year = value[..4].parse().ok()?;
        let date = if value.len() == 4 {
            Self::Year { year }
        } else {
            let month = value[5..7].parse().ok()?;
            if value.len() == 7 {
                Self::Month { year, month }
            } else {
                Self::Day {
                    year,
                    month,
                    day: value[8..].parse().ok()?,
                }
            }
        };
        date.bounds()?;
        Some(date)
    }

    pub fn to_iso(self) -> String {
        match self {
            Self::Year { year } => format!("{year:04}"),
            Self::Month { year, month } => format!("{year:04}-{month:02}"),
            Self::Day { year, month, day } => format!("{year:04}-{month:02}-{day:02}"),
        }
    }

    pub fn bounds(self) -> Option<DateBounds> {
        match self {
            Self::Year { year } if (1..=9999).contains(&year) => {
                Some(((year, 1, 1), (year, 12, 31)))
            }
            Self::Month { year, month } if (1..=9999).contains(&year) => {
                let month_value = Month::try_from(month).ok()?;
                let day = month_value.length(i32::from(year));
                Some(((year, month, 1), (year, month, day)))
            }
            Self::Day { year, month, day } if (1..=9999).contains(&year) => {
                Date::from_calendar_date(i32::from(year), Month::try_from(month).ok()?, day)
                    .ok()?;
                Some(((year, month, day), (year, month, day)))
            }
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_actual_precision_and_validates_calendar_bounds() {
        for value in ["0001", "1998", "2000-02", "2000-02-29", "9999-12-31"] {
            assert_eq!(PartialDate::from_iso(value).unwrap().to_iso(), value);
        }
        for value in [
            "0000",
            "99999",
            "2000-2",
            "2000-13",
            "2000-02-00",
            "1900-02-29",
            "２０００",
        ] {
            assert_eq!(PartialDate::from_iso(value), None);
        }
        assert_eq!(
            PartialDate::from_iso("2000-02").and_then(PartialDate::bounds),
            Some(((2000, 2, 1), (2000, 2, 29))),
        );
    }
}
