import assert from 'node:assert/strict';
import {test} from 'node:test';
import {originalRailWayfindingSites,originalRailFaceGeometry,visibleRailWayfindingSites} from '../../src/client/engine/world/original-rail-wayfinding';
test('original 3 railway signs retain source road coordinates and only mount on ready ground',()=>{
 const expected=[[524.2045951477021,301.7933883479215],[494.1920354973578,277.40628285871935],[460.17904428508456,228.8480354017267]];
 assert.equal(originalRailWayfindingSites.length,3);
 originalRailWayfindingSites.forEach((s,i)=>{assert.ok(Math.hypot(s.east-expected[i]![0]!,s.north-expected[i]![1]!)<1e-8);assert.ok(Math.abs(Math.hypot(s.faceX,s.faceZ)-1)<1e-8);});
 assert.deepEqual(visibleRailWayfindingSites({east:223,north:180},()=>12),[]);
 const near={east:494,north:277};
 const selected=visibleRailWayfindingSites(near,(e,n,h)=>e<500?h:undefined);
 assert.deepEqual(selected.map(s=>s.i),[1,2]);
 const f=originalRailFaceGeometry(selected);assert.equal(f.positions.length,36);assert.equal(f.indices.length,12);assert.equal(f.uvs.length,24);
 for(const x of f.uvs)assert.ok(x>0&&x<1);
});

test('each PlayCanvas canvas tile keeps top-to-bottom text and the panel clears the post',()=>{
 const f=originalRailFaceGeometry([0,1,2].map(i=>({i,height:12})));
 for(let i=0;i<3;i++){
  const rowTop=(i*192+2)/1024,rowBottom=(i*192+190)/1024;
  const uv=f.uvs.slice(i*12,i*12+12);
  assert.deepEqual(uv,[2/512,rowBottom,510/512,rowBottom,510/512,rowTop,2/512,rowBottom,510/512,rowTop,2/512,rowTop]);
  const s=originalRailWayfindingSites[i]!,v=f.positions.slice(i*18,i*18+18);
  for(let j=0;j<v.length;j+=3){
   const z=v[j+2]!+s.north,x=v[j]!-s.east;
   assert.ok(Math.abs(x*s.faceX+z*s.faceZ-.088)<1e-8);
  }
 }
});
