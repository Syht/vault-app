#requires -Version 7.4
param(
    [Parameter(Mandatory)]
    [string] $Executable,

    [Parameter(Mandatory)]
    [string] $DataPath,

    [Parameter(Mandatory)]
    [string] $Identifier,

    [ValidateSet('library', 'covers', 'covers-ipc', 'dashboard')]
    [string] $Suite = 'library'
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$validationIncrement = if ($Suite -eq 'dashboard') { 'l69' } elseif ($Suite -ne 'library') { 'l68' } else { 'l67' }
if ($Identifier -cnotmatch "^com\.syht\.vault\.$validationIncrement\.smoke\.[a-f0-9]{8}$") {
    throw "The smoke identifier must use the $validationIncrement smoke namespace."
}
$validationRoot = Join-Path $repositoryRoot ".agent/$validationIncrement-native-validation"
$validationExe = (Resolve-Path -LiteralPath $Executable).Path
$validationData = [IO.Path]::GetFullPath($DataPath)
$validationDataParent = [IO.Path]::GetDirectoryName($validationData)
if ($validationDataParent -ine $validationRoot -or (Test-Path -LiteralPath $validationData)) {
    throw "The smoke data path must be a fresh direct child of .agent/$validationIncrement-native-validation."
}
foreach ($directory in @((Join-Path $repositoryRoot '.agent'), $validationRoot)) {
    if (Test-Path -LiteralPath $directory) {
        if ((Get-Item -LiteralPath $directory -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'The validation directory must not contain a redirect.'
        }
    }
}

$binaryText = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($validationExe))
$portableDataPath = $validationData.Replace('\', '/')
if (!$binaryText.Contains($Identifier) -or
    (!$binaryText.Contains($portableDataPath) -and !$binaryText.Contains($validationData))) {
    throw 'The executable must embed the smoke identifier and the isolated data path.'
}

$runId = [Guid]::NewGuid().ToString('N')
$logs = New-Item -ItemType Directory -Path (Join-Path $validationRoot "$Identifier-$runId")
$checkScript = Join-Path $PSScriptRoot 'personal-library.mjs'
function Invoke-ValidationWindow([string] $Phase) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $probe.Start()
    $port = $probe.LocalEndpoint.Port
    $probe.Stop()
    $stderr = Join-Path $logs.FullName "$Phase.stderr.txt"
    $browserProfile = Join-Path $logs.FullName 'webview'
    $browserOptions = @{
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=$port --no-proxy-server"
        WEBVIEW2_USER_DATA_FOLDER = $browserProfile
    }
    # UI Automation must find the native file picker on the interactive desktop.
    $windowStyle = if ($Suite -eq 'covers') { 'Normal' } else { 'Hidden' }
    $process = Start-Process -FilePath $validationExe -PassThru -WindowStyle $windowStyle `
        -Environment $browserOptions -RedirectStandardError $stderr
    try {
        $ready = $false
        $deadline = [DateTime]::UtcNow.AddSeconds(20)
        while ([DateTime]::UtcNow -lt $deadline) {
            if ($process.HasExited) { throw "The smoke executable exited with code $($process.ExitCode)." }
            $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
            $activeListeners = @($listeners | Where-Object Port -EQ $port)
            if ($activeListeners | Where-Object { ![Net.IPAddress]::IsLoopback($_.Address) }) {
                throw 'The WebView debugging endpoint must bind only to loopback.'
            }
            if ($activeListeners.Count -gt 0) {
                try {
                    $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/list" -NoProxy -TimeoutSec 1
                    if ($targets | Where-Object url -Match '^https?://tauri\.localhost/') {
                        $ready = $true
                        break
                    }
                } catch {
                    Write-Verbose $_
                }
            }
            Start-Sleep -Milliseconds 250
        }
        if (!$ready) { throw "The local WebView2 endpoint on port $port did not become ready. See $stderr." }

        & node $checkScript $Phase $port $Suite $logs.FullName $process.Id (Join-Path $validationData 'vault.sqlite3')
        if ($LASTEXITCODE -ne 0) { throw "WebView2 validation failed in phase $Phase." }
    } catch {
        Write-Warning $_
        throw
    } finally {
        $process.Refresh()
        if (!$process.HasExited) {
            [void] $process.CloseMainWindow()
            if (!$process.WaitForExit(8000)) {
                $process.Kill()
                $process.WaitForExit()
                throw "The validation window did not close normally in phase $Phase."
            }
        }
        if ($process.ExitCode -ne 0) { throw "Unexpected application exit code $($process.ExitCode)." }
    }
}

Invoke-ValidationWindow 'fresh'
Invoke-ValidationWindow 'restart'
& node $checkScript 'database' 0 $Suite (Join-Path $validationData 'vault.sqlite3')
if ($LASTEXITCODE -ne 0) { throw 'Read-only SQLite validation failed.' }
Write-Output "Validated isolated SQLite file at $validationData"
