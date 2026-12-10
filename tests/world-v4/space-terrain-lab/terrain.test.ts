import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {initCosmos,makeCJ,makeIR,planets,direction} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/engines.ts';
import {build,PatchCache,meshHeightAt,hashPatch,stitchEdge,edgeIndex,vertex,canReplaceParent,RES} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
import {createTerrainLab,protectedLegacyHeight} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/candidate.ts';
import {LEGACY_IDS} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/legacy.ts';
import {composeLandforms,localLandform} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/landforms.ts';
import {GenerationGate} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/generation-gate.ts';
const r={face:4,level:11,i:1023,j:1023},coarse={face:4,level:10,i:512,j:511};
test('fixed real WASM and TS produce finite deterministic tiles for three matched profiles',async()=>{
 await initCosmos();for(const p of planets)for(const e of [makeCJ(p),makeIR(p)]){const a=build(e,r,17),b=build(e,r,17);assert.equal(hashPatch(a),hashPatch(b));assert(a.heights.every(Number.isFinite));assert(Math.max(...a.heights)>Math.min(...a.heights));if('dispose'in e)e.dispose();}
});
test('actual mixed-LOD edge converges to emitted coarse segment and maintains support',async()=>{
 await initCosmos();for(const p of planets){const e=composeLandforms(makeCJ(p));const a=build(e,r),b=build(e,coarse);const {patch,maxGap}=stitchEdge(a,b,'east','west');assert(maxGap<.001);assert.notEqual(hashPatch(a),hashPatch(patch));
 for(let k=1;k<RES-1;k++){const t=k/(RES-1);assert(Math.abs(meshHeightAt(patch,1,t)-meshHeightAt(b,0,.5+t/2))<.002);}
 const fa=build(e,{face:4,level:11,i:2047,j:1023}),fb=build(e,{face:0,level:10,i:0,j:511});
 const cross=stitchEdge(fa,fb,'east','west');assert(cross.maxGap<.001);for(let k=1;k<RES-1;k++){const t=k/(RES-1);assert(Math.abs(meshHeightAt(cross.patch,1,t)-meshHeightAt(fb,0,.5+t/2))<.002);}console.log('stitched edge max M',p.id,maxGap,cross.maxGap);e.dispose();}
});
test('cache eviction, parent retention and no far/unready support',async()=>{
 await initCosmos();const e=makeCJ(planets[0]);const c=new PatchCache(180000);c.get(e,r);c.get(e,r);assert.equal(c.hits,1);c.get(e,{...r,i:r.i+1});assert.equal(c.map.size,1);assert(c.bytes<=c.limit);e.dispose();
 const p={face:4,level:10,i:511,j:511};const children=[0,1].flatMap(i=>[0,1].map(j=>({region:{face:4,level:11,i:p.i*2+i,j:p.j*2+j},ready:true,supportReady:true})));assert(canReplaceParent(p,children));assert(!canReplaceParent(p,children.slice(1)));assert(!canReplaceParent(p,children.map((x,i)=>({...x,supportReady:i!==0}))));assert(!canReplaceParent(p,[children[0],children[0],children[2],children[3]]));
 const lab=await createTerrainLab('lab-new-red','red-gravel');assert.equal(lab.heightAt(lab.patch(p),.5,.5,true),undefined);assert.equal(lab.heightAt(lab.patch(r),.5,.5,false),undefined);assert(Number.isFinite(lab.heightAt(lab.patch(r),.5,.5,true)));lab.dispose();
});
test('six old domains remain in exact original local triangle provider; new sphere is denied',async()=>{
 const expected=[[88.24602508544922,88.24602508544922],[75.8570556640625,72.24725341796875],[42.52898406982422,42.352787017822266],[57.8808708190918,57.13731384277344],[42.08064651489258,41.425689697265625],[52.33842468261719,52.13751220703125]];
 for(const [i,id] of LEGACY_IDS.entries()){await assert.rejects(createTerrainLab(id,'red-gravel'));const g=protectedLegacyHeight(id);const entry=g.heightAt(64,64),ret=g.heightAt(80,64);assert.deepEqual([entry,ret],expected[i]);for(const raw of g.pois){const p='anchor'in raw?raw.anchor:raw;assert(Number.isFinite(g.heightAt(p.east,p.north)),id+' POI');}assert.equal(g.heightAt(-1,64),undefined);console.log('legacy-ground',id,entry,ret);g.dispose();}
});
test('actual separate worker returns transfer arrays and retains cache on second request',async()=>{
 const url=new URL('../../../tools/asset-pipeline/import-source/space-terrain-lab/worker.mjs',import.meta.url);
 // The Worker needs this lab's aliases and TS transform, not Node's default strip-only loader.
 const tsconfig=fileURLToPath(new URL('./tsconfig.json',url));
 const entry=`import {workerData as d} from 'node:worker_threads'; const {tsImport}=await import(d.loader); await tsImport(d.target,{parentURL:d.target,tsconfig:d.tsconfig});`;
 const w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(entry)),{execArgv:[],workerData:{loader:import.meta.resolve('tsx/esm/api'),target:url.href,tsconfig}});
 try{await initCosmos();const gate=new GenerationGate();let expectedHits=0;
 for(const p of planets)for(const name of ['cosmos','inertialref']){
  const domainId='lab-new-'+p.id,stream=name,gen=gate.begin(domainId,stream),request={domainId,stream,engine:name,profile:'authored',planetId:p.id,region:r,res:65,generation:gen};
  const e=composeLandforms(name==='cosmos'?makeCJ(p):makeIR(p)),main=build(e,r);
  const started=performance.now();w.postMessage(request);const [a]=await once(w,'message');const cold=performance.now()-started;assert(a.ok,a.error);assert(gate.accepts(a));assert.equal(a.positions.length,RES*RES*3);assert.equal(a.normals.length,a.positions.length);assert.equal(hashPatch(main),hashPatch(a));
  const next=gate.cancel(domainId,stream);assert(!gate.accepts(a));w.postMessage({...request,generation:next,cancel:true});const [cancel]=await once(w,'message');assert(cancel.cancelled);
  w.postMessage(request);const [stale]=await once(w,'message');assert(stale.cancelled&&!gate.accepts(stale));
  const again=gate.begin(domainId,stream);const t=performance.now();w.postMessage({...request,generation:again});const [b]=await once(w,'message'),warm=performance.now()-t,verifyStart=performance.now();assert(b.ok,b.error);assert(gate.accepts(b));assert.equal(b.cacheHits,++expectedHits);assert.equal(hashPatch(a),hashPatch(b));console.log('worker',name,p.id,'cold roundtrip',Math.round(cold*100)/100,'warm roundtrip',Math.round(warm*100)/100,'separate hash verification',Math.round((performance.now()-verifyStart)*100)/100);if('dispose'in e)e.dispose();
 }
 }finally{await w.terminate();}
});
