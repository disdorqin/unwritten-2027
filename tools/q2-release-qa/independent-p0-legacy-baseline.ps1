param([Parameter(Mandatory=$true)][string]$LegacyDependencies,[switch]$ReviewCamera,[switch]$MineReview)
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
if($ReviewCamera -or $MineReview){
  # Disposable QA only: draw on the original renderer, then restore view.
  $viewer=Join-Path $nested 'town-blockout/viewer.ts'
  $v=[IO.File]::ReadAllText($viewer)
  $anchor='      } else renderer.render(scene, camera);'
  if(([regex]::Matches($v,[regex]::Escape($anchor))).Count -ne 1){throw 'Legacy normal world render anchor changed'}
  $probe=@'
      } else {
        const p=Reflect.get(window,'__p0AuditCamera') as {eye:[number,number,number];target:[number,number,number];inside:boolean;mine?:boolean}|undefined;
        if(!p) renderer.render(scene,camera);
        else {
          if(p.mine){
            const rock=undergroundRenderParent?.getObjectByName('underground-mine-rock');
            Reflect.set(window,'__p0MineAudit',{foot:presence.acceptedWorldDomainFoot(),room:presence.currentRoom(),host:undergroundDomain?.kind,rock:!!rock&&rock.visible,eye:camera.position.toArray()});
          }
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
if($ReviewCamera -and !$MineReview){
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
if($MineReview){
  $seed=@'
const result={release,entry:'/town-blockout.html',seeded:true,scope:'isolated restored guest camera only; not natural traversal',arms:[]};
const {createAnonymousGuestLedger}=await import('../src/presence/anonymous-guest-ledger.ts');
const {createServer}=await import('node:http');
const seedLedger=createAnonymousGuestLedger(ledger,{secureCookie:false});
const seedServer=createServer((req,res)=>seedLedger.respond(req,res));
let cookie;
try{
 await new Promise(r=>seedServer.listen(0,'127.0.0.1',r));
 const response=await fetch('http://127.0.0.1:'+seedServer.address().port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 cookie=response.headers.get('set-cookie').split(';')[0];
 const owner={},binding=seedLedger.bind({headers:{cookie}},owner);
 assert.ok(binding);
 assert.ok(seedLedger.commit(binding.principal,owner,binding.checkpoint,{domain:'underground/mine',revision:1,foot:{east:-119,north:189,height:-91.2,yaw:1.7784131865}}));
 seedLedger.release(binding.principal,owner);
}finally{await new Promise(r=>seedServer.close(r));seedLedger.close();}
'@
  $old="const result={release,entry:'/town-blockout.html',seeded:false,arms:[]};"
  if(!$text.Contains($old)){throw 'Missing A diagnostic seed anchor'}
  $text=$text.Replace($old,$seed).Replace('width:1280,height:720','width:1280,height:800')
  $old='   await ctx.addInitScript(()=>{'
  if(!$text.Contains($old)){throw 'Missing A diagnostic cookie anchor'}
  $cookie=@'
   const cookieSeparator=cookie.indexOf('=');
   await ctx.addCookies([{name:cookie.slice(0,cookieSeparator),value:cookie.slice(cookieSeparator+1),url:m[1]}]);
'@
  $text=$text.Replace($old,$cookie+[Environment]::NewLine+$old)
  $text=$text.Replace("persistent:true,domain:'town',revision:0","persistent:true,domain:'underground/mine',revision:1")
  $old="   await page.screenshot({path:join(out,name+'.png')});"
  if(!$text.Contains($old)){throw 'Missing A diagnostic capture anchor'}
  $capture=@'
   arm.cameraOnly=[];
   for(const [name,yaw] of [['left',1.1284131865189053],['forward',1.7784131865189075],['right',2.428413186518906]]){
    const eye=[-119,-89.59999694824217,-189];
    const target=[eye[0]+Math.sin(yaw),eye[1],eye[2]-Math.cos(yaw)];
    await page.evaluate(p=>{window.__p0AuditCamera=p;},{eye,target,inside:false,mine:true});
    await page.waitForFunction(()=>{
      const a=window.__p0MineAudit,f=a?.foot;
      return a?.host==='ready'&&a.rock&&f?.domainId==='underground/mine'&&Math.hypot(f.east+119,f.north-189,f.height+91.2)<.035;
    },null,{timeout:15000});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const original=await page.evaluate(()=>window.__p0MineAudit);
    await page.locator('#scene canvas').screenshot({path:join(out,'3.6-mine-'+name+'.png')});
    arm.cameraOnly.push({name,eye,target,fov:58,original});
   }
   await page.evaluate(()=>delete window.__p0AuditCamera);
'@
  $text=$text.Replace($old,$capture)
}
[IO.File]::WriteAllText($qa,$text)
Push-Location $source
try{
  if($MineReview){node --import tsx $qa (Join-Path $scratch 'evidence')}else{node $qa (Join-Path $scratch 'evidence')}
  exit $LASTEXITCODE
}finally{Pop-Location}
