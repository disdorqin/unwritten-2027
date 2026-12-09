import test from 'node:test';
import assert from 'node:assert/strict';
import { Vec, UV, Quaternion as Q, vec3, universeVector, FrameGraph, frameId, ROOT_FRAME, REST_POSE, createRenderOrigin, maintainOrigin, toRenderSpace, fromRenderSpace } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';

test('D15 rotated rebase across sector edges: canonical positions unchanged',()=>{
 const start=universeVector(1_073_741_820,-1_073_741_820,900_000_000,UV.SECTOR_SIZE-100,10,UV.SECTOR_SIZE-90);
 for(const q of [Q.fromAxisAngle(Vec.UNIT_Y,Math.PI/2),Q.fromAxisAngle(Vec.normalize(vec3(1,2,3)),1.123)]){
  let origin=createRenderOrigin(start,q),camera=start;
  const fixed=UV.translate(start,vec3(0.25,-.5,1.125));
  const before=JSON.stringify(fixed);
  let maxResidual=0,maxRoundtrip=0;
  for(let i=0;i<10000;i++){
   camera=UV.translate(camera,Q.rotate(q,vec3(7000,200,-9000)));
   const old=origin;
   origin=maintainOrigin(origin,camera);
   assert.equal(origin.generation,old.generation+1);
   const residual=toRenderSpace(origin,camera);
   maxResidual=Math.max(maxResidual,Math.abs(residual.x),Math.abs(residual.y),Math.abs(residual.z));
   assert.ok(maxResidual<=512.002,'rebase residual '+JSON.stringify(residual));
   const near=UV.translate(camera,vec3(.25,-.5,1.125));
   maxRoundtrip=Math.max(maxRoundtrip,UV.distance(near,fromRenderSpace(origin,toRenderSpace(origin,near))));
   assert.ok(maxRoundtrip<.002,'reconstruction '+maxRoundtrip);
  }
  assert.equal(JSON.stringify(fixed),before);
  console.log('D15 rotated rebase 10000 cycles',maxResidual,maxRoundtrip);
 }
});
test('D15 reference graph rejects self cycle, ancestor cycle and root mutation',()=>{
 const g=new FrameGraph(),a=frameId('d15-a'),b=frameId('d15-b');
 const def=(id:typeof a,parent:typeof a)=>({id,parent,kind:'surface' as const,anchor:{kind:'dynamic' as const,evaluate:()=>REST_POSE}});
 g.define(def(a,ROOT_FRAME));g.define(def(b,a));
 assert.throws(()=>g.define(def(a,b)),/cycle/);
 assert.throws(()=>g.define(def(a,a)),/cycle/);
 assert.throws(()=>g.define(def(ROOT_FRAME,a)),/root/i);
 assert.deepEqual(g.chain(b),[ROOT_FRAME,a,b]);
 assert.equal(g.pose(b,0).position.sx,0);
});
