use super::*;

#[test]
fn decodes_a_single_work_with_a_short_or_prefixed_key() {
    for body in [
        br#"{"docs":[{"key":"OL123W","title":"Public title"}]}"#.as_slice(),
        br#"{"docs":[{"key":"/works/OL123W","title":"Public \u0026 title"}]}"#.as_slice(),
    ] {
        assert_eq!(
            decode_search_response(body),
            (NetworkProbePhase::Complete, NetworkProbeOutcome::Success)
        );
    }
}

#[test]
fn distinguishes_empty_results_from_invalid_json_and_invalid_documents() {
    assert_eq!(
        decode_search_response(br#"{"docs":[]}"#),
        (NetworkProbePhase::Complete, NetworkProbeOutcome::NoResults)
    );

    for body in [
        b"not JSON".as_slice(),
        br#"{}"#,
        br#"{"docs":null}"#,
        br#"{"docs":[{"key":"/books/OL123M","title":"Edition"}]}"#,
        br#"{"docs":[{"key":"OLW","title":"Work without a number"}]}"#,
        br#"{"docs":[{"key":"OL123W","title":"  "}]}"#,
        br#"{"docs":[{"key":"OL123W","title":"First"},{"key":"OL124W","title":"Second"}]}"#,
    ] {
        assert_eq!(
            decode_search_response(body),
            (
                NetworkProbePhase::Decode,
                NetworkProbeOutcome::InvalidResponse
            )
        );
    }
}

#[test]
fn probe_only_identifies_itself_with_a_valid_public_contact() {
    let application = concat!("Vault/", env!("CARGO_PKG_VERSION"));
    let contact = "books+project@example.org";
    assert_eq!(
        OpenLibraryProbe::with_contact(Some(contact)).user_agent,
        format!("{application} ({contact})")
    );

    for contact in [
        None,
        Some("ADRESSE_EMAIL_DU_PROJET_A_REMPLACER"),
        Some("project@example.org\r\nAuthorization: secret"),
        Some("project@invalid..example.org"),
        Some("project @example.org"),
        Some("project@-example.org"),
    ] {
        assert_eq!(
            OpenLibraryProbe::with_contact(contact).user_agent,
            application
        );
    }
}
