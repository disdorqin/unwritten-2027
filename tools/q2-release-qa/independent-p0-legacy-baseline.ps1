param([Parameter(Mandatory=$true)][string]$LegacyDependencies)
$ErrorActionPreference='Stop'
if (!$env:DEVSPACE_MANAGED_TEMP) { throw 'Run under managed_temp in the audit checkout.' }
$sha='dbd2c6e018a0fa989d333f3818a748050cdfc37b'
$here=(Get-Location).Path
$scratch=$env:DEVSPACE_MANAGED_TEMP
$source=Join-Path $scratch 'release-3.6'
$archive=Join-Path $scratch 'release-3.6.tar'
$nested=Join-Path $source 'tools/voxel-tavern'
$deps=(Resolve-Path -LiteralPath $LegacyDependencies).Path
foreach($match in @('vite:6.4.1','three:0.183.2','postprocessing:6.39.6')){
  $name,$version=$match.Split(':')
  if((Get-Content -LiteralPath (Join-Path $deps "$name/package.json") -Raw|ConvertFrom-Json).version -ne $version){throw "Unexpected $name dependency"}
}
New-Item -ItemType Directory -Path $source | Out-Null
git archive --format=tar "--output=$archive" $sha
if($LASTEXITCODE){throw 'Immutable source archive failed'}
tar -xf $archive -C $source
if($LASTEXITCODE){throw 'Immutable source extraction failed'}
New-Item -ItemType Junction -Path (Join-Path $source 'node_modules') -Target (Join-Path $here 'node_modules') | Out-Null
New-Item -ItemType Junction -Path (Join-Path $nested 'node_modules') -Target $deps | Out-Null
$env:VITE_TOWN_RELEASE=$sha
Push-Location $nested
try{
  node (Join-Path $deps 'vite/bin/vite.js') build --mode town-preview
  if($LASTEXITCODE){throw '3.6 official nested client build failed'}
}finally{Pop-Location}
# Only the disposable QA harness receives the archive version in lieu of git HEAD.
# Keep source, production entry, controls and server untouched.
$qa=Join-Path $source 'tools/verify-v35-ordinary-browser.mjs'
$original=[IO.File]::ReadAllText($qa)
$text=[regex]::Replace($original,'const release=execFileSync[^\r\n]+',"const release='$sha';")
if($text -eq $original){throw 'Missing 3.6 QA release binding'}
[IO.File]::WriteAllText($qa,$text)
Push-Location $source
try{node $qa (Join-Path $scratch 'evidence'); exit $LASTEXITCODE}finally{Pop-Location}
