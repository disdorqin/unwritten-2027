import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {createTerrainLab} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/candidate.ts';
import {createTerrainSelection,type NativeResource} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/terrain-selection.ts';
import {nativeSeamProof,sharedNativeEdge} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/native-lod-seam.ts';
import {stitchEdges,hashPatch,meshEdgeSurfaceAt,edgeIndex,type Patch} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
import type {Region} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/cosmos-core.ts';
const children=(r:Region)=>[0,1].flatMap(i=>[0,1].map(j=>({face:r.face,level:r.level+1,i:r.i*2+i,j:r.j*2+j})));
const resource=(patch:Patch,generation:number):NativeResource=>{const meshHash=hashPatch(patch),id={key:patch.key,meshHash,generation};return {patch,meshHash,generation,ready:{visual:id,support:id}};};
test('actual mixed LOD native V/S transaction rejects raw seams and stale coarse dependencies',async()=>{
 const api=await createTerrainLab('lab-new-native-lod-selection','red-gravel');
 try{
 // Real cube-face boundary plus same-face north neighbor.
 const r={face:4,level:11,i:2047,j:1023},east={face:0,level:11,i:0,j:1023},north={face:4,level:11,i:2047,j:1024};
 const p=resource(api.patch(r),1),e=resource(api.patch(east),1),n=resource(api.patch(north),1),sel=createTerrainSelection(api.domainId,p.patch.family);
 for(const a of [p,e,n])await sel.verifyNative(a);
 sel.installNativeBatch([p,e,n]);const baseRevision=sel.currentRevision(),raw=children(r).map(r=>resource(api.patch(r),2));
 for(const a of raw)await sel.verifyNative(a);
 const mixed=raw.flatMap(x=>[e,n].map(c=>nativeSeamProof(x.patch,c.patch)).filter(Boolean));
 assert(mixed.length===4);assert(mixed.some(q=>q!.maxGapM>.002),JSON.stringify(mixed));
 assert.throws(()=>sel.replaceParent(r,raw),/native LOD seam/);assert.equal(sel.currentRevision(),baseRevision);assert(sel.snapshot().native.some(x=>x.resource===p&&x.visual&&x.support));
 const chosen:NativeResource[]=[];
 for(const base of raw){const neighbors=[e,n].flatMap(coarse=>{const s=sharedNativeEdge(base.patch,coarse.patch);return s?[{edge:s.edge,coarse,coarseEdge:s.coarseEdge}]:[];});
 if(!neighbors.length){chosen.push(base);continue;}
 const q=stitchEdges(base.patch,neighbors.map(x=>({...x,coarse:x.coarse.patch}))).patch,c=resource(q,2);
 await sel.verifyStitchedNative(c,base,neighbors);
 // Raw hash/ready receipts must not certify a stitched variant.
 await assert.rejects(sel.verifyStitchedNative({...c,meshHash:base.meshHash},base,neighbors),/invalid stitched|identity mismatch/);
 chosen.push(c);}
 const committed=sel.replaceParent(r,chosen);assert.equal(committed.revision,baseRevision+1);assert(!committed.native.some(x=>x.resource===p));assert(chosen.every(c=>committed.native.some(x=>x.resource===c&&x.visual&&x.support)));
 const after=chosen.flatMap(x=>[e,n].map(c=>nativeSeamProof(x.patch,c.patch)).filter(Boolean));assert(after.length===4&&after.every(x=>x!.maxGapM<=.002));
 const cross=chosen.find(c=>sharedNativeEdge(c.patch,e.patch))!,seam=sharedNativeEdge(cross.patch,e.patch)!;assert(meshEdgeSurfaceAt(cross.patch,seam.edge,.5));
 // Explicit real-edge gap negative: displace the entire copied edge 1m
 // tangent to the body, never allow the 2mm fallback to invent a bridge.
 const damaged={...cross.patch,positions:cross.patch.positions.slice()};for(let k=0;k<damaged.res;k++){const i=edgeIndex(damaged.res,seam.edge,k);damaged.positions[i*3]+=1;damaged.positions[i*3+2]-=1;}
 assert.equal(meshEdgeSurfaceAt(damaged,seam.edge,.5),undefined);
 // No new parent can replace a dependency while the fine mesh still refers
 // to the previous selected coarse resource. Supply exact restitch together.
 const eastChildren=children(east).map(r=>resource(api.patch(r),3));for(const x of eastChildren)await sel.verifyNative(x);
 const rev=sel.currentRevision();assert.throws(()=>sel.replaceParent(east,eastChildren),/stale coarse dependency/);assert.equal(sel.currentRevision(),rev);
 const restitch:NativeResource[]=[];for(const b of raw){const s=sharedNativeEdge(b.patch,e.patch);if(!s)continue;const other=sharedNativeEdge(b.patch,n.patch);if(other){const q=resource(stitchEdges(b.patch,[{edge:other.edge,coarse:n.patch,coarseEdge:other.coarseEdge}]).patch,3);await sel.verifyStitchedNative(q,b,[{edge:other.edge,coarse:n,coarseEdge:other.coarseEdge}]);restitch.push(q);}else{const q=resource(b.patch,3);await sel.verifyNative(q);restitch.push(q);}}
 const next=sel.replaceParent(east,eastChildren,restitch);assert.equal(next.revision,rev+1);assert(!next.native.some(x=>x.resource===e));assert(restitch.every(x=>next.native.some(y=>y.resource===x&&y.support)));
 console.log('C17_LOD_TRANSACTION '+JSON.stringify({rawGapM:Math.max(...mixed.map(x=>x!.maxGapM)),stitchedGapM:Math.max(...after.map(x=>x!.maxGapM)),edges:after.length,samples:after.reduce((s,x)=>s+x!.samples,0),crossFace:true,mixedSameFace:true,firstCommitRevision:committed.revision,restitchCommitRevision:next.revision,restitchNeighbors:restitch.length,mountAllowed:false}));
 }finally{api.dispose();}
});
test('R6 actual Chrome Web Worker mixed LOD, rollback and cache benchmark',{skip:process.env.UW_C17_CHROME!=='1'},async()=>{
 const p='tools/asset-pipeline/import-source/space-terrain-lab/',exe=process.env.UW_C17_CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe';assert(fs.existsSync(exe));
 const opts={bundle:true,write:false,platform:'browser' as const,format:'iife' as const,tsconfig:p+'tsconfig.json',metafile:true};
 const [worker,harness]=await Promise.all([build({...opts,entryPoints:[p+'browser-worker.ts']}),build({...opts,entryPoints:['tests/world-v4/space-terrain-lab/native-lod-browser-harness.ts']})]);
 assert(Object.values(worker.metafile!.outputs).every(x=>x.imports.length===0));assert(Object.values(harness.metafile!.outputs).every(x=>x.imports.length===0));
 const server=createServer((req,res)=>{if(req.url==='/worker.js'||req.url==='/harness.js'){res.setHeader('Content-Type','application/javascript');res.end((req.url==='/worker.js'?worker:harness).outputFiles[0].text);}else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>isolated C17 R6 CPU Worker</title><script src="/harness.js"></script>');}else{res.statusCode=404;res.end();}});
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});let browser;
 try{
 browser=await chromium.launch({executablePath:exe,headless:true,args:['--disable-gpu','--no-first-run','--disable-background-networking']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+((server.address() as any).port));
 const wasm=Buffer.concat([0,1,2].map(i=>Buffer.from(fs.readFileSync(p+'vendor/cosmos-terrain/pkg/wasm-part-'+i+'.b64','utf8').trim(),'base64'))).toString('base64');
 const out=await page.evaluate(wasm=>(globalThis as any).runC17NativeLOD(wasm),wasm);
 assert(out.secureContext&&out.stitchedGapM<=.002&&out.rawGapM>.002&&out.edgeSamples===516&&out.rollbackRevision>out.eastSplitRevision&&out.release.ownedCacheBytes===0&&out.staleDenied);
 console.log('C17_R6_CHROME '+JSON.stringify({...out,measurements:undefined,workerBundleBytes:worker.outputFiles[0].contents.length,hostBundleBytes:harness.outputFiles[0].contents.length}));
 if(process.env.UW_C17_RAW_BENCH==='1')console.log('C17_R6_RAW '+JSON.stringify(out.measurements));
 }finally{await browser?.close();await new Promise<void>(r=>server.close(()=>r()));}
});
