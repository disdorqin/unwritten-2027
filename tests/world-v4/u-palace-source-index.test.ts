import assert from 'node:assert/strict';
import {test} from 'node:test';
import {performance} from 'node:perf_hooks';
import {createTownC2R30PalaceShell} from '../../tools/voxel-tavern/town-blockout/town-c2-r30-palace-shell';
import {c2R30DeepMouths} from '../../tools/voxel-tavern/town-blockout/town-c2-r30-deep-mouths';
test('indexed palace passage is exactly the original exhaustive narrow phase, including live vault, stairs and contact boundaries',()=>{
 let open=false;const fast=createTownC2R30PalaceShell(()=>open),old=createTownC2R30PalaceShell(()=>open,{collision:'exhaustive'});
 const points:number[][]=[];
 for(let n=0;n<=168;n+=.55)for(const e of [-22,-14,-8,-4,-1.7,-.27,0,.27,1.7,4,8,14,22])points.push([e,n,.27,1.8]);
 for(let n=.5;n<=16;n+=.125)for(const r of [0,.01,.27,.42])points.push([0,n,r,1.8],[1.43,n,r,3.24]);
 for(const [e,n] of fast.route)for(const r of [0,.01,.27,.42])for(const height of [1.2,1.8,3.2,3.24,8,16])points.push([e,n,r,height]);
 for(const n of [125.4,125.73,125.99,126,126.001,126.27,127,127.99,128,142.8,144,166.3,167])for(const e of [-9.5,-3.6,-3.33,-.27,0,.27,3.33,3.6,9.5])points.push([e,n,.27,1.8]);
 const run=(s:typeof fast,items:number[][])=>{let checksum=0;const start=performance.now();for(const [e,n,r,h] of items){const p=s.passageLocal(e!,n!,r!,h!);if(p)checksum+=p.floor+Math.min(100,p.clearance);}return {ms:performance.now()-start,checksum};};
 try{
  for(const state of [false,true]){
   open=state;fast.syncVault();old.syncVault();
   for(const [e,n,r,h] of points)assert.deepEqual(fast.passageLocal(e!,n!,r!,h!),old.passageLocal(e!,n!,r!,h!),JSON.stringify({e,n,r,h,open}));
   assert.equal(fast.acceptsMouth(c2R30DeepMouths['minus165-to-minus190'].to),old.acceptsMouth(c2R30DeepMouths['minus165-to-minus190'].to));
  }
  const bench=points.filter(([e,n])=>old.passageLocal(e!,n!,.27,1.8)).map(([e,n])=>[e,n,.27,1.8]);
  run(fast,bench);run(old,bench);
  const a=run(old,bench),b=run(fast,bench);assert.equal(a.checksum,b.checksum);assert(b.checksum>0);
  console.log('U_PALACE_INDEX '+JSON.stringify({compared:points.length*2,bench:bench.length,exhaustiveMs:a.ms,indexedMs:b.ms,speedup:a.ms/b.ms,checksum:b.checksum}));
 }finally{fast.dispose();old.dispose();}
});
