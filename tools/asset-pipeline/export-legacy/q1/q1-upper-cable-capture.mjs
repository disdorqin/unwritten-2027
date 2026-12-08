import assert from 'node:assert/strict';
import { Group, Scene } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit.ts';
import { createZa36CableRepair } from '../../../../src/shared/za36-cable-repair.ts';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function captureUpperCable() {
const town = new Scene(), skyline = new Group(); town.add(skyline);
// Unsynchronized authority deliberately cannot authorize a ride. Geometry
// certification is independent of live repair and dispatch state.
let now, daylight, synchronized = false, openedAt;
const reducer = createZa36CableRepair(2);
const authority = { state: () => synchronized ? reducer.snapshot() : undefined, now: () => now, daylight: () => daylight,
  firstRun: { wokeAt: () => synchronized ? 0 : undefined, openedAt: () => openedAt, dawnEpoch: () => synchronized ? 0 : undefined } };
const route = createA31PublicSummitRoute({ town, skyline, now: () => 0,
  yieldFrame: async () => {}, cableAuthority: authority });
try {
  assert.equal(await route.prepare(), true);
  const state = route.state();
  const upper = route.upperOperation();
  assert(upper && upper.ready && upper.audit.candidateEnvelopeClear);
  assert.deepEqual(state.installed, ['A', 'B', 'C2']);
  const service = upper.service, docks = upper.docks;
  assert.equal(service.serviceOpen(), false);
  for (const dock of docks) assert.equal(service.board(dock.board, dock.cabin), undefined);
  synchronized = true; now = 0; daylight = true;
  assert.equal(service.serviceOpen(), false, 'dormant line must stay closed');
  reducer.apply({kind:'wake',impact:'night-window'});
  for(let i=0;i<9;i++)reducer.apply({kind:'strike-rust'});
  reducer.apply({kind:'pull-brake'});reducer.apply({kind:'pry-cable',effort:1});
  for(let i=0;i<3;i++)reducer.apply({kind:'tighten-cable'});
  for(let index=0;index<4;index++){reducer.apply({kind:'take-weight',index});reducer.apply({kind:'hang-weight',index});}
  assert.equal(reducer.snapshot().stage,'full-line');
  const legMs=upper.ropeway.cable.legMs; openedAt=legMs;
  const legs=[];
  let searchAfter=legMs;
  for(let leg=0;leg<2;leg++){
    // Original dispatch parks if a complete leg cannot fit before dusk.
    // Find its next boarding window, never override that calendar gate.
    for(now=searchAfter;now<searchAfter+1_200_000;now+=1000){
      if(service.serviceOpen()&&service.cabinStates()?.[0].canBoardOrExit)break;
    }
    const startedAt=now;service.present();
    assert.equal(service.serviceOpen(),true);
    const cabin=service.cabinStates()[0], start=docks.find(d=>d.cabin===0&&d.station===cabin.station);
    assert(start);const ride=service.board(start.board,0);assert(ride);
    assert.equal(service.board({...start.board,height:start.board.height+2},0),undefined);
    now+=legMs/2;service.present();assert.equal(service.exit(ride),undefined,'moving cabin has no exit');
    const mid=service.ridePose(ride);assert(mid&&mid.station===null);
    now=startedAt+legMs;service.present();
    const arrived=service.ridePose(ride),exit=service.exit(ride);assert(exit&&arrived.station!==start.station);
    legs.push({from:start.station,to:arrived.station,start:start.board,startedAt,arrivedAt:now,midpoint:mid.feet,exit});
    searchAfter=now+1000;
  }
  assert.equal(legs[0].from,legs[1].to);assert.equal(legs[0].to,legs[1].from);
  now=undefined;assert.equal(service.serviceOpen(),false);
  for(const dock of docks)assert.equal(service.board(dock.board,dock.cabin),undefined,'clock loss blocks boarding');
  now=legMs*3;daylight=false;assert.equal(service.serviceOpen(),false);
  for(const dock of docks)assert.equal(service.board(dock.board,dock.cabin),undefined,'night blocks boarding');
  const dir='tools/voxel-tavern/town-blockout/';
  const sources=['town-a31-public-summit.ts','town-a31-cable-binding.ts','town-d2-r30-production-host.ts','town-night-b-public-rear-cable.ts','town-night-b-summit-upper-install.ts','town-night-b-summit-line2-service.ts','town-night-b-rear-cable-access.ts'];
  const root=new URL('../../../../',import.meta.url);
  return {schemaVersion:1,candidateOnly:true,mountAllowed:false,scope:'Real A31 production geometry certification. Service round trip uses explicit local reducer/clock fixtures, not authenticated Node or browser traversal.',
    sources:sources.map(name=>{const path=dir+name,body=readFileSync(new URL(path,root),'utf8').replaceAll('\r\n','\n');return{path,sha256LF:createHash('sha256').update(body).digest('hex')};}),
    ready:state.ready,installed:state.installed,sectorSamples:state.sectorSamples,
    cable:{installed:state.cable.installed,certified:state.cable.certified,boardable:state.cable.boardable,tickOwner:state.cable.tickOwner},
    audit:upper.audit,docks,legMs,fixtureRoundTrip:legs,
    negativeChecks:['unsynchronized-authority','dormant-line','wrong-height','moving-exit','clock-loss','night'],
    frame:{space:'summit-local ENH',worldEastOffset:300,worldNorthOffset:676,heightOffset:0},
    finding:'Old Q1 installed=false was an authority-free probe; actual source certifies when passed original authority contract after all sectors and details mount. boardable means physical certification, not current permission.',
    consumer:'D must pass live nightBProductionAuthority(presence,2), consume the existing upperOperation and original controller; preserve epoch, repair state, domain revision, supported docks and Node acceptance.',
    remaining:['D authenticated boarding/ride/exit and reverse ride with actual clients','C exact station terrain/body support and mounted-source consumption','D disconnect recovery and source retirement on actual Host']};
} finally { route.dispose(); }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const output=fileURLToPath(new URL('../../../../assets-source/world-v4/legacy/q1/q1-upper-cable-source.json',import.meta.url));
 const result=JSON.parse(JSON.stringify(await captureUpperCable()));
 if(process.argv.includes('--write'))writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 else assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),result);
 console.log(JSON.stringify({cable:result.cable,audit:result.audit,legs:result.fixtureRoundTrip.map(l=>[l.from,l.to])}));
}
