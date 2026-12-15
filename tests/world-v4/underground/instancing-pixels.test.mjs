import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile,stat,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';import {build} from 'esbuild';import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {buildCompiledRegistry} from '../../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
async function withBrowser(run,fixtures=new Map(),hardware=false){
 const code=(await build({entryPoints:['tests/world-v4/underground/instancing-pixels.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife'})).outputFiles[0].text;
 const root=path.resolve('public'),missing=[];
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost');
   if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body><script src="/test.js"></script></body></html>');return}
   if(u.pathname==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return}
   if(u.pathname==='/favicon.ico'){res.statusCode=204;res.end();return}
   const fixture=fixtures.get(u.pathname);if(fixture){res.setHeader('Content-Type',fixture.type);res.end(fixture.bytes);return}
   const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile())throw Error('not file');
   res.setHeader('Content-Type',({'.png':'image/png','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{missing.push(req.url);res.statusCode=404;res.end('not found')}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true,args:hardware?['--enable-gpu','--enable-unsafe-webgpu',...(process.platform==='win32'?['--use-angle=d3d11']:[]),'--force_high_performance_gpu']:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage(hardware?{viewport:{width:1920,height:1080},deviceScaleFactor:1}:{});page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await run(page,missing);
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
}
test('real WebGL2 software render parity for public Q2 instancing path',{timeout:180000},()=>withBrowser(async(page,missing)=>{
  const result=await page.evaluate(()=>window.runInstancingPixels());
  console.log('C_Q2_WEBGL '+JSON.stringify(result));
  assert.match(result.renderer,/SwiftShader/i);assert.equal(result.after,0);assert.deepEqual(missing,[]);
  const routes=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/first-item-mine-camp.json','utf8')).offline.routes;
  const set=await page.evaluate(route=>window.runHlodSet(route),routes[0].points);
  console.log('C_HLOD_SET '+JSON.stringify(set));
  assert.match(set.renderer,/SwiftShader/i);assert.equal(set.groups.length,13);assert.equal(set.after,0);assert.deepEqual(set.groups.filter(g=>!g.pass).map(g=>g.id),['uw.c.connected.camp-return-link/passage']);assert.equal(set.combined.parentCount,12);assert.equal(set.combined.pass,true);assert.equal(set.combined.restoredExact,true);assert.deepEqual(missing,[]);
}));
test('real WebGL2 context loss and recovery preserves mine V/S',{timeout:90000},()=>withBrowser(async(page,missing)=>{
 const recovery=await page.evaluate(()=>window.runDeviceRecovery());console.log('C_DEVICE_RECOVERY '+JSON.stringify(recovery));
 assert.equal(recovery.epoch,1);assert.equal(recovery.restored,true);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 Cosmos cross-face mixed LOD V/S atomicity',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const terrain=await page.evaluate(()=>window.runCosmosGpu());console.log('C_COSMOS_GPU '+JSON.stringify(terrain));
 assert.equal(terrain.refined.active,6);assert.equal(terrain.eastFine.active,9);assert.equal(terrain.released.bytes,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 Meshopt HLOD decode and raw fallback',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const routes=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/first-item-mine-camp.json','utf8')).offline.routes;
 const result=await page.evaluate(route=>window.runMeshoptSet(route),routes[0].points);
 console.log('C_HLOD_MESHOPT '+JSON.stringify(result));assert.equal(result.decoderDenied,true);assert.equal(result.closureRejects.length,2);assert.equal(result.rawBytes,10468776);assert.equal(result.meshoptBytes,4011980);assert.ok(result.parity.every(p=>p.exact));assert.deepEqual(missing,[]);
}));
test('actual WebGL2 Q2 public pipeline exact native shader evidence',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runQ2PublicPipeline());console.log('C_Q2_PUBLIC_PIPELINE '+JSON.stringify(r));assert.equal(r.rows.length,6);assert.ok(r.rows.every(x=>x.result.q2.nativeFrame.observedDraws>0&&x.result.q2.ready>0&&x.result.q2.failed===0));assert.equal(r.after.res,0);assert.deepEqual(missing,[]);
}));
for(const backend of ['webgl2','webgpu'])test('hardware native Q2 public pipeline '+backend,{timeout:150000,skip:process.env.UW_RTX_ACCEPTANCE!=='1'},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(b=>window.runQ2PublicPipeline(b,true),backend);console.log('C_Q2_RTX_PIPELINE '+JSON.stringify(r));assert.equal(r.rows.length,6);assert.ok(r.rows.every(x=>x.result.q2.nativeFrame.observedDraws>0&&x.result.q2.ready>0&&x.result.q2.failed===0));assert.ok(r.rows.every(x=>x.result.q2.software!==true));assert.match(r.rows[0].result.q2.renderer??'',backend==='webgl2'?/NVIDIA.*RTX 4060/i:/nvidia.*lovelace|NVIDIA.*RTX 4060/i);assert.ok(r.rows.every(x=>x.result.q2.nativeFrame.timing.requestToEvidenceMs>=x.result.q2.nativeFrame.timing.requestToFrameEndMs));assert.equal(r.after.res,0);assert.deepEqual(missing,[]);
},new Map(),true));
test('actual WebGL2 Q2 covered budgeted prewarm and drain',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runQ2PublicPipeline('webgl2',false,true));
 console.log('C_COVERED_PREWARM '+JSON.stringify(r));assert.equal(r.cancelled,true);assert.equal(r.prewarm.ready,true);assert.equal(r.prewarm.prewarm.drain.status,'drained');assert.equal(r.after.res,0);assert.deepEqual(missing,[]);
}));
test('hardware WebGPU Q2 covered budgeted prewarm and drain',{timeout:150000,skip:process.env.UW_RTX_ACCEPTANCE!=='1'},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runQ2PublicPipeline('webgpu',true,true));
 console.log('C_COVERED_RTX '+JSON.stringify(r));assert.equal(r.cancelled,true);assert.equal(r.prewarm.ready,true);assert.equal(r.prewarm.prewarm.drain.status,'drained');assert.equal(r.after.res,0);assert.match(r.rows[0].result.q2.renderer??'',/nvidia.*lovelace|NVIDIA.*RTX 4060/i);assert.deepEqual(missing,[]);
},new Map(),true));
test('actual WebGL2 offline UV2 lightmap binding and rollback',{timeout:90000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runLightmap());console.log('C_LIGHTMAP '+JSON.stringify(result));assert.equal(result.restored.exact,true);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 disjoint HLOD and instancing ownership',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const routes=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/first-item-mine-camp.json','utf8')).offline.routes;
 const result=await page.evaluate(route=>window.runHybridVisuals(route),routes[0].points);console.log('C_HYBRID '+JSON.stringify(result));assert.equal(result.after,0);assert.equal(result.hlodFirst.selected.length,12);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 decoded resource budget and five reentries',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runDecodedBudget());console.log('C_DECODED_BUDGET '+JSON.stringify(result));assert.equal(result.cycles.length,5);assert.equal(result.after.gpuEstimatedBytes,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 verified texture sharing and device recovery',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runVerifiedTextures());console.log('C_TEXTURE_POOL '+JSON.stringify(result));assert.equal(result.restoredExact,true);assert.equal(result.missingPin,true);assert.equal(result.verifiedTextureless,true);assert.equal(result.queuedVerifiedDecode.cancelled,true);assert.equal(result.queuedVerifiedDecode.after,0);assert.equal(result.poolAfter.references,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 all 94 closed underground chunks texture ownership',{timeout:240000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runFullTextures());console.log('C_FULL_TEXTURES '+JSON.stringify(result));assert.equal(result.domains.reduce((n,d)=>n+d.mounted,0),94);assert.equal(result.domains.reduce((n,d)=>n+d.instances,0),3533);assert.equal(result.domains.reduce((n,d)=>n+d.visibleFrames,0),94);assert.equal(result.pool.references,0);assert.equal(result.dependencyDenied,true);assert.equal(result.peakEncoded,7971185);assert.deepEqual(missing,[]);
}));
test('RTX4060 hardware candidate 1080p cold and warm turns, 60s real route and five reentries',{timeout:240000,skip:process.env.UW_RTX_ACCEPTANCE!=='1'},()=>withBrowser(async(page,missing)=>{
 const route=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/first-item-mine-camp.json','utf8')).offline.routes[0].points;
 const cycles=[];
 for(let i=0;i<3;i++){const r=await page.evaluate(([route,i])=>window.runRtxSoak(route,i,i===2?60000:0),[route,i]);console.log('C_RTX_SOAK '+JSON.stringify(r));cycles.push(r);assert.match(r.renderer,/NVIDIA.*RTX 4060/i);assert.equal(r.after,0);assert.deepEqual(r.resolution,[1920,1080]);}
 assert.equal(cycles[2].reentries.length,5);assert.equal(cycles[2].active.blocked,0);assert.equal(cycles[2].hlodCount,12);assert.ok(cycles[2].active.elapsedMs>=60000);assert.deepEqual(missing,[]);
},new Map(),true));
for(const domain of ['crystal','mine','mine-2','warrior-city','palace'])test('RTX4060 whole domain 60s '+domain,{timeout:180000,skip:process.env.UW_RTX_ACCEPTANCE!=='1'},()=>withBrowser(async(page,missing)=>{
 const data=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/registry-candidate.json','utf8')),route=data.regions.flatMap(g=>g.rooms).find(c=>c.domainId==='underground/crystal').routes[0].worldPoints;
 const r=await page.evaluate(([d,route])=>window.runRtxFullDomain(d,route),['underground/'+domain,route]);console.log('C_RTX_DOMAIN '+JSON.stringify(r));assert.match(r.renderer,/NVIDIA.*RTX 4060/i);assert.equal(r.active.blocked,0);assert.ok(r.active.elapsedMs>=60000);assert.equal(r.after,0);assert.deepEqual(missing,[]);
},new Map(),true));
test('RTX4060 hardware full four-open 94-chunk 1080p coverage',{timeout:240000,skip:process.env.UW_RTX_ACCEPTANCE!=='1'},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runFullTextures(true,true));console.log('C_RTX_FULL_OPEN '+JSON.stringify(r));assert.match(r.renderer,/NVIDIA.*RTX 4060/i);assert.deepEqual(r.resolution,[1920,1080]);assert.equal(r.domains.reduce((n,d)=>n+d.mounted,0),94);assert.equal(r.domains.reduce((n,d)=>n+d.instances,0),3584);assert.equal(r.domains.reduce((n,d)=>n+d.colliders,0),9166);assert.equal(r.domains.reduce((n,d)=>n+d.visibleFrames,0),94);assert.equal(r.connectorZones,10);assert.equal(r.pool.references,0);assert.equal(r.after.gpuEstimatedBytes,0);assert.deepEqual(missing,[]);
},new Map(),true));
test('actual WebGL2 all 94 four-open underground chunks texture ownership',{timeout:240000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runFullTextures(true));console.log('C_FULL_OPEN_TEXTURES '+JSON.stringify(result));assert.equal(result.domains.reduce((n,d)=>n+d.mounted,0),94);assert.equal(result.domains.reduce((n,d)=>n+d.instances,0),3584);assert.deepEqual(result.partition,{chunks:94,rooms:219,portals:188});assert.equal(result.connectorZones,10);assert.equal(result.domains.reduce((n,d)=>n+d.visibleFrames,0),94);assert.equal(result.pool.references,0);assert.equal(result.dependencyDenied,true);assert.equal(result.after.gpuEstimatedBytes,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 city doors atomic dynamic V/S endpoints',{timeout:240000},()=>withBrowser(async(page,missing)=>{
 const source=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/registry-candidate.json','utf8'));
 const doors=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/c05-doors.json','utf8'));
 const routes=source.regions.find(g=>g.group==='city').rooms.filter(c=>doors.instances.some(d=>d.chunkId===c.chunkId)).map(c=>({chunkId:c.chunkId,points:c.routes[0].worldPoints}));
 const result=await page.evaluate(routes=>window.runCampDoors(routes,true),routes);console.log('C_CITY_DOORS '+JSON.stringify(result));assert.equal(result.rows.length,21);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
for(const [start,end,legacy] of [[0,16,false],[16,32,false],[0,7,true]])test('actual WebGL2 '+(legacy?'legacy':'scale')+' HLOD review '+start+'-'+end,{timeout:240000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(([s,e,l])=>window.runScaleHlod(s,e,l),[start,end,legacy]);
 const rows=result.rows.map(r=>[r.id,r.pass,r.before,r.after,r.maxLarge,r.maxMean,r.restored,r.reason??null]);
 const combined=result.combined.map(r=>[r.chunkId,r.pass,r.groups,r.before,r.after,r.maxLarge,r.maxMean,r.restored]);
 console.log('C_SCALE_HLOD '+JSON.stringify({start,end,renderer:result.renderer,rows,combined,chunks:result.chunks,after:result.after}));
 assert.match(result.renderer,/SwiftShader/i);assert.equal(result.chunks,end-start);assert.equal(result.after,0);assert.ok(result.rows.length);assert.deepEqual(missing,[]);
}));
for(const group of ['river','city','palace'])test('actual WebGL2 joined original '+group+' aperture owner',{timeout:180000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(group=>window.runApertureReview(group),group);console.log('C_JOINED_DEEP_APERTURE '+JSON.stringify(result));
 assert.equal(result.rows.length,1);const row=result.rows[0];assert.ok(row.closedWallBlocked&&row.openWallClear&&row.sourceFootReady&&row.sourceRollback&&row.walkPass);assert.equal(row.samples,row.supportedSamples);assert.equal(row.blocked,0);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 joined original mine aperture owner',{timeout:180000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runApertureReview(true));console.log('C_JOINED_MINE_APERTURE '+JSON.stringify(result));
 assert.equal(result.rows.length,1);const row=result.rows[0];assert.ok(row.closedWallBlocked&&row.openWallClear&&row.sourceFootReady&&row.sourceRollback&&row.walkPass);assert.equal(row.samples,row.supportedSamples);assert.equal(row.blocked,0);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 original R30 corridor V/S two domains and independent release',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runOriginalR30Corridors());console.log('C_ORIGINAL_R30_CORRIDORS '+JSON.stringify(r));assert.equal(r.rows.length,2);assert.equal(r.rows.reduce((n,x)=>n+x.instances,0),607);assert.equal(r.rows.reduce((n,x)=>n+x.routes.length,0),12);assert.ok(r.rows.every(x=>x.routes.every(y=>y.blocked===0)));assert.ok(r.badDenied&&r.independentRetirement);assert.equal(r.after,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 original town office V/S and cellar route',{timeout:90000},()=>withBrowser(async(page,missing)=>{
 const r=await page.evaluate(()=>window.runOriginalTownOffice());console.log('C_ORIGINAL_TOWN_OFFICE '+JSON.stringify(r));assert.equal(r.placements,2108);assert.equal(r.blocked,0);assert.equal(r.after,0);assert.deepEqual(missing,[]);
}));
async function originalTownFixture(){
 const root=path.resolve('assets-source/world-v4/legacy'),original=JSON.parse(await readFile(path.join(root,'runtime/c-legacy-budget-r1.registry.json'),'utf8')),chunks=original.chunks.filter(c=>c.domainId==='town'),ids=new Set(chunks.flatMap(c=>c.assetIds));
 const registry={...original,chunks,sharedAssets:Object.fromEntries([...ids].map(id=>[id,original.sharedAssets[id]])),sharedAssetDigests:Object.fromEntries([...ids].map(id=>[id,original.sharedAssetDigests[id]])),sidecarBaseUrl:'/models/legacy-fixture'};
 const fixtures=new Map(),pins=[];
 for(const a of Object.values(registry.sharedAssets)){for(const l of a.visual.lods){const bytes=await readFile(path.join(root,l.uri)),uri='/models/legacy-fixture/'+l.uri;assert.equal(createHash('sha256').update(bytes).digest('hex'),l.sha256);fixtures.set(uri,{bytes,type:'model/gltf-binary'});pins.push({uri,sha256:l.sha256,bytes:bytes.length,kind:'V'})}
 const bytes=Buffer.from((await readFile(path.join(root,a.collision.uri),'utf8')).replace(/\r\n/g,'\n'));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.collision.sha256);fixtures.set('/models/legacy-fixture/'+a.collision.uri,{bytes,type:'application/json'})}
 return {registry,pins,fixtures};
}
test('actual WebGL2 original town office with base town terrain and shared budget',{timeout:90000},async()=>{
 const {registry,pins,fixtures}=await originalTownFixture();
 await withBrowser(async(page,missing)=>{const r=await page.evaluate(([b,p])=>window.runOriginalTownOffice(b,p),[registry,pins]);console.log('C_ORIGINAL_TOWN_OFFICE_JOINED '+JSON.stringify(r));assert.equal(r.baseV,18);assert.equal(r.placements,2108);assert.equal(r.blocked,0);assert.equal(r.after,0);assert.deepEqual(missing,[])},fixtures);
});
test('actual WebGL2 joint original town transit and four-aperture resource lifecycle',{timeout:180000},async()=>{
 const {registry,pins,fixtures}=await originalTownFixture();
 await withBrowser(async(page,missing)=>{const r=await page.evaluate(([b,p])=>window.runJointOriginalRuntime(b,p),[registry,pins]);console.log('C_JOINT_ORIGINAL_RUNTIME '+JSON.stringify(r));assert.equal(r.indexed,100);assert.equal(r.rooms,219);assert.equal(r.portals,188);assert.equal(r.peak.budget.reservations,14);assert.equal(r.views.length,8);assert.equal(r.receivingFeet.length,4);assert.ok(r.badDenied&&r.cancelRollback&&r.foreignDomainDenied);assert.equal(r.after.budget.reservations,0);assert.equal(r.extraBuffers+r.extraTextures,0);assert.equal(r.authority,'none');assert.deepEqual(missing,[])},fixtures);
});
test('actual WebGL2 all four joined apertures in one shared loader and budget',{timeout:180000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runJoinedUndergroundSelection());console.log('C_JOINED_SELECTION '+JSON.stringify(result));
 assert.equal(result.counts.chunks,94);assert.equal(result.rows.length,4);assert.ok(result.rows.every(r=>r.blocked===0));assert.ok(result.closedDenied&&result.contextDenied&&result.sourceDenied&&result.duplicateDenied&&result.wrongOwnerDenied&&result.forgedDenied&&result.pendingDenied&&result.cancelRollback&&result.budgetDenied);assert.equal(result.reentries,5);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 four isolated aperture alternative owners',{timeout:180000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runApertureReview());console.log('C_APERTURE_RUNTIME '+JSON.stringify(result));
 assert.equal(result.rows.length,4);assert.equal(result.after,0);assert.equal(result.authority,'none');assert.ok(result.rows.every(r=>r.restored&&r.normalDenied&&r.wrongBaseDenied&&r.collisionDenied&&r.walkPass&&r.blocked===0&&!r.closedBoundaryReady&&!r.oldFootReady));assert.deepEqual(missing,[]);
}));
for(const domain of ['crystal','mine','mine-2','warrior-city','palace'])test('actual WebGL2 authored route domain '+domain,{timeout:240000},()=>withBrowser(async(page,missing)=>{
 const source=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/registry-candidate.json','utf8')),domainId='underground/'+domain;
 const routes=source.regions.flatMap(g=>g.rooms.filter(c=>c.domainId===domainId).flatMap(c=>c.routes.map(r=>({chunkId:c.chunkId,domainId,id:r.id,points:r.worldPoints}))));
 const result=await page.evaluate(([id,routes])=>window.runFullRoutes(id,routes),[domainId,routes]);
 console.log('C_FULL_ROUTES '+JSON.stringify({...result,rows:result.rows.map(r=>[r.chunkId,r.id,r.pass,r.frames,r.metres,r.maxHeightError,r.nonflat,r.blocked]),failures:result.rows.filter(r=>!r.pass)}));
 assert.equal(result.rows.length,routes.length);assert.deepEqual(result.rows.filter(r=>!r.pass),[]);assert.equal(result.summary.blocked,0);assert.equal(result.after,0);assert.equal(result.summary.visible,result.counts.chunks);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 D X02 pinned ridge walkway independent C review',{timeout:120000},async()=>{
 const d=path.resolve('../window-d'),source='assets-source/world-v4/space/d18-x02-ridge-walkway-v1/',review='assets-source/world-v4/review-d6-pre/';
 const verified=async(file,hash)=>{const bytes=await readFile(path.join(d,file));assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);return bytes};
 const variant=JSON.parse(await verified(source+'variant.json','0ff595a5bf6414420e51517d818d366cf0b412c79e9725063aa15c2cd991e223'));
 assert.equal(variant.mountAllowed,false);assert.equal(variant.defaultSelection,null);assert.equal(variant.requiresTotalControlAndCReview,true);
 const v=await verified('public'+variant.uri,variant.sha256),s=await verified(variant.sidecar,variant.sidecarSha256);
 await verified(variant.design,variant.designSha256);
 const receipt=JSON.parse(await readFile(path.join(d,review+'d18-x02-ridge-ab-compiler-receipt.json')));
 assert.equal(receipt.mountAllowed,false);assert.deepEqual(receipt.chunk.instances[0].transform,variant.transform);
 const compiled=buildCompiledRegistry([receipt.chunk],{assetRoot:d,publicRoot:path.join(d,'public/models'),sidecarRoot:d,sidecarBaseUrl:'/x02-fixture',includeCollisionIntegrity:true});
 const asset=compiled.sharedAssets[variant.assetId];assert.equal(asset.visual.lods[0].sha256,variant.sha256);assert.equal(asset.collision.sha256,variant.sidecarSha256);
 const pin={uri:variant.uri,sha256:variant.sha256,bytes:v.length,kind:'V'};
 await withBrowser(async(page,missing)=>{
  const result=await page.evaluate(([r,p])=>window.runX02Walkway(r,p),[compiled,pin]);console.log('C_X02_WALKWAY '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.equal(result.verified,1);assert.ok(result.metres>370);assert.deepEqual(missing,[]);
 },new Map([[variant.uri,{bytes:v,type:'model/gltf+json'}],['/x02-fixture/'+variant.sidecar,{bytes:s,type:'application/json'}]]));
});
test('actual WebGL2 legacy tavern entry upper floor and return',{timeout:180000},async()=>{
 const root=path.resolve('assets-source/world-v4/legacy');
 const chunks=await Promise.all(['town-core','town-street','town-landmark'].map(async id=>JSON.parse(await readFile(path.join(root,id+'.chunk.json'),'utf8'))));
 const registry=buildCompiledRegistry(chunks,{assetRoot:root,publicRoot:root,sidecarRoot:root,includeCollisionIntegrity:true,sidecarBaseUrl:'/models/legacy-fixture'});
 const fixtures=new Map(),pins=[];
 for(const a of Object.values(registry.sharedAssets)){
  for(const l of a.visual.lods){const bytes=await readFile(path.join(root,l.uri));assert.equal(createHash('sha256').update(bytes).digest('hex'),l.sha256);
   const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));assert.ok((doc.images??[]).every(im=>!im.uri||im.uri.startsWith('data:')));
   const uri='/models/legacy-fixture/'+l.uri;fixtures.set(uri,{bytes,type:'model/gltf-binary'});pins.push({uri,sha256:l.sha256,bytes:bytes.length,kind:'V'});
  }
  const bytes=await readFile(path.join(root,a.collision.uri));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.collision.sha256);fixtures.set('/models/legacy-fixture/'+a.collision.uri,{bytes,type:'application/json'});
 }
 await withBrowser(async(page,missing)=>{const result=await page.evaluate(([r,p])=>window.runLegacyTownRoute(r,p),[registry,pins]);console.log('C_LEGACY_TAVERN '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.equal(result.rows[3].pose.height,21.4);const opt=await page.evaluate(([r,p])=>window.runLegacyTownRoute(r,p,true),[registry,pins]);console.log('C_Q2_TAVERN '+JSON.stringify(opt));assert.equal(opt.blocked,0);assert.equal(opt.after,0);assert.deepEqual(opt.rows.map(x=>x.pixels),result.rows.map(x=>x.pixels));assert.ok(opt.rows.reduce((n,x)=>n+x.draws,0)<result.rows.reduce((n,x)=>n+x.draws,0));assert.deepEqual(missing,[])},fixtures);
});
test('actual WebGL2 legacy mirror lake frame correction and tiger approach',{timeout:180000},async()=>{
 const root=path.resolve('assets-source/world-v4/legacy'),read=async p=>JSON.parse(await readFile(path.join(root,p),'utf8'));
 const review=await read('runtime/c-mirror-lake-frame-r2.review.json'),old=await read('mirror-lake-core.chunk.json');
 const opts={assetRoot:root,publicRoot:root,sidecarRoot:root,includeCollisionIntegrity:true,sidecarBaseUrl:'/models/legacy-fixture'};
 const registry=buildCompiledRegistry([review.chunk],opts),oldRegistry=buildCompiledRegistry([old],opts),asset=Object.values(registry.sharedAssets)[0],lod=asset.visual.lods[0];
 assert.equal(lod.sha256,review.vHash);assert.equal(asset.collision.sha256,review.sidecarSha256);
 const fixtures=new Map(),v=await readFile(path.join(root,lod.uri)),pin={uri:'/models/legacy-fixture/'+lod.uri,sha256:lod.sha256,bytes:v.length,kind:'V'};
 fixtures.set(pin.uri,{bytes:v,type:'model/gltf-binary'});
 for(const a of [asset,Object.values(oldRegistry.sharedAssets)[0]]){const bytes=await readFile(path.join(root,a.collision.uri));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.collision.sha256);fixtures.set('/models/legacy-fixture/'+a.collision.uri,{bytes,type:'application/json'})}
 await withBrowser(async(page,missing)=>{const result=await page.evaluate(([r,o,p])=>window.runMirrorLake(r,o,p),[registry,oldRegistry,pin]);console.log('C_MIRROR_LAKE '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.equal(result.visualExact,true);assert.deepEqual(missing,[])},fixtures);
});
test('actual WebGL2 legacy ice palace forecourt and slide source frame',{timeout:180000},async()=>{
 const root=path.resolve('assets-source/world-v4/legacy'),review=JSON.parse(await readFile(path.join(root,'runtime/c-ice-palace-frame-r2.review.json'),'utf8'));
 const registry=buildCompiledRegistry([review.chunk],{assetRoot:root,publicRoot:root,sidecarRoot:root,includeCollisionIntegrity:true,sidecarBaseUrl:'/models/legacy-fixture'}),fixtures=new Map(),pins=[];
 for(const a of Object.values(registry.sharedAssets)){const row=review.rows.find(r=>r.assetId===a.assetId),l=a.visual.lods[0],v=await readFile(path.join(root,l.uri)),s=await readFile(path.join(root,a.collision.uri));
 assert.equal(l.sha256,row.vHash);assert.equal(a.collision.sha256,row.sidecarSha256);
 const uri='/models/legacy-fixture/'+l.uri;pins.push({uri,sha256:l.sha256,bytes:v.length,kind:'V'});fixtures.set(uri,{bytes:v,type:'model/gltf-binary'});fixtures.set('/models/legacy-fixture/'+a.collision.uri,{bytes:s,type:'application/json'});
 }
 await withBrowser(async(page,missing)=>{const result=await page.evaluate(([r,p,t])=>window.runIcePalace(r,p,t),[registry,pins,review.track]);console.log('C_ICE_PALACE '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.deepEqual(missing,[])},fixtures);
});
test('actual WebGL2 original first shaft visual and source clock',{timeout:180000},()=>withBrowser(async(page,missing)=>{
 const result=await page.evaluate(()=>window.runOriginalFirstShaft());console.log('C_ORIGINAL_FIRST_SHAFT '+JSON.stringify(result));assert.equal(result.clock,502);assert.equal(result.after,0);assert.equal(result.extraTextures,0);assert.ok(result.extraBuffers<=1);assert.deepEqual(missing,[]);
}));
test('actual WebGL2 original B C return shaft visual and source clock',{timeout:180000},async()=>{
 const p=await readFile('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json');
 await withBrowser(async(page,missing)=>{const result=await page.evaluate(()=>window.runOriginalReturnShaft());
  assert.ok(result.materialTrial);if(process.env.DEVSPACE_PHASE_EVIDENCE_DIR){const out=path.join(process.env.DEVSPACE_PHASE_EVIDENCE_DIR,'evidence');await mkdir(out,{recursive:true});await writeFile(path.join(out,'mine-rough-material-trial.png'),Buffer.from(result.materialTrial.png.split(',')[1],'base64'));}
  delete result.materialTrial.png;console.log('C_ORIGINAL_RETURN_SHAFT '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.equal(result.clock,502);assert.equal(result.extraTextures,0);assert.ok(result.extraBuffers<=1);assert.deepEqual(missing,[])},new Map([['/models/world-v4/legacy/c-original-return-room-policy-r1.json',{bytes:p,type:'application/json'}]]));
});
test('actual WebGL2 D fixed original sky core and C source policy routes',{timeout:180000},async()=>{
 const uri='/models/world-v4/sky/original-core-r1/original-core.glb',policyUri='/models/world-v4/legacy/c-original-sky-core-policy-r1.json';
 // Exact already-reviewed D commit; never consume a mutable peer working copy.
 const v=execFileSync('git',['show','cadcb30e5b05e7762c1136e93f45cbae06d6d291:public'+uri],{maxBuffer:16*1024*1024});
 assert.equal(createHash('sha256').update(v).digest('hex'),'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b');
 const p=await readFile('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json');
 assert.equal(createHash('sha256').update(p).digest('hex'),'b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5');
 await withBrowser(async(page,missing)=>{const result=await page.evaluate(()=>window.runOriginalSkyCore());console.log('C_SKY_CORE_RUNTIME '+JSON.stringify(result));assert.equal(result.blocked,0);assert.equal(result.after,0);assert.equal(result.reports.length,3);assert.deepEqual(missing,[])},new Map([[uri,{bytes:v,type:'model/gltf-binary'}],[policyUri,{bytes:p,type:'application/json'}]]));
});
test('actual WebGL2 camp doors atomic dynamic V/S endpoints',{timeout:120000},()=>withBrowser(async(page,missing)=>{
 const source=JSON.parse(await readFile('assets-source/world-v4/underground/c6-pre/registry-candidate.json','utf8'));
 const routes=source.regions.find(g=>g.group==='mine').rooms.filter(c=>/camp-(dormitory|canteen|tool-house|infirmary)$/.test(c.chunkId)).map(c=>({chunkId:c.chunkId,points:c.routes[0].worldPoints}));
 const result=await page.evaluate(routes=>window.runCampDoors(routes),routes);console.log('C_CAMP_DOORS '+JSON.stringify(result));assert.equal(result.rows.length,4);assert.equal(result.after,0);assert.deepEqual(missing,[]);
}));
