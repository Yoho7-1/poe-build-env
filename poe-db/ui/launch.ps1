param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$labPort = 4317
if ($env:POE_LAB_PORT) { $labPort = [int]$env:POE_LAB_PORT }
$url = "http://127.0.0.1:$labPort"
$lock = $null
$ownsLock = $false
function Test-Lab {
    try {
        $state = Invoke-RestMethod "$url/api/state" -TimeoutSec 2
        return ($null -ne $state.learning -and $null -ne $state.uploads -and $null -ne $state.corpus)
    } catch { return $false }
}
try {
    if ($labPort -lt 1024 -or $labPort -gt 65535) { throw 'Invalid POE_LAB_PORT (1024-65535).' }
    $hash = [Security.Cryptography.SHA256]::Create()
    try { $key = ([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant())))).Replace('-', '') }
    finally { $hash.Dispose() }
    $lock = [Threading.Mutex]::new($false, "Local\PoELearningLab-$key-$labPort")
    try { $ownsLock = $lock.WaitOne(30000) } catch [Threading.AbandonedMutexException] { $ownsLock = $true }
    if (-not $ownsLock) { throw 'Another launch is still in progress. Please try again.' }
    if (-not (Test-Lab)) {
        $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
        if (-not $node) { throw 'Node.js 24+ is required. Install Node.js, then open this shortcut again.' }
        $major = [int]((& $node --version) -replace '^v(\d+).*$', '$1')
        if ($major -lt 24) { throw 'Node.js 24+ is required.' }
        $logs = Join-Path $root 'research/lab/ui'
        New-Item -ItemType Directory -Path $logs -Force | Out-Null
        $supervisor = Join-Path $PSScriptRoot 'supervise.ps1'
        $process = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',('"'+$supervisor+'"'),'-NodeExecutable',('"'+$node+'"')) -WorkingDirectory $root -WindowStyle Hidden -PassThru
        $ready = $false
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            if (Test-Lab) { $ready = $true; break }
            $process.Refresh()
            if ($process.HasExited) { break }
            Start-Sleep -Milliseconds 500
        }
        if (-not $ready) { throw 'The lab could not start. Check research/lab/ui/server.stderr.log. The port may be occupied by another application.' }
    }
    if (-not $NoBrowser) { Start-Process $url }
} catch {
    if ($NoBrowser) { Write-Error $_; exit 1 }
    $popup = New-Object -ComObject WScript.Shell
    $popup.Popup($_.Exception.Message, 0, 'PoE Learning Lab', 16) | Out-Null
    exit 1
} finally {
    if ($ownsLock) { $lock.ReleaseMutex() }
    if ($lock) { $lock.Dispose() }
}
