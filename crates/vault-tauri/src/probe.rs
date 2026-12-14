use std::io::Write;

use crate::contracts::{ConnectivityOutcome, ConnectivityPhase, ConnectivityReport};
use vault_core::network::{
    NetworkProbeOutcome, NetworkProbePhase, NetworkProbeReport, OpenLibraryProbe,
};

#[tauri::command]
async fn run_connectivity_probe(
    probe: tauri::State<'_, OpenLibraryProbe>,
) -> Result<ConnectivityReport, ()> {
    let report = probe.run().await;
    let _ = writeln!(
        std::io::stderr(),
        "provider=open_library operation=search_probe phase={:?} outcome={:?} http_status={:?} elapsed_ms={}",
        report.phase,
        report.outcome,
        report.http_status,
        report.elapsed_ms,
    );
    Ok(report.into())
}

impl From<NetworkProbeReport> for ConnectivityReport {
    fn from(report: NetworkProbeReport) -> Self {
        let phase = match report.phase {
            NetworkProbePhase::ClientInitialization => ConnectivityPhase::ClientInitialization,
            NetworkProbePhase::RequestBudget => ConnectivityPhase::RequestBudget,
            NetworkProbePhase::Connection => ConnectivityPhase::Connection,
            NetworkProbePhase::HttpStatus => ConnectivityPhase::HttpStatus,
            NetworkProbePhase::Body => ConnectivityPhase::Body,
            NetworkProbePhase::Decode => ConnectivityPhase::Decode,
            NetworkProbePhase::Complete => ConnectivityPhase::Complete,
        };
        let outcome = match report.outcome {
            NetworkProbeOutcome::Success => ConnectivityOutcome::Success,
            NetworkProbeOutcome::NoResults => ConnectivityOutcome::NoResults,
            NetworkProbeOutcome::ClientUnavailable => ConnectivityOutcome::ClientUnavailable,
            NetworkProbeOutcome::Busy => ConnectivityOutcome::Busy,
            NetworkProbeOutcome::RateLimited => ConnectivityOutcome::RateLimited,
            NetworkProbeOutcome::ConnectionFailed => ConnectivityOutcome::ConnectionFailed,
            NetworkProbeOutcome::TimedOut => ConnectivityOutcome::TimedOut,
            NetworkProbeOutcome::HttpRejected => ConnectivityOutcome::HttpRejected,
            NetworkProbeOutcome::ServiceUnavailable => ConnectivityOutcome::ServiceUnavailable,
            NetworkProbeOutcome::BodyReadFailed => ConnectivityOutcome::BodyReadFailed,
            NetworkProbeOutcome::ResponseTooLarge => ConnectivityOutcome::ResponseTooLarge,
            NetworkProbeOutcome::InvalidResponse => ConnectivityOutcome::InvalidResponse,
        };
        // The wire format's JSON numbers are consumed by JavaScript.
        const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;
        Self {
            phase,
            outcome,
            http_status: report.http_status,
            retry_after_ms: report
                .retry_after_ms
                .map(|value| value.min(MAX_SAFE_INTEGER)),
            elapsed_ms: report.elapsed_ms.min(MAX_SAFE_INTEGER),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .manage(OpenLibraryProbe::default())
        .invoke_handler(tauri::generate_handler![run_connectivity_probe])
        .run(tauri::generate_context!());
    if result.is_err() {
        let _ = writeln!(
            std::io::stderr(),
            "Vault could not start the connectivity probe."
        );
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn probe_report_serializes_only_safe_fields() {
        let wire: ConnectivityReport = NetworkProbeReport {
            phase: NetworkProbePhase::HttpStatus,
            outcome: NetworkProbeOutcome::RateLimited,
            http_status: Some(429),
            retry_after_ms: Some(4_000),
            elapsed_ms: 128,
        }
        .into();
        assert_eq!(
            serde_json::to_value(wire).unwrap(),
            serde_json::json!({
                "phase": "http_status",
                "outcome": "rate_limited",
                "http_status": 429,
                "retry_after_ms": 4000,
                "elapsed_ms": 128
            })
        );
    }
}
