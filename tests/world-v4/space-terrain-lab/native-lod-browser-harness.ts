/** Browser-side R6 proof. Every native mesh comes from the real Web Worker. */
import {createTerrainSelection,type NativeResource} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/terrain-selection.ts';
import {nativeSeamProof,sharedNativeEdge} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/native-lod-seam.ts';
import {stitchEdges,type Patch} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
import {digestAsync,concatBytes} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/byte-hash.ts';
import type {Region} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/cosmos-core.ts';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const denied=(fn:()=>unknown,re:RegExp)=>{try{fn();}catch(e){check(re.test(String(e)),String(e));return;}throw Error('expected rejection '+re);};
const children=(r:Region)=>[0,1].flatMap(i=>[0,1].map(j=>({face:r.face,level:r.level+1,i:r.i*2+i,j:r.j*2+j})));
const hash=(p:Patch)=>digestAsync(concatBytes([p.heights,p.positions,p.indices,p.normals]));
async function run(wasmB64:string){
 const w=new Worker('/worker.js'),pending=new Map<string,(x:any)=>void>();let seq=0;
 w.onmessage=e=>{pending.get(e.data.requestId)?.(e.data);pending.delete(e.data.requestId);};
 const send=(q:any,t:Transferable[]=[])=>new Promise<any>((resolve,reject)=>{const requestId='r'+(++seq),timer=setTimeout(()=>reject(Error('worker timeout')),30000);pending.set(requestId,x=>{clearTimeout(timer);resolve(x);});w.postMessage({...q,requestId},t);});
 const scope='lab-new-chrome-lod',base={domainId:scope,planetId:'red-gravel',stream:'lod'},wasm=Uint8Array.from(atob(wasmB64),x=>x.charCodeAt(0));
 const initStart=performance.now();
 try{
 const init=await send({op:'init',wasm},[wasm.buffer]),initMs=performance.now()-initStart;check(init.ok&&wasm.byteLength===0,'wasm initialization');
 let gen=0;const measurements:any[]=[];
 async function get(r:Region,generation:number,stream='lod',record=false){
  const t=performance.now(),x=await send({...base,stream,op:'patch',region:r,generation:++gen}),roundTripMs=performance.now()-t;
  check(x.ok,String(x.error));check(await hash(x.patch)===x.meshHash,'worker content hash');check(x.metrics.transferBytes===x.patch.bytes,'transfer length');
  if(record)measurements.push({...x.metrics,roundTripMs,region:r});
  const id={key:x.patch.key,meshHash:x.meshHash,generation};return {patch:x.patch,meshHash:x.meshHash,generation,ready:{visual:id,support:id}} as NativeResource;
 }
 const parentRegion={face:4,level:11,i:2047,j:1023},eastRegion={face:0,level:11,i:0,j:1023},northRegion={face:4,level:11,i:2047,j:1024};
 const p=await get(parentRegion,1),e=await get(eastRegion,1),n=await get(northRegion,1),sel=createTerrainSelection(scope,p.patch.family);
 for(const a of [p,e,n])await sel.verifyNative(a);
 sel.installNativeBatch([p,e,n]);const rev=sel.currentRevision(),raw:NativeResource[]=[];
 for(const r of children(parentRegion)){const a=await get(r,2);await sel.verifyNative(a);raw.push(a);}
 const seams=raw.flatMap(a=>[e,n].map(b=>nativeSeamProof(a.patch,b.patch)).filter(Boolean));check(seams.length===4&&seams.some(x=>x!.maxGapM>.002),'raw seam negative');
 denied(()=>sel.replaceParent(parentRegion,raw),/native LOD seam/);check(sel.currentRevision()===rev,'parent retained');
 async function stitch(b:NativeResource,coarse:NativeResource[],generation:number){const neighbors=coarse.flatMap(c=>{const x=sharedNativeEdge(b.patch,c.patch);return x?[{edge:x.edge,coarse:c,coarseEdge:x.coarseEdge}]:[];});if(!neighbors.length){const id={key:b.patch.key,meshHash:b.meshHash,generation},q={...b,generation,ready:{visual:id,support:id}};await sel.verifyNative(q);return q;}
 const patch=stitchEdges(b.patch,neighbors.map(x=>({...x,coarse:x.coarse.patch}))).patch,meshHash=await hash(patch),id={key:patch.key,meshHash,generation},q={patch,meshHash,generation,ready:{visual:id,support:id}};await sel.verifyStitchedNative(q,b,neighbors);return q;}
 const chosen=[];for(const b of raw)chosen.push(await stitch(b,[e,n],2));
 const split=sel.replaceParent(parentRegion,chosen),post=chosen.flatMap(a=>[e,n].map(b=>nativeSeamProof(a.patch,b.patch)).filter(Boolean));check(post.every(x=>x!.maxGapM<=.002),'actual edge proof');
 const eastChildren=[];for(const r of children(eastRegion)){const a=await get(r,3);await sel.verifyNative(a);eastChildren.push(a);}
 denied(()=>sel.replaceParent(eastRegion,eastChildren),/stale coarse dependency/);check(sel.currentRevision()===split.revision,'stale dependency retained');
 const restitch=[];for(const b of raw)if(sharedNativeEdge(b.patch,e.patch))restitch.push(await stitch(b,[n],3));
 const eastSplit=sel.replaceParent(eastRegion,eastChildren,restitch);
 // Restore coarse east only with exact re-stitch of fine neighbors, now bound
 // to the new coarse resource generation, not the retired owner identity.
 const newEast=await get(eastRegion,4);await sel.verifyNative(newEast);
 denied(()=>sel.restoreParent(newEast,[],1),/occupied/);denied(()=>sel.restoreParent(newEast,[],0),/seam/);
 const restore=[];for(const b of raw)if(sharedNativeEdge(b.patch,e.patch))restore.push(await stitch(b,[newEast,n],4));
 const eastRestore=sel.restoreParent(newEast,restore,0);check(eastRestore.revision===eastSplit.revision+1,'rollback');
 const held=restore[0],heldHash=await hash(held.patch),heap=()=>{const m=(performance as any).memory;return m?{usedJSHeapSize:m.usedJSHeapSize,totalJSHeapSize:m.totalJSHeapSize}:null;},heapBefore=heap();
 // Sixty unique 65² patches exceed the worker's 8MiB cache. Then repeat
 // the last eight (warm) and request first patch again (evicted/cold).
 for(let i=0;i<60;i++)await get({face:2,level:11,i:500+i,j:700},1,'bench',true);
 for(let i=52;i<60;i++)await get({face:2,level:11,i:500+i,j:700},1,'bench',true);
 const evicted=await get({face:2,level:11,i:500,j:700},1,'bench',true);
 check(measurements.slice(0,60).every(m=>!m.cacheHit)&&measurements.slice(60,68).every(m=>m.cacheHit)&&!measurements[68].cacheHit,'cold/warm/evicted classification');
 check(measurements.every(m=>m.cache.bytes<=m.cache.limit)&&measurements[68].cache.evictions>0,'cache bound');check(await hash(held.patch)===heldHash&&sel.supportOwner(held.patch.region)?.resource===held,'eviction cannot detach selected arrays');
 // Cancellation is a distinct newer generation and retires a pending request.
 const request=send({...base,stream:'cancel-test',op:'patch',generation:100,region:{face:5,level:11,i:123,j:456}});const cancel=send({...base,stream:'cancel-test',op:'cancel',generation:101});const cancelled=await cancel,old=await request;
 check(cancelled.cancelled,'cancel acknowledged');const stale=await send({...base,stream:'cancel-test',op:'patch',generation:100,region:parentRegion});check(stale.cancelled,'stale refused');
 const release=await send({...base,stream:'lifecycle',op:'release',generation:++gen}),late=await send({...base,op:'patch',generation:++gen,region:parentRegion});
 check(release.released&&release.ownedCacheBytes===0&&release.contexts===0&&!late.ok,'release/retire');
 const stat=(rows:any[],field:string)=>{const x=rows.map(r=>r[field]).sort((a,b)=>a-b);return {p50:x[Math.ceil(.5*x.length)-1],p95:x[Math.ceil(.95*x.length)-1],max:x.at(-1)};},summary=(r:any[])=>Object.fromEntries(['generationMs','hashMs','copyMs','roundTripMs'].map(k=>[k,stat(r,k)]));
 return {browser:navigator.userAgent,secureContext:isSecureContext,initMs,rawGapM:Math.max(...seams.map(x=>x!.maxGapM)),stitchedGapM:Math.max(...post.map(x=>x!.maxGapM)),edgeSamples:post.reduce((z,x)=>z+x!.samples,0),splitRevision:split.revision,eastSplitRevision:eastSplit.revision,rollbackRevision:eastRestore.revision,retainedMeshHash:heldHash,cache:measurements[68].cache,transferBytesPerPatch:measurements[0].transferBytes,cold:summary(measurements.slice(0,60)),warm:summary(measurements.slice(60,68)),evicted:measurements[68],heapBefore,heapAfter:heap(),release,previousRequestCancelled:!!old.cancelled,staleDenied:true,gpu:false,mountAllowed:false,measurements};
 }finally{w.terminate();}
}
(globalThis as any).runC17NativeLOD=run;
