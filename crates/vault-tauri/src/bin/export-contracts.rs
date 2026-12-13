use std::{env, fs, path::Path, process::ExitCode};

use vault_tauri::typescript_contract;

fn main() -> ExitCode {
    let check = match env::args().skip(1).collect::<Vec<_>>().as_slice() {
        [] => false,
        [arg] if arg == "--check" => true,
        _ => {
            eprintln!("Usage: export-contracts [--check]");
            return ExitCode::FAILURE;
        }
    };

    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../frontend/src/app/native/generated/contracts.ts");
    let contract = typescript_contract();
    if check {
        if fs::read_to_string(path).is_ok_and(|current| current == contract) {
            return ExitCode::SUCCESS;
        }
        eprintln!(
            "TypeScript contracts are missing or stale. Run export-contracts to regenerate them."
        );
        return ExitCode::FAILURE;
    }

    if let Err(error) = fs::write(path, contract) {
        eprintln!("Could not write TypeScript contracts: {error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
