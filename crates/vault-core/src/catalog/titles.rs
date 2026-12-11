use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

#[path = "unicode_age.rs"]
mod unicode_age;
use unicode_age::is_after_java_unicode;

pub(super) fn normalize_title(value: &str) -> String {
    let mut collapsed = String::new();
    let mut space = false;
    for character in java_nfc(value).chars() {
        if character.is_whitespace() {
            space = !collapsed.is_empty();
        } else {
            if space {
                collapsed.push(' ');
                space = false;
            }
            collapsed.push(character);
        }
    }
    if !collapsed.contains('Σ') {
        let mut lowercase = String::with_capacity(collapsed.len());
        for character in collapsed.chars() {
            push_lowercase(&mut lowercase, character);
        }
        return java_nfc(&lowercase);
    }

    // Java's root-locale sigma rule uses word boundaries rather than case-ignorable runs.
    let chars: Vec<_> = collapsed.chars().collect();
    let mut lowercase = String::with_capacity(collapsed.len());
    let mut start = 0;
    while start < chars.len() {
        let end = word_end(&chars, start);
        let final_cased = chars[start..end].iter().rposition(|&c| is_cased(c));
        let mut preceded_by_cased = false;
        for (index, &character) in chars[start..end].iter().enumerate() {
            if character == 'Σ' && preceded_by_cased && final_cased == Some(index) {
                lowercase.push('ς');
            } else {
                push_lowercase(&mut lowercase, character);
            }
            preceded_by_cased |= is_cased(character);
        }
        start = end;
    }
    java_nfc(&lowercase)
}

// A code point unassigned in Java's Unicode 15.0 data is inert under NFC and
// separates adjacent combining sequences. Keep that boundary with newer data.
fn java_nfc(value: &str) -> String {
    let mut normalized = String::with_capacity(value.len());
    let mut start = 0;
    for (index, character) in value.char_indices() {
        if is_after_java_unicode(character) {
            normalized.extend(value[start..index].nfc());
            normalized.push(character);
            start = index + character.len_utf8();
        }
    }
    normalized.extend(value[start..].nfc());
    normalized
}

fn push_lowercase(output: &mut String, character: char) {
    let lowercase = character.to_lowercase();
    if is_after_java_unicode(character) || lowercase.clone().any(is_after_java_unicode) {
        output.push(character);
    } else {
        output.extend(lowercase);
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum WordPart {
    Letter,
    Number,
}

fn word_part(character: char) -> Option<WordPart> {
    if is_after_java_unicode(character) {
        return None;
    }
    if character.is_numeric() {
        Some(WordPart::Number)
    } else if (character.is_alphabetic() && !is_combining_mark(character)
        || is_java_spacing_mark(character))
        && !matches!(character, '\u{3005}' | '\u{3041}'..='\u{3094}' | '\u{3099}'..='\u{309e}'
            | '\u{30a1}'..='\u{30fe}' | '\u{4e00}'..='\u{9fa5}' | '\u{f900}'..='\u{fa2d}')
    {
        Some(WordPart::Letter)
    } else {
        None
    }
}

fn is_java_spacing_mark(character: char) -> bool {
    let value = u32::from(character);
    JAVA_SPACING_MARKS
        .binary_search_by(|&(start, end)| {
            if value < start {
                std::cmp::Ordering::Greater
            } else if value > end {
                std::cmp::Ordering::Less
            } else {
                std::cmp::Ordering::Equal
            }
        })
        .is_ok()
}

// Ranges produced by Character.getType on Java 21.0.3. The root word iterator
// treats spacing marks as letters and attaches the other combining marks.
const JAVA_SPACING_MARKS: &[(u32, u32)] = &[
    (0x903, 0x903),
    (0x93b, 0x93b),
    (0x93e, 0x940),
    (0x949, 0x94c),
    (0x94e, 0x94f),
    (0x982, 0x983),
    (0x9be, 0x9c0),
    (0x9c7, 0x9c8),
    (0x9cb, 0x9cc),
    (0x9d7, 0x9d7),
    (0xa03, 0xa03),
    (0xa3e, 0xa40),
    (0xa83, 0xa83),
    (0xabe, 0xac0),
    (0xac9, 0xac9),
    (0xacb, 0xacc),
    (0xb02, 0xb03),
    (0xb3e, 0xb3e),
    (0xb40, 0xb40),
    (0xb47, 0xb48),
    (0xb4b, 0xb4c),
    (0xb57, 0xb57),
    (0xbbe, 0xbbf),
    (0xbc1, 0xbc2),
    (0xbc6, 0xbc8),
    (0xbca, 0xbcc),
    (0xbd7, 0xbd7),
    (0xc01, 0xc03),
    (0xc41, 0xc44),
    (0xc82, 0xc83),
    (0xcbe, 0xcbe),
    (0xcc0, 0xcc4),
    (0xcc7, 0xcc8),
    (0xcca, 0xccb),
    (0xcd5, 0xcd6),
    (0xcf3, 0xcf3),
    (0xd02, 0xd03),
    (0xd3e, 0xd40),
    (0xd46, 0xd48),
    (0xd4a, 0xd4c),
    (0xd57, 0xd57),
    (0xd82, 0xd83),
    (0xdcf, 0xdd1),
    (0xdd8, 0xddf),
    (0xdf2, 0xdf3),
    (0xf3e, 0xf3f),
    (0xf7f, 0xf7f),
    (0x102b, 0x102c),
    (0x1031, 0x1031),
    (0x1038, 0x1038),
    (0x103b, 0x103c),
    (0x1056, 0x1057),
    (0x1062, 0x1064),
    (0x1067, 0x106d),
    (0x1083, 0x1084),
    (0x1087, 0x108c),
    (0x108f, 0x108f),
    (0x109a, 0x109c),
    (0x1715, 0x1715),
    (0x1734, 0x1734),
    (0x17b6, 0x17b6),
    (0x17be, 0x17c5),
    (0x17c7, 0x17c8),
    (0x1923, 0x1926),
    (0x1929, 0x192b),
    (0x1930, 0x1931),
    (0x1933, 0x1938),
    (0x1a19, 0x1a1a),
    (0x1a55, 0x1a55),
    (0x1a57, 0x1a57),
    (0x1a61, 0x1a61),
    (0x1a63, 0x1a64),
    (0x1a6d, 0x1a72),
    (0x1b04, 0x1b04),
    (0x1b35, 0x1b35),
    (0x1b3b, 0x1b3b),
    (0x1b3d, 0x1b41),
    (0x1b43, 0x1b44),
    (0x1b82, 0x1b82),
    (0x1ba1, 0x1ba1),
    (0x1ba6, 0x1ba7),
    (0x1baa, 0x1baa),
    (0x1be7, 0x1be7),
    (0x1bea, 0x1bec),
    (0x1bee, 0x1bee),
    (0x1bf2, 0x1bf3),
    (0x1c24, 0x1c2b),
    (0x1c34, 0x1c35),
    (0x1ce1, 0x1ce1),
    (0x1cf7, 0x1cf7),
    (0x302e, 0x302f),
    (0xa823, 0xa824),
    (0xa827, 0xa827),
    (0xa880, 0xa881),
    (0xa8b4, 0xa8c3),
    (0xa952, 0xa953),
    (0xa983, 0xa983),
    (0xa9b4, 0xa9b5),
    (0xa9ba, 0xa9bb),
    (0xa9be, 0xa9c0),
    (0xaa2f, 0xaa30),
    (0xaa33, 0xaa34),
    (0xaa4d, 0xaa4d),
    (0xaa7b, 0xaa7b),
    (0xaa7d, 0xaa7d),
    (0xaaeb, 0xaaeb),
    (0xaaee, 0xaaef),
    (0xaaf5, 0xaaf5),
    (0xabe3, 0xabe4),
    (0xabe6, 0xabe7),
    (0xabe9, 0xabea),
    (0xabec, 0xabec),
    (0x11000, 0x11000),
    (0x11002, 0x11002),
    (0x11082, 0x11082),
    (0x110b0, 0x110b2),
    (0x110b7, 0x110b8),
    (0x1112c, 0x1112c),
    (0x11145, 0x11146),
    (0x11182, 0x11182),
    (0x111b3, 0x111b5),
    (0x111bf, 0x111c0),
    (0x111ce, 0x111ce),
    (0x1122c, 0x1122e),
    (0x11232, 0x11233),
    (0x11235, 0x11235),
    (0x112e0, 0x112e2),
    (0x11302, 0x11303),
    (0x1133e, 0x1133f),
    (0x11341, 0x11344),
    (0x11347, 0x11348),
    (0x1134b, 0x1134d),
    (0x11357, 0x11357),
    (0x11362, 0x11363),
    (0x11435, 0x11437),
    (0x11440, 0x11441),
    (0x11445, 0x11445),
    (0x114b0, 0x114b2),
    (0x114b9, 0x114b9),
    (0x114bb, 0x114be),
    (0x114c1, 0x114c1),
    (0x115af, 0x115b1),
    (0x115b8, 0x115bb),
    (0x115be, 0x115be),
    (0x11630, 0x11632),
    (0x1163b, 0x1163c),
    (0x1163e, 0x1163e),
    (0x116ac, 0x116ac),
    (0x116ae, 0x116af),
    (0x116b6, 0x116b6),
    (0x11720, 0x11721),
    (0x11726, 0x11726),
    (0x1182c, 0x1182e),
    (0x11838, 0x11838),
    (0x11930, 0x11935),
    (0x11937, 0x11938),
    (0x1193d, 0x1193d),
    (0x11940, 0x11940),
    (0x11942, 0x11942),
    (0x119d1, 0x119d3),
    (0x119dc, 0x119df),
    (0x119e4, 0x119e4),
    (0x11a39, 0x11a39),
    (0x11a57, 0x11a58),
    (0x11a97, 0x11a97),
    (0x11c2f, 0x11c2f),
    (0x11c3e, 0x11c3e),
    (0x11ca9, 0x11ca9),
    (0x11cb1, 0x11cb1),
    (0x11cb4, 0x11cb4),
    (0x11d8a, 0x11d8e),
    (0x11d93, 0x11d94),
    (0x11d96, 0x11d96),
    (0x11ef5, 0x11ef6),
    (0x11f03, 0x11f03),
    (0x11f34, 0x11f35),
    (0x11f3e, 0x11f3f),
    (0x11f41, 0x11f41),
    (0x16f51, 0x16f87),
    (0x16ff0, 0x16ff1),
    (0x1d165, 0x1d166),
    (0x1d16d, 0x1d172),
];

fn is_format(character: char) -> bool {
    matches!(character, '\u{0600}'..='\u{0605}' | '\u{061c}' | '\u{06dd}' | '\u{070f}'
        | '\u{0890}'..='\u{0891}' | '\u{08e2}' | '\u{180e}' | '\u{200b}'..='\u{200f}'
        | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{206f}' | '\u{feff}'
        | '\u{fff9}'..='\u{fffb}' | '\u{110bd}' | '\u{110cd}' | '\u{13430}'..='\u{1343f}'
        | '\u{1bca0}'..='\u{1bca3}' | '\u{1d173}'..='\u{1d17a}' | '\u{e0001}' | '\u{e0020}'..='\u{e007f}')
}

fn is_cased(character: char) -> bool {
    if is_after_java_unicode(character) {
        return false;
    }
    // Differences measured over all Unicode scalars against Java 21.0.3's
    // ConditionalSpecialCasing.isCased and Rust 1.100.1's casing predicates.
    if matches!(character,
            '\u{1c5}'
            | '\u{1c8}'
            | '\u{1cb}'
            | '\u{1f2}'
            | '\u{295}'
            | '\u{1f88}'..='\u{1f8f}'
            | '\u{1f98}'..='\u{1f9f}'
            | '\u{1fa8}'..='\u{1faf}'
            | '\u{1fbc}'
            | '\u{1fcc}'
            | '\u{1ffc}'
    ) {
        return true;
    }
    (character.is_uppercase() || character.is_lowercase())
        && !matches!(character,
            '\u{aa}'
            | '\u{ba}'
            | '\u{10fc}'
            | '\u{1d62}'..='\u{1d6a}'
            | '\u{1d78}'
            | '\u{1d9b}'..='\u{1dbf}'
            | '\u{2071}'
            | '\u{207f}'
            | '\u{2090}'..='\u{209c}'
            | '\u{2c7c}'..='\u{2c7d}'
            | '\u{a69c}'..='\u{a69d}'
            | '\u{a770}'
            | '\u{a7f2}'..='\u{a7f4}'
            | '\u{a7f8}'..='\u{a7f9}'
            | '\u{ab5c}'..='\u{ab5f}'
            | '\u{ab69}'
            | '\u{10780}'
            | '\u{10783}'..='\u{10785}'
            | '\u{10787}'..='\u{107b0}'
            | '\u{107b2}'..='\u{107ba}'
            | '\u{1e030}'..='\u{1e06d}'
            | '\u{1f130}'..='\u{1f149}'
            | '\u{1f150}'..='\u{1f169}'
            | '\u{1f170}'..='\u{1f189}'
        )
}

fn word_end(chars: &[char], start: usize) -> usize {
    let Some(mut part) = word_part(chars[start]) else {
        return start + 1;
    };
    let mut index = start + 1;
    while let Some(&character) = chars.get(index) {
        // Java 21's UTF-16 boundary lookup can stop just after a surrogate pair
        // that does not start the input. Preserve that boundary for final sigma.
        if index > 1 && chars[index - 1].len_utf16() == 2 {
            break;
        }
        if is_after_java_unicode(character) {
            break;
        }
        if let Some(next) = word_part(character) {
            part = next;
            index += 1;
        } else if is_combining_mark(character) || is_format(character) {
            index += 1;
        } else if joins_part(character, part) {
            let mut next = index + 1;
            while chars
                .get(next)
                .is_some_and(|&character| is_format(character))
            {
                next += 1;
            }
            if chars.get(next).copied().and_then(word_part) != Some(part) {
                break;
            }
            index = next + 1;
        } else {
            break;
        }
    }
    index
}

fn joins_part(character: char, part: WordPart) -> bool {
    match part {
        WordPart::Number => matches!(character, '"' | '\'' | '.' | ',' | '\u{066b}'),
        WordPart::Letter => {
            matches!(character, '"' | '\'' | '.' | '_' | '-' | '\u{00ad}' | '\u{058a}' | '\u{05be}'
            | '\u{1400}' | '\u{1806}' | '\u{2010}'..='\u{2015}' | '\u{2027}' | '\u{203f}'..='\u{2040}'
            | '\u{2054}' | '\u{2e17}' | '\u{2e1a}' | '\u{2e3a}'..='\u{2e3b}' | '\u{2e40}' | '\u{2e5d}'
            | '\u{301c}' | '\u{3030}' | '\u{30a0}' | '\u{fe31}'..='\u{fe34}' | '\u{fe4d}'..='\u{fe4f}'
            | '\u{fe58}' | '\u{fe63}' | '\u{ff0d}' | '\u{ff3f}' | '\u{10ead}')
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_historical_title_normalizer_oracle() {
        // Outputs captured from the legacy TitleNormalizer running on Java 21.0.3.
        for (source, expected) in [
            (
                " a\u{a0} e\u{301}\u{202f}\u{130} I \u{131}\u{a0}\u{ff26} ",
                "a é i\u{307} i ı ｆ",
            ),
            ("\u{3000}\u{2028}\u{a0}", ""),
            ("ΟΣ", "ος"),
            ("AΣ\u{345}", "aσ\u{345}"),
            ("AΣ\u{1d62}", "aς\u{1d62}"),
            ("AΣ\u{1d6b}", "aσ\u{1d6b}"),
            ("AΣ\u{1d77}", "aσ\u{1d77}"),
            ("AΣ\u{1d78}", "aς\u{1d78}"),
            ("AΣ\u{1f88}", "aσ\u{1f80}"),
            ("AΣ\u{37a}", "aσ\u{37a}"),
            ("AΣ\u{200d}B", "aσ\u{200d}b"),
            ("AΣाB", "aσाb"),
            ("-\u{345}Σ1", "-\u{345}σ1"),
            ("Ⅳ\u{ad}Σ1", "ⅳ\u{ad}σ1"),
            ("AΣ1,2B", "aσ1,2b"),
            ("AΣ1-B", "aς1-b"),
            ("AΣ_B", "aσ_b"),
            ("A-Σ", "a-ς"),
            ("AΣ.B", "aσ.b"),
            ("A’Σ", "a’σ"),
            ("A'Σ", "a'ς"),
            ("AΣ:B", "aς:b"),
            ("AΣ漢B", "aς漢b"),
            ("ⅣΣ", "ⅳς"),
            ("A😀Σ", "a😀σ"),
            ("𐐀Σ", "𐐨ς"),
            ("A𐐀Σ", "a𐐨σ"),
            ("AAΣ꟒", "aaς꟒"),
            ("\u{11382}\u{113c9}", "\u{11382}\u{113c9}"),
            ("\u{11383}", "\u{11383}"),
            ("AΣ\u{113c9}B", "aς\u{113c9}b"),
            ("AΣ𐐀", "aσ𐐨"),
            ("𐐀 Ç ΕΣ\u{301}", "𐐨 ç ες\u{301}"),
        ] {
            assert_eq!(normalize_title(source), expected, "{source:?}");
        }
    }
}
