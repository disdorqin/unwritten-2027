import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {bindSelectedTerrain} from '../../../tools/asset-pipeline/import-source/sky-space-core/selected-terrain-bridge.ts';
import {verifyRadialMesh} from '../../../tools/asset-pipeline/import-source/sky-space-core/planet-envelope.ts';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {walkFacilitySpur} from './d18-x01-spur-controller.ts';
const C='c8531bf1c1537cbef12c19dbd521e3327c1fca2d',D='262cf899895266e726eea5d9a34136a9751b0cae',P='tools/asset-pipeline/import-source/space-terrain-lab',B='assets-source/world-v4/';
// Diagnostic only: compare the current committed provider against the original
// geometry/route receipts, without changing the historical reviewed source pin.
const auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',root=resolve(auditCurrent?'.':process.env.UW_C_WORKTREE??'../window-c');
const sha=(b:Buffer|Uint8Array)=>createHash('sha256').update(b).digest('hex'),git=(r:string,p:string)=>execFileSync('git',['show',r+':'+p],{maxBuffer:32*1024*1024}),json=(b:Buffer)=>JSON.parse(b.toString('utf8'));
function blobs(paths:string[]){const raw=execFileSync('git',['cat-file','--batch'],{input:paths.map(p=>D+':'+p).join('\n')+'\n',maxBuffer:64*1024*1024});let at=0;return paths.map(p=>{const end=raw.indexOf(10,at),h=raw.toString('ascii',at,end).split(' ');assert.equal(h[1],'blob',p);const n=Number(h[2]),b=raw.subarray(end+1,end+1+n);at=end+2+n;return b;});}
const cases=[['candidate-x01','alien/x01-red-canyon-mining','red','red-gravel'],['candidate-x03','alien/x03-garden-lakeside-ecology','garden','floating-garden'],['candidate-x04','alien/x04-garden-pillar-sanctuary','garden','floating-garden'],['candidate-x05','alien/x05-silent-rift-antenna','silent','silent-signal'],['candidate-x06','alien/x06-silent-crater-archive','silent','silent-signal']] as const;
for(const [siteId,sitePackage,body,planetId] of cases)test('actual C17 selected '+siteId+' terrain consumed by D on one immutable lease epoch',async()=>{
 if(auditCurrent){
  assert.equal(execFileSync('git',['-C',root,'status','--porcelain','--',P],{encoding:'utf8'}),'','audit requires committed provider bytes');
  console.log('D18_PROVIDER_AUDIT_ONLY '+JSON.stringify({reviewed:C,actualTree:execFileSync('git',['-C',root,'rev-parse','HEAD:'+P],{encoding:'utf8'}).trim(),changed:execFileSync('git',['-C',root,'diff','--name-only',C,'--',P],{encoding:'utf8'}).trim().split(/\r?\n/),productionAdmission:false}));
 }else assert.equal(execFileSync('git',['-C',root,'diff',C,'--',P],{encoding:'utf8'}),'','C changed selected provider since review');
 const imp=(p:string)=>import(pathToFileURL(resolve(root,P,p)).href);
 const [{createTerrainLab},{createSiteComposition},{createTerrainSelection},{createTerrainProvider},{digestAsync,concatBytes},{bindSelectedSiteSurface}]=await Promise.all(['candidate.ts','site-composition.ts','terrain-selection.ts','terrain-provider.ts','byte-hash.ts','selected-site-surface.ts'].map(imp));
 const dir=B+sitePackage+'/',ib=git(D,dir+'index.json'),index=json(ib),row=json(git(D,B+'review-d6-pre/d18-authored-site-seams-receipt.json')).rows.find((r:any)=>r.candidate===siteId),grid=new Float32Array(257*257).fill(NaN),refs=[];
 const tiles=blobs(index.chunks.map((p:string)=>dir+p)).map(json).flatMap((m:any)=>m.instances.filter((i:any)=>i.instanceId.startsWith('terrain-')).map((i:any)=>({i,a:m.assets.find((a:any)=>a.assetId===i.assetId)})));
 assert.equal(tiles.length,64);const sides=blobs(tiles.map(t=>t.a.collision.uri));
 for(let k=0;k<64;k++){const {i}=tiles[k],s=json(sides[k]),[e,n]=i.transform.position;for(let x=0;x<33;x++)for(let y=0;y<33;y++){const q=(e/2+x)*257+n/2+y,z=s.heightsEN[x][y];if(Number.isFinite(grid[q]))assert.equal(grid[q],z);grid[q]=z;}refs.push({id:i.instanceId,visualSha256:s.nearSha256,supportSha256:sha(sides[k])});}
 assert(grid.every(Number.isFinite));const input={id:row.candidate,planetId,sourceRevision:D,sourceDigest:sha(Buffer.from(JSON.stringify([sha(ib),refs,row]))),lat:row.lat,lon:row.lon,anchor:row.rigidAnchor,east:row.basis.east,north:row.basis.north,up:row.basis.up,grid,size:257,spacing:2,tileRefs:refs};
 const lock=git(C,B+'research/space-terrain-lab/c17-ring-route-lock.json'),expected=json(lock).rows.find((r:any)=>r.site===input.id),domain='lab-new-d18-selected-'+siteId,api=await createTerrainLab(domain,planetId);
 let provider:any,local:any,comp:any;
 try{
  comp=await createSiteComposition(api,input);assert.equal(comp.sourceDigest,expected.route.sourceDigest);assert.equal(comp.meshHash,expected.route.meshHash);
  const site={site:input.id,selectionKey:comp.key,sourceDigest:comp.sourceDigest,meshHash:comp.meshHash,generation:3,mesh:comp.mesh,coverage:comp.coverage,tileRefs:comp.tileRefs};
  const family=JSON.parse(comp.key)[1],sel=createTerrainSelection(domain,family),records=new Map<string,any>(),native=[];
  const key=(r:any)=>[r.face,r.level,r.i,r.j].join('/');
  for(const region of [...site.coverage.coveredRegions,...site.coverage.borderRegions]){
   const patch=api.patch(region),meshHash=await digestAsync(concatBytes([patch.heights,patch.positions,patch.indices,patch.normals])),identity={key:patch.key,meshHash,generation:2};
   const n={patch,meshHash,generation:2,ready:{visual:identity,support:identity}};await sel.verifyNative(n);verifyRadialMesh(body,patch);native.push(n);records.set(key(region),n);
  }
  verifyRadialMesh(body,comp.mesh);sel.installNativeBatch(native);await sel.verifySite(site);
  provider=createTerrainProvider(sel);await provider.bindSite(site,grid,lock);local=await bindSelectedSiteSurface(sel,site,grid,lock);
  sel.stageSite(site,0);assert.equal(provider.query(input.up),undefined);
  const identity={key:site.selectionKey,meshHash:site.meshHash,generation:3};
  const active=sel.activateSite(site.site,3,{transition:{visual:identity,support:identity},chart:refs.map(t=>({...t,generation:3})),border:site.coverage.borderRegions.map((r:any)=>({region:r,identity:records.get(key(r)).ready.visual}))});
  const accepted=new Set([JSON.stringify(identity),...site.coverage.borderRegions.map((r:any)=>JSON.stringify(records.get(key(r)).ready.visual))]);
  let allow=true,readRevision=active.revision;
  const read=()=>({siteActive:sel.isSiteActive(site),selectionRevision:readRevision,ownerReady:(id:any)=>allow&&accepted.has(JSON.stringify(id))});
  const binding={body,radiusM:500000,site,selectionRevision:active.revision,anchor:input.anchor,east:input.east,north:input.north,up:input.up};
  const bridge=bindSelectedTerrain(provider,binding,read);
  const pad=bridge.queryChart([64,64,index.landingCandidateENH[2]]);assert(pad&&pad.kind==='chart');assert(Math.abs(pad.enh[2]-grid[32*257+32])<.002);const padFacilityOffsetM=index.landingCandidateENH[2]-pad.enh[2];assert(Math.abs(padFacilityOffsetM-.07)<.002,'authored pad surface must remain separate from terrain');
  const ground=(siteId==='candidate-x01'?json(fs.readFileSync(B+'review-d6-pre/d19-x01-measured-foot-paths.json')).pathsENH[0].at(-1):[64,64,index.landingCandidateENH[2]-.07]) as ENH;
  const groundHit=bridge.queryChart(ground);assert(groundHit&&groundHit.kind==='chart');assert(Math.abs(groundHit.enh[2]-ground[2])<.002);
  const kinds=new Set<string>();let n=0,maxStep=0,maxSlope=0;const count=Math.ceil(local.lengthProjectedM/1.5),ring:ENH[]=[];
  for(let i=0;i<=count;i++){const p=local.pointAt(i/count),h=bridge.query(p);assert(h);ring.push(h.enh);kinds.add(h.kind);if(i){const r=bridge.probeCorridor(local.pointAt((i-1)/count),p);assert(r&&r.terrainOnly&&r.requiresBodyClearance);n+=r.samples;maxStep=Math.max(maxStep,r.maxStepM);maxSlope=Math.max(maxSlope,r.maxSlopeDegrees);}}
  assert.deepEqual([...kinds].sort(),['chart','native','transition']);
  assert.equal(bridge.probeCorridor(local.pointAt(0),local.pointAt(1)),undefined);
  assert.equal(bridge.probeCorridor(local.pointAt(.5),local.pointAt(.5,.2)),undefined);
  const exact=bridge.queryLocal(510,256,-100);assert(exact&&Math.hypot(exact.enh[0]-510,exact.enh[1]-256)<1e-6);
  assert.equal(bridge.queryLocal(NaN,256),undefined);
  const controller=await walkFacilitySpur(bridge,ring,b=>{allow=!b;},siteId,sitePackage);
  console.log('D18_SPUR_CONTROLLER '+JSON.stringify(controller));
  allow=false;assert.equal(bridge.queryChart(ground),undefined);assert.equal(bridge.queryLocal(510,256),undefined);allow=true;
  // The actual C segment runs, then its endpoint leases are withdrawn
  // without changing the epoch. The D bridge must reject that result.
  const from=local.pointAt(.1),to=local.pointAt(.101);assert(bridge.probeCorridor(from,to));let segmentRan=false;
  const withdrawn=bindSelectedTerrain({...provider,probeSegment:(...args:any[])=>{const r=provider.probeSegment(...args);assert(r);segmentRan=true;allow=false;return r;}},binding,read);
  assert.equal(withdrawn.probeCorridor(from,to),undefined);assert(segmentRan);allow=true;
  const oldGeneration=site.generation;site.generation++;assert.equal(bridge.queryChart(ground),undefined);assert.equal(bridge.probeCorridor(local.pointAt(.1),local.pointAt(.101)),undefined);site.generation=oldGeneration;
  assert(bridge.queryChart(ground));
  readRevision++;assert.equal(bridge.queryChart(ground),undefined);readRevision--;
  const epochChanged=bindSelectedTerrain(provider,binding,()=>({...read(),ownerReady:()=>{readRevision++;return true;}}));assert.equal(epochChanged.queryChart(ground),undefined);readRevision=active.revision;assert(bridge.queryLocal(510,256));
  assert.throws(()=>bindSelectedTerrain(provider,{...binding,radiusM:4200},read));assert.throws(()=>bindSelectedTerrain(provider,{...binding,anchor:input.anchor.map((x:number)=>x+1)},read));
  const rollback=sel.deactivateSite(site.site,3,0);assert.equal(provider.query(input.up)?.kind,'native');assert.equal(bridge.queryChart(ground),undefined);assert.equal(bridge.probeCorridor(local.pointAt(.1),local.pointAt(.101)),undefined);
  console.log('D18_SELECTED_BRIDGE '+JSON.stringify({C,D,site:site.site,sourceDigest:site.sourceDigest,meshHash:site.meshHash,lockSha256:sha(lock),nativeMeshes:native.length,padENH:pad.enh,padFacilityOffsetM,groundENH:groundHit.enh,maxGroundErrorM:Math.abs(groundHit.enh[2]-ground[2]),routeKinds:[...kinds],segmentCount:count,segmentSamples:n,maxStepM:maxStep,maxSlopeDegrees:maxSlope,revision:active.revision,rollbackRevision:rollback.revision,staleAndUnreadyDenied:true,oldSiteFallbackDenied:true,terrainOnly:true,hostLeaseFixture:true,candidateOnly:true,mountAllowed:false}));
 }finally{provider?.dispose();local?.dispose();comp?.dispose();api.dispose();}
});
