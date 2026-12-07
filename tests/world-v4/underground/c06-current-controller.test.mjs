import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {execFileSync} from 'node:child_process';
import {SupportIndex} from '../../../src/client/engine/physics/support.ts';
import {LocalWalkSim,STEP_HEIGHT,BODY_RADIUS} from '../../../src/client/engine/player/walk-sim.ts';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar.ts';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),r=read(base+'registry-candidate.json'),prior=read(base+'c06-tread-minimal.json'),domainId='underground/warrior-city';
test('C06 actual rotated first treads: exact footprint contact, unchanged radius/step, fail closed wall and unrelated layer',()=>{
 for(const q of prior.rows){
  const h=r.donor.homes.find(h=>h.id===q.house),raw=read('public'+h.sidecar),s=toSupportColliders(parseCollisionSidecar(raw,h.assetId),h.id+'-fixed',h.outerTransformOnly,{domainId}),floor=s.floors[0],tread=s.floors[9],ix=new SupportIndex();
  ix.insert(floor);ix.insert({...tread,roomId:'stair',layerId:'lower'});const [east,north]=q.next,p={east,north,heightH:q.start.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,radius:BODY_RADIUS,domainId};
  assert.equal(ix.queryWalkableContact({...p,roomId:'stair',layerId:'lower'})?.topH,tread.topH);
  assert.notEqual(ix.queryWalkableContact({...p,domainId:'other'})?.topH,tread.topH);
  assert.notEqual(ix.queryWalkableContact({...p,roomId:'elsewhere'})?.topH,tread.topH);
  assert.notEqual(ix.queryWalkableContact({...p,layerId:'upper'})?.topH,tread.topH);
  const input={forward:(q.goal[1]-q.start.north)/Math.hypot(q.goal[0]-q.start.east,q.goal[1]-q.start.north),right:(q.goal[0]-q.start.east)/Math.hypot(q.goal[0]-q.start.east,q.goal[1]-q.start.north),lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
  const sim=new LocalWalkSim(q.start,ix);sim.setDomainId(domainId);sim.update(1/60,input);assert.equal(sim.blockedCount,0);assert.equal(sim.pose.height,tread.topH);
  const tall={...tread,topH:floor.topH+STEP_HEIGHT+.1};ix.insert({...tall,roomId:'stair',layerId:'lower'});
  const blocked=new LocalWalkSim(q.start,ix);blocked.setDomainId(domainId);blocked.update(1/60,input);assert.equal(blocked.blockedCount,1);
  ix.insert({...tread,walkable:false,roomId:'stair',layerId:'lower'});const wall=new LocalWalkSim(q.start,ix);wall.setDomainId(domainId);wall.update(1/60,input);assert.equal(wall.blockedCount,1);
 }
});
test('C06 current production controller walks two full unchanged donor houses with complete D V2 hardware',()=>{
 const result=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/underground-c06-donor-controller.mjs','--current-v2'],{encoding:'utf8',maxBuffer:16*1024*1024}));
 assert.equal(result.rows.length,2);assert.equal(result.doors.length,6);assert(result.rows.every(x=>x.pass&&x.full.nonflat===36&&x.full.final.grounded&&x.full.maxHError<=STEP_HEIGHT));
 console.log('C06_CURRENT '+JSON.stringify(result.rows.map(x=>({house:x.house,frames:x.full.frames,nonflat:x.full.nonflat,maxHError:x.full.maxHError,roundtrip:x.full.pass,closed:[x.closedIn.pass,x.closedOut.pass],open:[x.openIn.pass,x.openOut.pass]}))));
});
