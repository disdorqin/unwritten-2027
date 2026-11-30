import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PLANET_BOUNDS,
  PLANET_SPECS,
  SAMPLE_BOUNDS,
  SAMPLE_FIXTURE_POINTS,
  TERRAIN_REVISION,
  createTerrainSampler,
  sampleFixture, build256mTerrainSample, sampleMaterial, supportAt, supportSurfacesAt, blocked, type TerrainCollider,
} from '../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';

test('GA21 handoff exposes the shared deterministic sampler as a dependency-free Goal-B import', () => {
  assert.equal(TERRAIN_REVISION, 'ga21-terrain-v1');
  assert.deepEqual(PLANET_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 512, maxNorth: 512 });
  assert.deepEqual(SAMPLE_BOUNDS, { minEast: 0, minNorth: 0, maxEast: 256, maxNorth: 256 });

  const floatingGarden = PLANET_SPECS['floating-garden'];
  assert.deepEqual([floatingGarden.seed, floatingGarden.bounds], [20270102, PLANET_BOUNDS]);
  const sampler = createTerrainSampler(floatingGarden);
  assert.deepEqual(sampler.sample(128, 128), { east: 128, north: 128, height: 49.79956268429044 });
  assert.deepEqual(sampleFixture(floatingGarden).map(({ height }) => height), [
    32.69953079630311, 42.52898528523752, 49.79956268429044, 50.348269551408706,
    48.56655897280161, 44.72788413701758, 52.47106502964808,
  ]);
  assert.equal(SAMPLE_FIXTURE_POINTS.length, 7);
});
test('Goal-B pure consumer can sample material and select actual lower or elevated support without teleport',()=>{
 const sampler=createTerrainSampler(PLANET_SPECS['floating-garden']),region=build256mTerrainSample(sampler);
 try{
  const h=supportAt(region.chunks,[],128,128,{footHeight:50,maxRise:1,maxDrop:1})!.height;
  const boxes:TerrainCollider[]=[
   {id:'floating-island',role:'support',center:[128,h+19,-128],halfExtents:[6,1,3],yaw:Math.PI/4},
   {id:'deck',role:'support',center:[128,h+2.9,-128],halfExtents:[2,.1,2]},
  ];
  assert.equal(supportSurfacesAt(region.chunks,boxes,128,128).length,3);
  assert.equal(supportAt(region.chunks,boxes,128,128,{footHeight:h,maxRise:.8,maxDrop:.8})?.source,'terrain');
  assert.equal(supportAt(region.chunks,boxes,128,128,{footHeight:h+3,maxRise:.8,maxDrop:.8})?.surfaceId,'deck');
  assert.equal(supportAt(region.chunks,boxes,128,128,{footHeight:h+20,maxRise:.8,maxDrop:.8})?.surfaceId,'floating-island');
  assert.equal(supportAt(region.chunks,boxes,128,128,{footHeight:h+10,maxRise:.8,maxDrop:.8}),undefined);
  assert.equal(blocked(boxes,{east:128,north:128,height:h}),false);
  assert.equal(blocked(boxes,{east:128,north:128,height:h+1.6}),true);
  assert.equal(blocked(boxes,{east:128,north:128,height:h+3}),false);
  const reachableStep:TerrainCollider={role:'support',center:[132,h+.32,-128],halfExtents:[1,.08,1]};
  assert.equal(blocked([reachableStep],{east:132,north:128,height:h}),true,
   'legacy default still blocks the solid riser');
  assert.equal(blocked([reachableStep],{east:132,north:128,height:h},.32,1.7,true,.5),false,
   'movement callers may ignore only a support riser inside their declared step-up allowance');
  assert.equal(blocked([reachableStep],{east:132,north:128,height:h},.32,1.7,true,.3),true,
   'a taller riser remains blocking');
  assert.equal(supportAt(region.chunks,boxes,-1,128,{footHeight:h,maxRise:100,maxDrop:100}),undefined);
  const material=sampleMaterial(sampler,64,64);
  assert.equal(material.family,'garden-soil');assert.equal(material.tileMetres,16);
  assert.deepEqual(material,sampleMaterial(createTerrainSampler(PLANET_SPECS['floating-garden']),64,64));
  const rotated:TerrainCollider={role:'blocker',center:[0,1,0],halfExtents:[2,1,.1],yaw:Math.PI/4};
  assert.equal(blocked([rotated],{east:1,north:1,height:0}),true);
  assert.equal(blocked([rotated],{east:1,north:-1,height:0}),false);
  assert.throws(()=>blocked([{...rotated,yaw:NaN}],{east:0,north:0,height:0}),/invalid terrain collider/);
 }finally{region.dispose()}
 assert.equal(supportAt(region.chunks,[],128,128,{footHeight:50,maxRise:10,maxDrop:10}),undefined);
});
