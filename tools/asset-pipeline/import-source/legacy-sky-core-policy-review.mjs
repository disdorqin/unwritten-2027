/** Offline extraction from the exact old builders. Instrument only the return
 * object of hash-pinned source in memory; no change to legacy or PC runtime.
 * Retain authored collision envelopes, not guessed GLB bounds. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {compileFunction} from 'node:vm';
import ts from 'typescript';
const root='tools/voxel-tavern/town-blockout/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const pins={
 'sky-city-island':'bfe5d260e9c7adda51d330e531aa637fe617204fe162816dbed8d940c6d3e1d8',
 'sky-city-tree':'25f7d5ad2a90b29ba69618129c0c26ac0b0d6f0f514d2a1ec8ee3ba8e21c3533',
 'sky-city-buildings':'c27c086430c6eb31c4a9d2d09c1b638383da6567c705558d396ade481d9a4365',
 'sky-city-district':'910bdfd723115f0a6153be84c2816f741f4f34e5bcbc053708f51faa9a72c526',
 'sky-city-tower':'106c18183ec991f4b007f27b8fe5bfe8b4f7b8680fd0501b4b128499dff58fb2',
 'sky-city-observatory-hall':'0f47083bd793b78da965b7c87cce47c12d42b1cf6ad514898ae9c0b6f0df6ecb'
};
const visualPath='assets-source/world-v4/legacy/runtime/landmarks/sky-city.glb',visualSha='6efec667eab42e8c3bba869a18d650df3165a9a2f5a1b59b7625b59bcc890371';
const v=readFileSync(visualPath);assert.equal(sha(v),visualSha);const j=JSON.parse(v.subarray(20,20+v.readUInt32LE(12)));
assert.deepEqual(j.nodes[368].translation,[0,750,0]);assert.deepEqual(j.nodes[368].children,[369,393]);assert.equal(j.nodes[393].name,'sky-city-full');
function capture(name,needle,insert,fn,args=[]){
 const file=resolve(root+name+'.ts');let source=readFileSync(file,'utf8').replace(/\r?\n/g,'\r\n');
 // 72a56dc54 extracted just the resident tuple. Reconstruct the original
 // declaration from the actual shared source before checking the old pin.
 if(name==='sky-city-district'){
  const header="import {skyDreamResidentStations as residentStations} from '../../../src/shared/sky-dream-residents';\r\n";
  const shared=readFileSync('src/shared/sky-dream-residents.ts','utf8');
  const tuple=shared.match(/^export const skyDreamResidentStations=(.+) as const;\r?$/m);
  assert.ok(source.startsWith(header)&&tuple,'district resident source changed');
  const loop='\r\n\r\n  for(const [name,x,z] of residentStations)';
  assert.equal(source.split(loop).length,2);
  source=source.slice(header.length).replace(loop,()=> '\r\n  const residentStations='+tuple[1]+' as const;'+loop.slice(2));
 }
 // Frozen donor hashes were captured on a CRLF checkout; canonicalize only line endings.
 assert.equal(sha(source),pins[name]);assert.equal(source.split(needle).length,2);
 const code=ts.transpileModule(source.replace(needle,insert),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const e={};compileFunction(code,['exports','require'])(e,createRequire(file));return e[fn](...args);
}
const island=capture('sky-city-island','group,blocked,','group,blocked,review:{lip,railSegments,shaftRadius},','buildSkyCityIsland',[false]);
const tree=capture('sky-city-tree','group, guardian, setDreamPresentation,','group, guardian, setDreamPresentation,review:{ringWalls,maintenanceWalls,buttressRoots,guardians:[guardianPoint,...watchPoints]},','buildSkyCityTree',[false]);
const buildings=capture('sky-city-buildings','return { group, blocked, dormRoute,','return { group, blocked, dormRoute,review:solids,','buildSkyCityBuildings');
const district=capture('sky-city-district','return {group,accepted,anchors:anchorGroup,disposeArt,','return {group,accepted,anchors:anchorGroup,disposeArt,review:solids,','buildSkyCityDistrict',[island.supports]);
const tower=capture('sky-city-tower','return { group, supportAt, blocked, route, gate,','return { group, supportAt, blocked, route, gate,review:{solids,centerZ,deckY,deckRadius,drumRadius,stairInner,stairOuter,stairStart,stairEnd,notchStart,stairCount,stairRise,stairTurn,observatoryZ},','buildSkyCityTower');
const hall=capture('sky-city-observatory-hall','supportAt,step,','supportAt,step,review:{solids,x,z,w,d,stairX,stairZ,stairSteps,stairRise,stairRadius,galleryY,upperY,openingHalf,stairStartAngle,bridgeStartX,bridgeStartZ,bridgeLength,bridgeAngle},','buildSkyObservatoryHall');
const policy={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',visualPath,visualSha,reviewedDerivedVisualSha:'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b',sourcePins:pins,originENH:[0,0,750],island:island.review,tree:tree.review,buildings:buildings.review,district:district.review,tower:{...tower.review,route:tower.route,gate:tower.gate},hall:{...hall.review,accessRoute:hall.accessRoute},dormRoute:buildings.dormRoute};
const stats={lip:policy.island.lip.length,rails:policy.island.railSegments.length,treeSegments:policy.tree.ringWalls.length+policy.tree.maintenanceWalls.length+policy.tree.buttressRoots.length,buildingSolids:policy.buildings.length,districtSolids:policy.district.length,towerSolids:policy.tower.solids.length,hallSolids:policy.hall.solids.length,towerSteps:policy.tower.stairCount,hallSteps:policy.hall.stairSteps};
for(const c of [island,tree,buildings,district,tower,hall]){c.disposeArt?.();c.group.traverse(n=>{n.geometry?.dispose();if(n.material)for(const m of Array.isArray(n.material)?n.material:[n.material])m.dispose();if(n.isInstancedMesh)n.dispose()});}
console.log(JSON.stringify({policy,stats}));
