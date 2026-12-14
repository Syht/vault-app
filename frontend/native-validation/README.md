# Windows personal library regression

Run from the repository root on a Windows desktop with PowerShell 7.4 or newer, the Vault build toolchain and WebView2. Install the locked frontend dependencies before building.

Build a release executable with a dedicated Tauri identifier and data path. These commands create a fresh configuration for each run.

```powershell
$validationSuffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$validationIdentifier = "com.syht.vault.l67.smoke.$validationSuffix"
$validationRoot = Join-Path (Get-Location).Path '.agent/l67-native-validation'
$validationData = Join-Path $validationRoot "$validationSuffix-data"
$validationConfig = Join-Path $validationRoot "$validationSuffix.json"
$validationTarget = Join-Path $validationRoot 'target'
New-Item -ItemType Directory -Force -Path $validationRoot | Out-Null
@{
    identifier = $validationIdentifier
    productName = 'Vault L6.7 Smoke'
    app = @{ appDirectoriesOverride = $validationData.Replace('\', '/') }
} | ConvertTo-Json -Compress | Set-Content -LiteralPath $validationConfig

$previousCargoTarget = $env:CARGO_TARGET_DIR
try {
    $env:CARGO_TARGET_DIR = $validationTarget
    npm --prefix frontend run tauri -- build --no-bundle --config $validationConfig
    if ($LASTEXITCODE -ne 0) { throw 'The Windows smoke build failed.' }
} finally {
    $env:CARGO_TARGET_DIR = $previousCargoTarget
}

pwsh -NoProfile -File frontend/native-validation/personal-library.ps1 `
    -Executable (Join-Path $validationTarget 'release/vault-tauri.exe') `
    -DataPath $validationData `
    -Identifier $validationIdentifier
```

The runner checks the embedded configuration, requires a fresh data path, and isolates the WebView2 profile for the run. It exercises membership and tracking through real Tauri IPC, including catalog numeric validation, profile and entry isolation, status filtering, and changes to the shared average when a membership or profile is removed. After restarting it verifies persisted tracking, native library navigation and a keyboard rating update, then opens the isolated SQLite file read-only to check schema v5, integrity, foreign keys and stored tracking values.

The WebView debugging endpoint binds to loopback for the lifetime of each launch. Logs and test data are preserved under `.agent/l67-native-validation/`. Icon rendering, theme and responsive layout remain part of the manual acceptance steps.

## Windows cover regression

Use the same build procedure with `l68` in the smoke identifier, `.agent/l68-native-validation` as the root, and `-Suite covers` on the runner. Run on an interactive Windows desktop with UI Automation available. The runner operates the Vault file picker and uses generated PNG fixtures. It checks cancellation, invalid files, raw JPEG responses over real WebView2 IPC, one-use prepared-image handles, profile isolation, and persisted shared and personal images. SQLite v6 integrity, foreign keys and personal-image cleanup are verified after restart.

Use `-Suite covers-ipc` when the desktop cannot expose the picker to UI Automation. This variant seeds JPEG fixtures into the disposable database, checks the cover replacement request shapes and both scopes over native binary IPC, and checks restart persistence and removal. The picker and file import still require the interactive suite.

## Windows dashboard regression

Use the same isolated build procedure with the `l69` smoke identifier, the
`.agent/l69-native-validation` root and `-Suite dashboard`. The suite checks
the real WebView2 IPC command, zero-filled summaries, the stable first three
works, valid and invalid adaptive limits, exact progress, profile isolation, stale generations, dashboard startup
after restarting, and SQLite v6 integrity.
