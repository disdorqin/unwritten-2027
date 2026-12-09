import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';
const {buildRearArtPlacements,rearArtSectorAt}=await tsImport('../../../tools/asset-pipeline/export-legacy/q1/rear-art-placement.ts',import.meta.url);
const saved=JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/rear-art/placements.json',import.meta.url)));
test('full original source placement is reproducible and protects real corridors without creating support',async()=>{
 const result=await buildRearArtPlacements();assert.deepEqual(result,saved);
 assert.equal(saved.coverage.plannedSquareMetres,3960000);
 assert(Math.abs(saved.coverage.sourceTerrainProjectedTriangleArea-3960000)<.01);
 assert.equal(saved.coverage.supportedSampleFraction,1);
 assert.equal(saved.protection.newColliders,0);assert.equal(saved.protection.terrainMutations,0);
 assert.equal(new Set(saved.placements.map(p=>p.id)).size,saved.placements.length);
 const pins=new Set(saved.sourceSurfacePins.map(p=>p.path));
 const clusters=new Map(saved.clusters.map(c=>[c.id,c]));
 for(const p of saved.placements){
  assert.equal(p.sector,rearArtSectorAt(p.east,p.north));assert(p.protectionClearance>=0);assert(pins.has(p.sourceSurface));
  assert(clusters.get(p.cluster).placementIds.includes(p.id));
  assert(p.east>=-1100&&p.east<=1100&&p.north>=-10&&p.north<=1790);
  assert.equal(p.groundContactSamples,9);assert(p.sourceHeight>=p.groundRange[0]&&p.sourceHeight<=p.groundRange[1]);
  assert(Math.abs(Math.hypot(...p.rotation)-1)<.000002);
  assert.equal(saved.frame.rotationFrame,'THREE');
 }
 for(const sector of ['south','west','east','central'])assert(saved.coverage.sectorStats[sector].placements>100);
 assert.equal(saved.mountAllowed,false);
});
test('planner refuses unbounded density or unstable seeds before loading sources',async()=>{
 await assert.rejects(()=>buildRearArtPlacements({spacing:0}));
 await assert.rejects(()=>buildRearArtPlacements({seed:NaN}));
});
test('the exact four-sector owner split has no overlap ownership at shared boundaries',()=>{
 assert.equal(rearArtSectorAt(-500,479.999),'south');assert.equal(rearArtSectorAt(-300,480),'central');
 assert.equal(rearArtSectorAt(-300.001,480),'west');assert.equal(rearArtSectorAt(300,480),'central');assert.equal(rearArtSectorAt(300.001,480),'east');
});
