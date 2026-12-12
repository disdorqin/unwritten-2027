param([Parameter(Mandatory=$true)][string]$LegacyDependencies,[switch]$ReviewCamera)
$ErrorActionPreference='Stop'
if (!$env:DEVSPACE_MANAGED_TEMP) { throw 'Run under managed_temp in the audit checkout.' }
$sha='dbd2c6e018a0fa989d333f3818a748050cdfc37b'
$here=(Get-Location).Path
$scratch=$env:DEVSPACE_MANAGED_TEMP
$source=Join-Path $scratch 'release-3.6'
$nested=Join-Path $source 'tools/voxel-tavern'
$deps=(Resolve-Path -LiteralPath $LegacyDependencies).Path
foreach($match in @('vite:6.4.1','three:0.183.2','postprocessing:6.39.6')){
  $name,$version=$match.Split(':')
  if((Get-Content -LiteralPath (Join-Path $deps "$name/package.json") -Raw|ConvertFrom-Json).version -ne $version){throw "Unexpected $name dependency"}
}
New-Item -ItemType Directory -Path $source | Out-Null
@'
import subprocess, sys
rev, path = sys.argv[1:]
with subprocess.Popen(['git','archive',rev], stdout=subprocess.PIPE) as archive:
    tar = subprocess.run(['tar','-xf','-','-C',path], stdin=archive.stdout)
    archive.stdout.close()
    if archive.wait() or tar.returncode:
        raise SystemExit('Immutable source extraction failed')
'@ | python -B - $sha $source
if($LASTEXITCODE){throw 'Immutable source extraction failed'}
# Reuse dependency bytes without external junctions or a new install.
# Never edit dependency files; Vite's disposable output/cache paths are new.
@'
import os, stat, sys
from pathlib import Path
for src, dst in zip(sys.argv[1::2], sys.argv[2::2]):
    src, dst = Path(src), Path(dst)
    for root, dirs, files in os.walk(src):
        root = Path(root)
        def is_reparse(path):
            return getattr(path.lstat(), 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        dirs[:] = [n for n in dirs if n not in {'.cache','.vite','.vite-temp'} and not is_reparse(root/n)]
        target = dst / root.relative_to(src)
        target.mkdir(parents=True, exist_ok=True)
        for n in files:
            f = root/n
            if stat.S_ISREG(f.lstat().st_mode) and not is_reparse(f):
                os.link(f, target/n)
'@ | python -B - (Join-Path $here 'node_modules') (Join-Path $source 'node_modules') $deps (Join-Path $nested 'node_modules')
if($LASTEXITCODE){throw 'Readonly dependency hardlinks failed'}
$env:VITE_TOWN_RELEASE=$sha
if($ReviewCamera){
  # Disposable QA only: draw on the original renderer, then restore view.
  $viewer=Join-Path $nested 'town-blockout/viewer.ts'
  $v=[IO.File]::ReadAllText($viewer)
  $anchor='      } else renderer.render(scene, camera);'
  if(([regex]::Matches($v,[regex]::Escape($anchor))).Count -ne 1){throw 'Legacy normal world render anchor changed'}
  $probe=@'
      } else {
        const p=Reflect.get(window,'__p0AuditCamera') as {eye:[number,number,number];target:[number,number,number];inside:boolean}|undefined;
        if(!p) renderer.render(scene,camera);
        else {
          const position=camera.position.clone(), rotation=camera.quaternion.clone(), fov=camera.fov;
          try {
            camera.position.set(...p.eye);camera.lookAt(...p.target);camera.fov=58;camera.updateProjectionMatrix();
            updateTavernInteriorVisibility(tavern,camera.position,p.inside);
            renderer.render(scene,camera);
          } finally {
            camera.position.copy(position);camera.quaternion.copy(rotation);camera.fov=fov;
            camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
            updateTavernInteriorVisibility(tavern,camera.position,insideTavern);
          }
        }
      }
'@
  [IO.File]::WriteAllText($viewer,$v.Replace($anchor,$probe))
}
Push-Location $nested
try{
  node (Join-Path $nested 'node_modules/vite/bin/vite.js') build --mode town-preview
  if($LASTEXITCODE){throw '3.6 official nested client build failed'}
}finally{Pop-Location}
# Only the disposable QA harness receives the archive version in lieu of git HEAD.
# Keep source, production entry, controls and server untouched.
$qa=Join-Path $source 'tools/verify-v35-ordinary-browser.mjs'
$original=[IO.File]::ReadAllText($qa)
$text=[regex]::Replace($original,'const release=execFileSync[^\r\n]+',"const release='$sha';")
if($text -eq $original){throw 'Missing 3.6 QA release binding'}
if($ReviewCamera){
 $anchor="   await page.screenshot({path:join(out,name+'.png')});"
 if(!$text.Contains($anchor)){throw 'Missing baseline screenshot anchor'}
 $captures=@'
   arm.cameraOnly=[];
   for(const [name,eye,target,inside] of [
     ...[0,90,180,270].map(yaw=>['birth-'+yaw,[223,13.62,-180],[223+Math.sin(yaw*Math.PI/180),13.62,-180-Math.cos(yaw*Math.PI/180)],false]),
     ['tavern-exterior',[159,18,-246],[159,20,-230],false],
     ['tavern-interior',[159,17.6,-228],[157,17.6,-233],true]
   ]){
     await page.evaluate(p=>{window.__p0AuditCamera=p;},{eye,target,inside});
     await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
     await page.locator('#scene canvas').screenshot({path:join(out,name+'.png')});
     arm.cameraOnly.push({name,eye,target,inside,fov:58});
   }
   await page.evaluate(()=>delete window.__p0AuditCamera);
'@
 $text=$text.Replace($anchor,$anchor+[Environment]::NewLine+$captures)
 $schedule=[ordered]@{dawnEpoch=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-120000;beaconOffsetsAfterDusk=@(0..11 | ForEach-Object {50000+$_*11000});cueFreshnessMs=60000}
 $env:TOWN_NIGHT_SCHEDULE=$schedule|ConvertTo-Json -Compress
}
[IO.File]::WriteAllText($qa,$text)
Push-Location $source
try{node $qa (Join-Path $scratch 'evidence'); exit $LASTEXITCODE}finally{Pop-Location}
