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
