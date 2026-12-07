import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Worker} from 'node:worker_threads';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {createTerrainLab} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/candidate.ts';
import {digest,digestAsync,concatBytes} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/byte-hash.ts';
import {createSiteComposition} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/site-composition.ts';
import {createTerrainSelection,type NativeResource,type SiteResource} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/terrain-selection.ts';
import {createTerrainProvider} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/terrain-provider.ts';
import {direction} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/cosmos-core.ts';
import {bindSelectedSiteSurface,RING_LOCK_SHA256} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/selected-site-surface.ts';
import {sharedNativeEdge} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/native-lod-seam.ts';
import {stitchEdges,hashPatch,type Patch} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
import type {Region} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/cosmos-core.ts';
const P='tools/asset-pipeline/import-source/space-terrain-lab/',B='assets-source/world-v4/',D='262cf899895266e726eea5d9a34136a9751b0cae';
const sha=(b:Buffer|Uint8Array)=>createHash('sha256').update(b).digest('hex'),git=(p:string)=>execFileSync('git',['show',D+':'+p],{maxBuffer:32*1024*1024}),json=(b:Buffer)=>JSON.parse(b.toString('utf8'));
function blobs(paths:string[]){const raw=execFileSync('git',['cat-file','--batch'],{input:paths.map(p=>D+':'+p).join('\n')+'\n',maxBuffer:64*1024*1024});let at=0;return paths.map(p=>{const end=raw.indexOf(10,at),h=raw.toString('ascii',at,end).split(' ');assert.equal(h[1],'blob',p);const n=Number(h[2]),b=raw.subarray(end+1,end+1+n);at=end+2+n;return b;});}
function fixture(){const dir=B+'alien/x01-red-canyon-mining/',ib=git(dir+'index.json'),index=json(ib),row=json(git(B+'review-d6-pre/d18-authored-site-seams-receipt.json')).rows[0],grid=new Float32Array(257*257).fill(NaN),refs=[];
 const tiles=blobs(index.chunks.map((p:string)=>dir+p)).map(json).flatMap((m:any)=>m.instances.filter((i:any)=>i.instanceId.startsWith('terrain-')).map((i:any)=>({i,a:m.assets.find((a:any)=>a.assetId===i.assetId)})));
 assert.equal(tiles.length,64);const sides=blobs(tiles.map(t=>t.a.collision.uri));
 for(let k=0;k<64;k++){const {i,a}=tiles[k],s=json(sides[k]),[e,n]=i.transform.position;for(let x=0;x<33;x++)for(let y=0;y<33;y++){const q=(e/2+x)*257+n/2+y,z=s.heightsEN[x][y];if(Number.isFinite(grid[q]))assert.equal(grid[q],z);grid[q]=z;}refs.push({id:i.instanceId,visualSha256:s.nearSha256,supportSha256:sha(sides[k])});}
 assert(grid.every(Number.isFinite));return {id:row.candidate,planetId:'red-gravel',sourceRevision:D,sourceDigest:sha(Buffer.from(JSON.stringify([sha(ib),refs,row]))),lat:row.lat,lon:row.lon,anchor:row.rigidAnchor,east:row.basis.east,north:row.basis.north,up:row.basis.up,grid,size:257,spacing:2,tileRefs:refs};}
test('D six corridor lock matches exact source proofs and C frozen mesh identities',()=>{
 const bytes=fs.readFileSync(B+'research/space-terrain-lab/c17-ring-route-lock.json'),lock=json(bytes),d=lock.referenceD,read=(p:string)=>execFileSync('git',['show',d+':'+B+'review-d6-pre/'+p]),rb=read('d18-ring-route-receipt.json'),sb=read('d18-ring-scene-receipt.json'),routes=json(rb),scene=json(sb);
 assert.equal(sha(bytes),RING_LOCK_SHA256);assert.equal(sha(rb),lock.routeSha256);assert.equal(sha(sb),lock.sceneSha256);assert.equal(lock.referenceC,routes.C17);assert.equal(lock.rows.length,6);
 const c=new Map(fs.readFileSync(B+'research/space-terrain-lab/c17-site-composition-test-receipt.txt','utf8').split(/\r?\n/).filter(l=>l.startsWith('SEAMS ')).map(l=>{const m=l.match(/^SEAMS (\S+) (\{.*\})$/)!;return [m[1],JSON.parse(m[2])];}));
 for(const row of lock.rows){const original=routes.rows.find(x=>x.site===row.site),s=scene.rows.find(x=>x.site===row.site),fixed=c.get(row.site);assert.deepEqual(row.route,original.route);assert.equal(row.route.meshHash,fixed.meshHash);assert.equal(row.route.sourceDigest,fixed.sourceDigest);assert.equal(row.scene.meshHash,s.meshHash);assert.deepEqual(row.scene.conservativeBoxENH,s.conservativeBoxENH);assert.deepEqual(row.scene.nonTerrainTriangleOverlap,[]);const source=JSON.parse(execFileSync('git',['show',lock.sourceRevision+':'+B+'review-d6-pre/d18-authored-site-seams-receipt.json'],{encoding:'utf8'})).rows.find(r=>r.candidate===row.site);assert.deepEqual(row.chart.frame,{anchor:source.rigidAnchor,east:source.basis.east,north:source.basis.north,up:source.basis.up});assert(row.limitDegrees===30&&row.route.maxRingTriangleSlopeDegrees<10);}
});
test('portable content hash matches Node SHA256 and WebCrypto on boundaries',async()=>{for(const n of [0,1,55,56,63,64,65,1024,50954,167476]){const b=Uint8Array.from({length:n},(_,i)=>(i*17+i*i)%251);assert.equal(digest(b),sha(b));assert.equal(await digestAsync(b),sha(b));}});
test('browser bundle transfers actual fixed Cosmos mesh and atomic V/S owner switches',async()=>{
 const bundle=await build({entryPoints:[P+'browser-worker.ts'],bundle:true,write:false,platform:'browser',format:'iife',tsconfig:P+'tsconfig.json',metafile:true});assert.equal(bundle.outputFiles.length,1);assert(Object.values(bundle.metafile!.outputs).every(x=>x.imports.length===0));assert(!Object.keys(bundle.metafile!.inputs).some(x=>/legacy\.ts$|engines\.ts$|terrain\.ts$/.test(x)));
 // Actual browser-target bundle runs in a dedicated worker-thread adapter.
 // No Chromium or GPU assertion from this harness.
 const w=new Worker("const {parentPort}=require('node:worker_threads');globalThis.postMessage=(m,t)=>parentPort.postMessage(m,t);parentPort.on('message',data=>globalThis.onmessage({data}));\n"+bundle.outputFiles[0].text,{eval:true});
 const pending=new Map<string,(m:any)=>void>();w.on('message',m=>{pending.get(m.requestId)?.(m);pending.delete(m.requestId);});
 let seq=0;const request=(q:any)=>new Promise<any>((resolve,reject)=>{const requestId='q'+(++seq),timer=setTimeout(()=>{pending.delete(requestId);reject(Error('worker timeout'));},45000);pending.set(requestId,m=>{clearTimeout(timer);resolve(m);});w.postMessage({...q,requestId});});
 const base={domainId:'lab-new-browser-test',planetId:'red-gravel',stream:'patch',generation:1},wasm=Buffer.concat([0,1,2].map(i=>Buffer.from(fs.readFileSync(P+'vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64','utf8').trim(),'base64'))),api=await createTerrainLab(base.domainId,'red-gravel');
 try{
 assert.equal((await request({op:'init',wasm:new Uint8Array([0])})).ok,false);
 assert.equal((await request({op:'init',wasm:new Uint8Array(wasm)})).ok,true);
 const r={face:4,level:11,i:1023,j:1023},p=api.patch(r),x=await request({...base,op:'patch',region:r});assert(x.ok,x.error);assert.equal(x.meshHash,hashPatch(p));assert.deepEqual(x.patch.positions,p.positions);assert.deepEqual(x.patch.indices,p.indices);assert.deepEqual(x.patch.normals,p.normals);
 assert.equal((await request({...base,op:'patch',region:r})).cancelled,true);
 const warm=await request({...base,op:'patch',generation:2,region:r});assert(warm.ok);assert.equal(warm.meshHash,x.meshHash);assert.deepEqual(warm.patch.positions,x.patch.positions);
 assert.equal((await request({...base,domainId:'alien-red-landing',op:'patch',region:r})).ok,false);
 const input=fixture(),expected=JSON.parse(fs.readFileSync(B+'research/space-terrain-lab/c17-site-composition-test-receipt.txt','utf8').split(/\r?\n/).find(s=>s.startsWith('SEAMS candidate-x01 '))!.replace('SEAMS candidate-x01 ',''));
 assert.equal(input.sourceDigest,expected.sourceDigest);
 const s=await request({...base,op:'site',stream:'site',generation:3,input,expectedMeshHash:expected.meshHash,expectedSourceDigest:expected.sourceDigest});assert(s.ok,s.error);assert.equal(s.meshHash,expected.meshHash);assert.equal(sha(concatBytes([s.mesh.positions,s.mesh.indices,s.mesh.normals])),expected.meshHash);
 const readyState={selectionKey:s.selectionKey,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:s.coverage.borderRegions,generation:3,expectedGeneration:3};
 const sample=await request({...base,op:'sample-site',stream:'query',generation:1,siteId:s.site,selectionKey:s.selectionKey,direction:input.up,readyState});assert(sample.ok);assert.equal(sample.hit.kind,'chart');
 const stale=await request({...base,op:'sample-site',stream:'query',generation:2,siteId:s.site,selectionKey:s.selectionKey,direction:input.up,readyState:{...readyState,generation:2,expectedGeneration:2}});assert(stale.ok);assert.equal(stale.hit,null);
 const sel=createTerrainSelection(base.domainId,p.family),site:SiteResource={...s,generation:3};await sel.verifySite(site);
 const lock=fs.readFileSync(B+'research/space-terrain-lab/c17-ring-route-lock.json'),badGrid=input.grid.slice();badGrid[0]+=1;
 await assert.rejects(bindSelectedSiteSurface(sel,site,badGrid,lock),/grid\/frame/);
 await assert.rejects(bindSelectedSiteSurface(sel,{...site,tileRefs:site.tileRefs.map((t,i)=>i===0?{...t,supportSha256:'0'.repeat(64)}:t)},input.grid,lock),/grid\/frame/);
 await assert.rejects(bindSelectedSiteSurface(sel,site,input.grid,new Uint8Array([1])),/route lock/);
 const local=await bindSelectedSiteSurface(sel,site,input.grid,lock);const provider=createTerrainProvider(sel);await provider.bindSite(site,input.grid,lock);assert.equal(provider.query(input.up as any),undefined);assert.equal(local.sampleWalk(local.pointAt(.5)),undefined);
 await assert.rejects(sel.verifySite({...site,mesh:{...site.mesh,origin:new Float64Array(site.mesh.origin.map(v=>v+1))}}),/hash\/shape/);
 const k=(r:Region)=>[r.face,r.level,r.i,r.j].join('/'),parentOf=(r:Region)=>({face:r.face,level:r.level-1,i:r.i>>1,j:r.j>>1}),children=(r:Region)=>[0,1].flatMap(i=>[0,1].map(j=>({face:r.face,level:r.level+1,i:r.i*2+i,j:r.j*2+j}))),covered=new Set<string>(site.coverage.coveredRegions.map(k));
 const partial=site.coverage.coveredRegions.map(parentOf).find(r=>children(r).some(c=>!covered.has(k(c))))!;assert(partial);
 const split=children(partial),splitKeys=new Set(split.map(k)),records=new Map<string,NativeResource>();
 async function resource(region:Region,generation:number,support=true){const patch=api.patch(region),meshHash=await digestAsync(concatBytes([patch.heights,patch.positions,patch.indices,patch.normals])),identity={key:patch.key,meshHash,generation},n={patch,meshHash,generation,ready:{visual:identity,support:support?identity:null}};await sel.verifyNative(n);return n;}
 const parent=await resource(partial,1),initial=[parent],restitch:NativeResource[]=[];
 const required=new Map([...site.coverage.coveredRegions,...site.coverage.borderRegions].map(r=>[k(r),r]));
 for(const [id,region] of required){if(splitKeys.has(id))continue;const n=await resource(region,2),edge=sharedNativeEdge(n.patch,parent.patch);
  if(edge){const patch=stitchEdges(n.patch,[{edge:edge.edge,coarse:parent.patch,coarseEdge:edge.coarseEdge}]).patch,meshHash=await digestAsync(concatBytes([patch.heights,patch.positions,patch.indices,patch.normals])),identity={key:patch.key,meshHash,generation:2},s={patch,meshHash,generation:2,ready:{visual:identity,support:identity}};await sel.verifyStitchedNative(s,n,[{edge:edge.edge,coarse:parent,coarseEdge:edge.coarseEdge}]);initial.push(s);records.set(id,s);restitch.push(await resource(region,3));}
  else{records.set(id,n);initial.push(n);}
 }
 sel.installNativeBatch(initial);
 sel.stageSite(site,0);assert.equal(provider.query(input.up as any),undefined);assert.equal(sel.supportOwner(site.coverage.coveredRegions[0]),undefined);assert.equal(sel.siteQueryState(site.site),undefined);assert.equal(sel.sampleNative(site.coverage.coveredRegions[0],.5,.5),undefined);
 assert.equal(local.sampleWalk(local.pointAt(.5)),undefined);assert(sel.snapshot().native.some(n=>k(n.resource.patch.region)===k(partial)&&n.visual));assert(sel.snapshot().sites.every(s=>!s.visual&&!s.support));
 const childRes=[];for(const r of split){const n=await resource(r,2);records.set(k(r),n);childRes.push(n);}
 const before=sel.snapshot().revision;assert.throws(()=>sel.replaceParent(partial,childRes.slice(0,3)),/parent retained/);assert.equal(sel.snapshot().revision,before);
 const ident={key:site.selectionKey,meshHash:site.meshHash,generation:3},makeEvidence=()=>({transition:{visual:ident,support:ident},chart:site.tileRefs.map(t=>({...t,generation:3})),border:site.coverage.borderRegions.map(region=>({region,identity:records.get(k(region))!.ready.visual}))});
 assert.throws(()=>sel.activateSite(site.site,3,makeEvidence()));assert.equal(sel.snapshot().revision,before);
 if(restitch.length){assert.throws(()=>sel.replaceParent(partial,childRes),/stale coarse dependency/);assert.equal(sel.currentRevision(),before);}
 sel.replaceParent(partial,childRes,restitch);for(const n of restitch)records.set(k(n.patch.region),n);const evidence=makeEvidence();
 const pendingRevision=sel.snapshot().revision;assert.throws(()=>sel.activateSite(site.site,3,{...evidence,transition:{...evidence.transition,support:null}}),/V\/S/);assert.throws(()=>sel.activateSite(site.site,3,{...evidence,border:evidence.border.slice(1)}),/border/);assert.equal(sel.snapshot().revision,pendingRevision);
 const active=sel.activateSite(site.site,3,evidence);assert.equal(active.revision,pendingRevision+1);assert(active.sites[0].visual&&active.sites[0].support);assert(active.native.every(n=>!covered.has(k(n.resource.patch.region))));assert(site.coverage.coveredRegions.every(r=>sel.supportOwner(r)?.kind==='site'));assert(site.coverage.borderRegions.every(r=>sel.supportOwner(r)?.kind==='native'));
 const committedState=sel.siteQueryState(site.site);assert(committedState);const chart=provider.query(input.up as any);assert(chart&&chart.kind==='chart'&&chart.identity.meshHash===site.meshHash&&chart.selectionRevision===active.revision);assert(provider.sampleWalk(site,local.pointAt(.5)));assert.equal(provider.query([NaN,0,0]),undefined);assert.equal(provider.query([0,0,0]),undefined);
 const mesh=site.mesh,ids=Array.from(mesh.indices.slice(0,3)),centroid=[0,1,2].map(i=>mesh.origin[i]+ids.reduce((v,k)=>v+mesh.positions[k*3+i]/3,0)),d=centroid.map(v=>v/Math.hypot(...centroid));
 const hit=await request({...base,op:'sample-site',stream:'query',generation:3,siteId:site.site,selectionKey:site.selectionKey,direction:d,readyState:committedState});assert(hit.ok&&hit.hit);assert.equal(hit.hit.kind,'transition');assert(Math.hypot(...hit.hit.bodyFixed.map((v:number,i:number)=>v-centroid[i]))<.002);
 const localHit=local.sampleTerrain(d as any);assert(localHit);const unified=provider.query(d as any);assert(unified&&unified.kind==='transition');assert.deepEqual(unified.bodyFixed,localHit.bodyFixed);assert.equal(unified.identity.meshHash,site.meshHash);assert.equal(localHit.triangle,hit.hit.triangle);assert.deepEqual(localHit.bodyFixed,hit.hit.bodyFixed);
 const kinds=new Set<string>();let maxSlope=0,maxStep=0,queries=0;const start=performance.now();
 // New selected-provider crossing: use actual selected native borders and frozen
 // ring triangles, not the old D generator-backed survey. 2m bounded segments.
 for(let i=0,n=Math.ceil(local.lengthProjectedM/1.5);i<=n;i++){const t=i/n,r=local.sampleWalk(local.pointAt(t));assert(r,'local corridor '+t);kinds.add(r.hit.kind);maxSlope=Math.max(maxSlope,r.maxSlopeDegrees);queries++;if(i){const q=local.probeSegment(local.pointAt((i-1)/n),local.pointAt(t));assert(q,'segment '+i);maxStep=Math.max(maxStep,q.maxStepM);maxSlope=Math.max(maxSlope,q.maxSlopeDegrees);queries+=q.samples;}}
 const localMs=performance.now()-start;assert.deepEqual([...kinds].sort(),['chart','native','transition']);assert(maxSlope<=30&&maxStep<=.18);assert.equal(local.sampleWalk(local.pointAt(.5,.2)),undefined);assert.equal(local.probeSegment(local.pointAt(0),local.pointAt(1)),undefined);
 console.log('C17_SELECTED_ROUTE '+JSON.stringify({site:local.site,lengthProjectedM:local.lengthProjectedM,queries,maxSlopeDegrees:maxSlope,maxStepM:maxStep,localMs,meanCallMs:localMs/queries,actualSelectedNative:true,workerRPC:false,mountAllowed:false}));
 const border=site.coverage.borderRegions[0],nativeHit=sel.sampleNative(border,.5,.5);assert(nativeHit&&nativeHit.key===records.get(k(border))!.patch.key);
 assert.throws(()=>sel.deactivateSite(site.site,3,1),/occupied/);const rollback=sel.deactivateSite(site.site,3,0);assert.equal(rollback.sites.length,0);assert.equal(sel.siteQueryState(site.site),undefined);assert.equal(local.sampleWalk(local.pointAt(.5)),undefined);local.dispose();assert(site.coverage.coveredRegions.every(r=>sel.supportOwner(r)?.kind==='native'));
 assert.equal(provider.sampleWalk(site,local.pointAt(.5)),undefined);const back=provider.query(input.up as any);assert(back&&back.kind==='native'&&back.selectionRevision===rollback.revision&&back.identity.meshHash!==site.meshHash);provider.dispose();assert.equal(provider.query(input.up as any),undefined);
 const fine=await resource({face:0,level:13,i:4000,j:4000},4),fineSelection=createTerrainSelection(base.domainId,fine.patch.family);await fineSelection.verifyNative(fine);fineSelection.installNative(fine);const fineProvider=createTerrainProvider(fineSelection),fd=direction(fine.patch.region,.31,.62),fh=fineProvider.query([fd.x,fd.y,fd.z]);assert(fh&&fh.identity.key===fine.patch.key&&fh.kind==='native');const far=direction({face:1,level:13,i:4000,j:4000},.5,.5);assert.equal(fineProvider.query([far.x,far.y,far.z]),undefined);fineProvider.dispose();assert.throws(()=>createTerrainSelection('alien-red-landing',fine.patch.family));console.log('C17_PROVIDER_V1 '+JSON.stringify({chart:chart.kind,transition:unified.kind,rollback:back.kind,fineLevel:13,revision:active.revision,rollbackRevision:rollback.revision,oldScopeDenied:true,mountAllowed:false}));
 const release=await request({...base,op:'release',stream:'lifecycle',generation:4});assert(release.ok&&release.released);assert.equal((await request({...base,op:'patch',generation:5,region:r})).ok,false);
 console.log('C17_BROWSER_BUNDLE '+JSON.stringify({bundleBytes:bundle.outputFiles[0].contents.length,actualPatchHash:x.meshHash,siteMeshHash:s.meshHash,sourceDigest:s.sourceDigest,coveredCells:site.coverage.coveredRegions.length,borderCells:site.coverage.borderRegions.length,parentSplit:split.length,restitchNeighbors:restitch.length,atomicCommitRevision:active.revision,rollbackRevision:rollback.revision,oldScopeRejected:true,workerThreadAdapter:true,mountAllowed:false}));
 }finally{api.dispose();await w.terminate();}
});
// Explicit isolated CPU-only browser check. No game scene, GPU, user profile,
// persistent server, or pointer lock. Use only in the serialized browser slot.
test('real Chromium Web Worker consumes canonical patch and one authored site',{skip:process.env.UW_C17_CHROME!=='1'},async()=>{
 const exe=process.env.UW_C17_CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe';assert(fs.existsSync(exe),'Chrome executable unavailable');
 const bundle=await build({entryPoints:[P+'browser-worker.ts'],bundle:true,write:false,platform:'browser',format:'iife',tsconfig:P+'tsconfig.json'});
 const server=createServer((q,res)=>{if(q.url==='/worker.js'){res.setHeader('content-type','text/javascript');res.end(bundle.outputFiles[0].text);}else if(q.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><title>isolated C17 CPU worker</title>');}else{res.statusCode=404;res.end();}});
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});let browser;
 try{
  browser=await chromium.launch({executablePath:exe,headless:true,args:['--disable-gpu','--no-first-run','--disable-background-networking']});
  const page=await browser.newPage();await page.addInitScript('globalThis.__name=(target)=>target;');await page.goto('http://127.0.0.1:'+((server.address() as any).port));
  const input=fixture(),grid=Buffer.from(input.grid.buffer).toString('base64'),meta={...input,grid:undefined},wasm=Buffer.concat([0,1,2].map(i=>Buffer.from(fs.readFileSync(P+'vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64','utf8').trim(),'base64'))).toString('base64');
  const expected=JSON.parse(fs.readFileSync(B+'research/space-terrain-lab/c17-site-composition-test-receipt.txt','utf8').split(/\r?\n/).find(s=>s.startsWith('SEAMS candidate-x01 '))!.replace('SEAMS candidate-x01 ',''));
  const canonicalApi=await createTerrainLab('lab-new-canonical-packet','red-gravel');let canonical:any;
  try{const c=await createSiteComposition(canonicalApi,input as any);assert.equal(c.meshHash,expected.meshHash);canonical={key:c.key,meshHash:c.meshHash,...Object.fromEntries(['origin','positions','indices','normals'].map(k=>[k,Buffer.from(c.mesh[k].buffer,c.mesh[k].byteOffset,c.mesh[k].byteLength).toString('base64')]))};c.dispose();}finally{canonicalApi.dispose();}
  const out=await page.evaluate(async({meta,grid,wasm,expected,canonical})=>{
   const worker=new Worker('/worker.js'),pending=new Map<string,(x:any)=>void>();worker.onmessage=e=>{pending.get(e.data.requestId)?.(e.data);pending.delete(e.data.requestId);};let n=0;
   const send=(q:any,transfer:Transferable[]=[])=>new Promise<any>((resolve,reject)=>{const requestId='r'+(++n),timer=setTimeout(()=>reject(Error('browser worker timeout')),45000);pending.set(requestId,m=>{clearTimeout(timer);resolve(m);});worker.postMessage({...q,requestId},transfer);});
   const decode=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),b=decode(wasm),g=decode(grid),base={domainId:'lab-new-real-browser-c17',planetId:'red-gravel',generation:1,stream:'patch'};
   async function hash(parts:ArrayBufferView[]){const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.byteLength,0));let off=0;for(const p of parts){bytes.set(new Uint8Array(p.buffer,p.byteOffset,p.byteLength),off);off+=p.byteLength;}return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
   try{
    const init=await send({op:'init',wasm:b},[b.buffer]);if(!init.ok)throw Error(init.error);
    const patch=await send({...base,op:'patch',region:{face:4,level:11,i:1023,j:1023}});if(!patch.ok)throw Error(patch.error);
    const patchHash=await hash([patch.patch.heights,patch.patch.positions,patch.patch.indices,patch.patch.normals]);
    const origin=new Float64Array(decode(canonical.origin).buffer),positions=new Float32Array(decode(canonical.positions).buffer),indices=new Uint16Array(decode(canonical.indices).buffer),normals=new Float32Array(decode(canonical.normals).buffer);
    const site=await send({...base,op:'site',stream:'site',generation:3,input:{...meta,grid:new Float32Array(g.buffer)},expectedMeshHash:expected.meshHash,expectedSourceDigest:expected.sourceDigest,canonicalMesh:{key:canonical.key,meshHash:canonical.meshHash,origin,positions,indices,normals}},[g.buffer,origin.buffer,positions.buffer,indices.buffer,normals.buffer]);if(!site.ok)throw Error(JSON.stringify({patchHash,patchReturnedHash:patch.meshHash,siteError:site.error}));
    const siteHash=await hash([site.mesh.positions,site.mesh.indices,site.mesh.normals]);
    const state={selectionKey:site.selectionKey,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:site.coverage.borderRegions,generation:3,expectedGeneration:3};
    const hit=await send({...base,op:'sample-site',stream:'query',siteId:site.site,selectionKey:site.selectionKey,direction:meta.up,readyState:state});
    const bad=await send({...base,op:'sample-site',stream:'query',generation:2,siteId:site.site,selectionKey:site.selectionKey,direction:meta.up,readyState:{...state,generation:99,expectedGeneration:99}});
    const release=await send({...base,op:'release',stream:'lifecycle',generation:4});const late=await send({...base,op:'patch',generation:9,region:{face:4,level:11,i:1023,j:1023}});
    return {secureContext:isSecureContext,wasmDetached:b.byteLength===0,gridDetached:g.byteLength===0,patchHash,patchReturnedHash:patch.meshHash,siteHash,siteReturnedHash:site.meshHash,canonicalMetrics:site.metrics,canonicalDetached:positions.byteLength===0&&indices.byteLength===0,hitKind:hit.hit?.kind,staleDenied:bad.ok&&bad.hit===null,released:release.ok&&release.released,lateDenied:!late.ok,browser:navigator.userAgent};
   }finally{worker.terminate();}
  },{meta,grid,wasm,expected,canonical});
  assert(out.secureContext&&out.wasmDetached&&out.gridDetached&&out.canonicalDetached&&out.canonicalMetrics.canonicalPacketConsumed&&out.staleDenied&&out.released&&out.lateDenied);assert.equal(out.patchHash,out.patchReturnedHash);assert.equal(out.patchHash,'83454ee59153ab14c5afa7eee2d9bd08a4005db4e613ac4fd0d18112e423c978');assert.equal(out.siteHash,expected.meshHash);assert.equal(out.siteHash,out.siteReturnedHash);assert.equal(out.hitKind,'chart');console.log('C17_REAL_BROWSER '+JSON.stringify(out));
 }finally{await browser?.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
