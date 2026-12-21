# From a clean checkout, with the pinned public data archive in dist/ and npm's cache populated.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
if (git status --porcelain) { throw 'Commit changes before packaging HEAD.' }
$node = (Get-Command node.exe).Source
if ((Get-AuthenticodeSignature $node).Status -ne 'Valid' -or (& $node -p 'process.arch') -ne 'x64') { throw 'Signed x64 Node required' }
$release = Get-Content poe-db/data-release.json -Raw | ConvertFrom-Json
$data = "dist/$($release.asset)"
if ((Get-FileHash $data).Hash -ne $release.sha256) { throw 'Data SHA-256 mismatch' }
$stage = 'dist/pkg-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$root = "$stage/PoE-Lab"
New-Item -ItemType Directory -Path $root | Out-Null
git archive --format=tar -o "$stage/src.tar" HEAD
if ($LASTEXITCODE) { throw 'git archive failed' }
tar -xf "$stage/src.tar" -C $root
if ($LASTEXITCODE) { throw 'extract failed' }
foreach ($dir in 'builds','backups','personal','KNOWLEDGE.md','poe-db/docs/dev/HANDOFF.local.md','poe-db/vendor/pob','poe-db/data','poe-db/cache','poe-db/references/repairs','dist','runtime') {
    if (Test-Path -LiteralPath "$root/$dir") { throw "Unexpected $dir" }
}
if (Get-ChildItem "$root/research" -Force | Where-Object Name -ne '330') { throw 'Private research' }
New-Item -ItemType Directory -Path "$root/runtime","$root/dist" | Out-Null
Copy-Item $node,(Join-Path (Split-Path $node) 'LICENSE') "$root/runtime"
Copy-Item $data "$root/dist"
Push-Location "$root/poe-db"
try {
    npm.cmd ci --offline --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    & $node --input-type=module -e "import {portableManifest} from './scripts/portable-pob.mjs'; portableManifest()"
    if ($LASTEXITCODE) { throw 'Portable manifest mismatch' }
} finally { Pop-Location }
$file = "$stage/PoE-Lab-win-x64.zip"
tar -a -cf $file -C $stage PoE-Lab
if ($LASTEXITCODE) { throw 'zip creation failed' }
Write-Output $file
Write-Output (Get-FileHash $file).Hash
