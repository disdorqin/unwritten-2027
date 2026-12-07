// Capture the original four-sector public route in a detached local session.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Group, Scene } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit.ts';
import { a31GateFoot, a31GateCrossing } from '../../../voxel-tavern/town-blockout/town-a31-gate-handoff.ts';
import { summitAssemblyAnchor } from '../../../voxel-tavern/town-blockout/main-summit-assembly.ts';

const output = 'assets-source/world-v4/legacy/q1/q1-public-summit-route.json';
const town = new Scene(), skyline = new Group();
town.add(skyline);
const route = createA31PublicSummitRoute({town, skyline, now: () => 0, yieldFrame: async () => {}, profile:true});
try {
  assert.equal(await route.prepare(), true, 'Original public route preparation failed');
  const state = route.state();
  const gate = {east:300,north:669,height:347};
  assert.equal(a31GateFoot(gate), true);
  const height = route.surveyedSupport(gate.east,gate.north);
  assert.equal(height,gate.height);
  assert.equal(route.surveyedBlocked(gate.east,gate.north,height),false);
  assert.equal(route.surfaceAt(gate.east,gate.north),undefined);
  assert.equal(route.enterAt(gate,()=>false),false);
  assert.equal(route.enterAt({...gate,height:340},()=>{throw Error('Invalid foot reached authority');}),false);
  const before = {active:route.active(),owner:route.state().sceneOwner};
  // A local affirmative callback probes source reparenting only. No server is connected.
  assert.equal(route.enterAt(gate,()=>true),true);
  const entered = {active:route.active(),owner:route.state().sceneOwner,height:route.surfaceAt(gate.east,gate.north)};
  assert.equal(route.leaveAt(gate,()=>false),false);
  assert.equal(route.active(),true);
  assert.equal(route.leaveAt(gate,()=>true),true);
  const returned = {active:route.active(),owner:route.state().sceneOwner};
  assert.deepEqual(returned,before);
  assert.equal(route.surfaceAt(gate.east,gate.north),undefined);
  const gateFront = {...gate,north:667.9}, gateRear = {...gate,north:668.1};
  assert(a31GateCrossing(false,gateFront,gateRear));
  assert(a31GateCrossing(true,gateRear,gateFront));
  const sourceNames=['town-a31-public-summit.ts','town-a31-gate-handoff.ts','town-d2-r30-production-host.ts',
    'town-a32-summit-hiking.ts','town-a32-south-installer.ts','town-d2-r30-sector-installers.ts'];
  const directory='tools/voxel-tavern/town-blockout/';
  const result={schemaVersion:1,candidateOnly:true,mountAllowed:false,
    scope:'Original source host in Node; affirmative callbacks test local reparenting only, without authenticated authority.',
    sources:Object.fromEntries(sourceNames.map(name=>[directory+name,execFileSync('git',['hash-object',directory+name],{encoding:'utf8'}).trim()])),
    ready:state.ready,installed:state.installed,sectorSamples:state.sectorSamples,cutTiles:state.cutTiles,
    duplicates:state.duplicates,cable:state.cable,hiking:state.hiking,
    hikingFrame:{space:'summit-local ENH',worldEastOffset:summitAssemblyAnchor.east,worldNorthOffset:summitAssemblyAnchor.north,heightOffset:0},
    registrationRoutes:state.registrationRoutes,
    southRoad:state.southRoad,gate,gateFront,gateRear,localTransitions:{before,entered,returned},
    seamCertificate:route.seamCertificate(),
    pending:['D authenticated domain handoff and mounted state', 'D complete-player hiking and return acceptance',
      'D upper cable authority and supported round-trip ride', 'C support/obstacle resource integration and D six-state host acceptance']};
  const canonical=JSON.parse(JSON.stringify(result));
  if(process.argv.includes('--write'))writeFileSync(output,JSON.stringify(canonical,null,2)+'\n');
  else assert.deepEqual(canonical,JSON.parse(readFileSync(output,'utf8')));
  console.log(JSON.stringify({ready:state.ready,installed:state.installed,hiking:state.hiking?.ready,metres:state.hiking?.metres,cable:state.cable,transitions:result.localTransitions}));
} finally {route.dispose();}
