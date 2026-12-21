# Windows native validation

Run from the repository root on a Windows desktop with PowerShell 7.4 or newer, the Vault build toolchain and WebView2. Install the locked frontend dependencies before building.

Build a release executable with a dedicated Tauri identifier and data path. These commands create a fresh configuration for each run.

```powershell
$validationSuffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$validationIdentifier = "com.syht.vault.validation.$validationSuffix"
$validationRoot = Join-Path (Get-Location).Path '.agent/native-validation'
$validationData = Join-Path $validationRoot "$validationSuffix-data"
$validationConfig = Join-Path $validationRoot "$validationSuffix.json"
$validationTarget = Join-Path $validationRoot 'target'
New-Item -ItemType Directory -Force -Path $validationRoot | Out-Null
@{
    identifier = $validationIdentifier
    productName = 'Vault Native Validation'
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

The runner checks the embedded configuration, requires a fresh data path, and isolates the WebView2 profile for the run. It exercises membership and tracking through real Tauri IPC, including catalog numeric validation, profile and entry isolation, status filtering, and changes to the shared average when a membership or profile is removed. After restarting it verifies persisted tracking, native library navigation and a keyboard rating update, then opens the isolated SQLite file read-only to check the current schema, integrity, foreign keys and stored tracking values. The manga fixture has chapter 42 against zero published chapters. Check both its progress warning and the dedicated rating confirmation.

The WebView debugging endpoint binds to loopback for the lifetime of each launch. Logs and test data are preserved under `.agent/native-validation/`. Icon rendering, theme and responsive layout remain part of the manual acceptance steps.

## Database checks

The four suites use `database.mjs` for the expected current schema (11), integrity and foreign keys before suite-specific assertions. Historical compatibility cases in Rust have independent expectations. Keep the desktop available for the interactive picker. For each suite check both the restart output and the final SQLite success message.

To test rejection after a successful run, use the matching `$suite` below. This changes only the version of a new disposable copy of the stopped synthetic database. Expect exit 1 and the schema assertion for 12 versus 11. Recheck the untouched original.

```powershell
$suite = 'library' # or dashboard, covers, l75
$db = Join-Path $validationData 'vault.sqlite3'
$copy = Join-Path $validationRoot ("negative-" + [Guid]::NewGuid().ToString('N') + ".sqlite3")
Copy-Item -LiteralPath $db -Destination $copy
node -e "const db = new (require('node:sqlite').DatabaseSync)(process.argv[1]); db.exec('PRAGMA user_version=12'); db.close()" $copy
if ($LASTEXITCODE) { throw 'Fixture creation failed' }
$result = node frontend/native-validation/personal-library.mjs database 0 $suite $copy 2>&1
if ($LASTEXITCODE -ne 1 -or "$result" -notmatch 'Unexpected Vault schema' -or
    "$result" -notmatch 'actual: 12' -or "$result" -notmatch 'expected: 11') {
    throw 'Unexpected negative control result'
}
node frontend/native-validation/personal-library.mjs database 0 $suite $db
if ($LASTEXITCODE) { throw 'Original database failed validation' }
```

## Windows cover regression

Use the same build procedure with a fresh suffix and `-Suite covers` on the runner. Run on an interactive Windows desktop with UI Automation available. The runner operates the Vault file picker and uses generated PNG fixtures. It checks cancellation, invalid files, raw JPEG responses over real WebView2 IPC, one-use prepared-image handles, profile isolation, and persisted shared and personal images. SQLite integrity, foreign keys and personal-image cleanup are verified after restart.

Use `-Suite covers-ipc` when the desktop cannot expose the picker to UI Automation. This variant seeds JPEG fixtures into the disposable database, checks the cover replacement request shapes and both scopes over native binary IPC, and checks restart persistence and removal. The picker and file import still require the interactive suite.

## Windows dashboard regression

Use the same isolated build procedure with a fresh suffix and `-Suite dashboard`. The suite checks
the real WebView2 IPC command, zero-filled summaries, the stable first three
works, valid and invalid adaptive limits, exact progress, profile isolation, stale generations, dashboard startup
after restarting, and the four persisted chapter positions.

## L7.5 Windows native regression

Use the isolated build procedure with a fresh suffix and `-Suite l75`. This
scenario uses real Windows WebView2 IPC and the current SQLite schema. It verifies
manual identity review and explicit reuse, catalog and personal-library Genre
filters, per-profile chapter progress, the review shown when a format makes
progress dormant, restored progress after switching back to Series, Dashboard
summaries, and restart persistence. The runner must use a fresh isolated data
path. It does not exercise external providers or native cover selection; those
remain covered by the dedicated provider and cover suites.
