# Windows personal library regression

Run from the repository root on a Windows desktop with PowerShell 7.4 or newer, the Vault build toolchain and WebView2. Install the locked frontend dependencies before building.

Build a release executable with a dedicated Tauri identifier and data path. These commands create a fresh configuration for each run.

```powershell
$validationSuffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$validationIdentifier = "com.syht.vault.l66.smoke.$validationSuffix"
$validationRoot = Join-Path (Get-Location).Path '.agent/l66-native-validation'
$validationData = Join-Path $validationRoot "$validationSuffix-data"
$validationConfig = Join-Path $validationRoot "$validationSuffix.json"
$validationTarget = Join-Path $validationRoot 'target'
New-Item -ItemType Directory -Force -Path $validationRoot | Out-Null
@{
    identifier = $validationIdentifier
    productName = 'Vault L6.6 Smoke'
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

The runner checks the embedded configuration, requires a fresh data path, and assigns a separate WebView2 profile to each launch. It checks all four library commands through the real Tauri IPC boundary, including the three add outcomes, metadata preservation, stale-profile errors, search and pagination, and global deletion protection. After restarting it checks the Catalog startup route and library UI, then opens the isolated SQLite file read-only to check schema version, integrity and the persisted association.

The WebView debugging endpoint binds to loopback for the lifetime of each launch. Logs and test data are preserved under `.agent/l66-native-validation/`. Icon rendering, theme and responsive layout remain part of the manual acceptance steps.
