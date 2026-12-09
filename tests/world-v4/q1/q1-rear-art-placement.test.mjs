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
 const pins=saved.sourceSurfacePins;
 const clusters=new Map(saved.clusters.map(c=>[c.id,c]));
 for(const p of saved.placements){
  assert.equal(p.sector,rearArtSectorAt(p.east,p.north));assert(p.protectionClearance>=0);
  assert(Number.isInteger(p.surfaceIndex)&&pins[p.surfaceIndex],'surface index must resolve to a pinned source');
  assert(clusters.get(p.cluster).placementIds.includes(p.id));
  assert(p.east>=-1100&&p.east<=1100&&p.north>=-10&&p.north<=1790);
  assert.equal(p.groundContactSamples,9);assert(p.sourceHeight>=p.groundRange[0]&&p.sourceHeight<=p.groundRange[1]);
  assert(Math.abs(Math.hypot(...p.rotation)-1)<.00002);
  assert.equal(saved.frame.rotationFrame,'THREE');
  assert.equal(typeof p.near,'boolean');assert.equal(typeof p.far,'boolean');assert(p.near||p.far);
 }
 for(const sector of ['south','west','east','central'])assert(saved.coverage.sectorStats[sector].placements>100);
 assert.equal(saved.mountAllowed,false);
});
test('forest detail and far grove canopy stay in their own scopes',async()=>{
 const saved=JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/rear-art/placements.json',import.meta.url)));
 const forest=saved.placements.filter(p=>p.pass==='forest'),cluster=saved.placements.filter(p=>p.pass==='cluster');
 assert(forest.length>5000,'near forest pass must carry a real closed canopy');
 assert(cluster.length>500,'far canopy clusters must cover the groves');
 for(const p of forest)assert(p.near&&!p.far);
 for(const p of cluster)assert(!p.near&&p.far);
 for(const p of cluster)assert(p.kind.endsWith('-cluster')&&p.grounding==='cluster-root');
 for(const p of saved.placements.filter(p=>p.kind==='pine'||p.kind==='flagpine'))assert.equal(p.grounding,'vertical-root');
 assert(saved.coverage.passStats.clusterRelief<saved.coverage.passStats.clusterCandidates);
});
test('planner refuses unbounded density or unstable seeds before loading sources',async()=>{
 await assert.rejects(()=>buildRearArtPlacements({spacing:0}));
 await assert.rejects(()=>buildRearArtPlacements({seed:NaN}));
});
test('the exact four-sector owner split has no overlap ownership at shared boundaries',()=>{
 assert.equal(rearArtSectorAt(-500,479.999),'south');assert.equal(rearArtSectorAt(-300,480),'central');
 assert.equal(rearArtSectorAt(-300.001,480),'west');assert.equal(rearArtSectorAt(300,480),'central');assert.equal(rearArtSectorAt(300.001,480),'east');
});
