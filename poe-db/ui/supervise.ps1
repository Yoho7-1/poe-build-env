param([Parameter(Mandatory=$true)][string]$NodeExecutable)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$logs=Join-Path $root 'research/lab/ui'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
for($attempt=0;$attempt -lt 4;$attempt++){
    $server=Start-Process -FilePath $NodeExecutable -ArgumentList ('"'+(Join-Path $PSScriptRoot 'server.mjs')+'"') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'server.stdout.log') -RedirectStandardError (Join-Path $logs 'server.stderr.log') -PassThru
    # Retain the native handle before exit. Wait only for the server, not its
    # persistent PoB descendants; Windows PowerShell can otherwise lose ExitCode.
    $serverHandle=$server.Handle
    $server.WaitForExit()
    if($server.ExitCode -eq 0){exit 0}
    Add-Content -LiteralPath (Join-Path $logs 'restart.log') -Value ("{0:o} unexpected exit {1}; attempt {2}" -f (Get-Date),$server.ExitCode,($attempt+1))
    Start-Sleep -Seconds 3
}
exit 1
