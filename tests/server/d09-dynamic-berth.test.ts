import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {readFile} from 'node:fs/promises';
import {attachD19Threshold,readVerifiedD09Expedition} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD19Threshold} from '../../src/shared/world-v4/space/d19-threshold-source';
import {d19MovingTransforms,d19MovingProvider,D19_DOCK_DECK,D19_GEAR,D19_RAMP,D19_THRESHOLD} from '../../src/shared/world-v4/space/d09-dynamic-berth-source';
import {createD09DynamicBerth,d19SweptColumn,type D09DynamicResourceView,type D09DynamicResourcePort,type D09BerthReservation,type D09DynamicBody,type D09ThresholdLease} from '../../src/presence/d09-dynamic-berth';
import {createD19ThresholdStage} from '../../src/presence/d19-threshold-stage';
import {loadX01StaticHull} from '../../tools/asset-pipeline/import-source/sky-space-core/x01-static-hull';
import {originalX01Prelaunch} from '../../tools/voxel-tavern/town-blockout/x01-prelaunch';
import {createGearMotion,gearPose} from '../../tools/asset-pipeline/import-source/sky-space-core/gear-motion';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('source-exact moving D19 hull transforms, stationary deck excluded, actual S translated, sole occupant CAS and rollback (provider fixture only)',async()=>{
 const [base,threshold]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD19Threshold(read,true)]);
 const selected=attachD19Threshold(base,threshold),original=originalX01Prelaunch(loadX01StaticHull(readFileSync),readFileSync);
 const source=JSON.parse(readFileSync('assets-source/world-v4/review-d6-pre/d19-gear-motion-survey.json','utf8')).rows.find((r:any)=>r.role==='expedition');
 const gear=gearPose(createGearMotion(source),0);assert.equal(gear.length,16);
 const floor=selected.surfaces.find(s=>!s.id.startsWith(D19_DOCK_DECK)&&s.sample(274.92,448.53));assert(floor);
 const sample=floor.sample(274.92,448.53)!;
 const deck=selected.surfaces.find(s=>s.id.startsWith(D19_DOCK_DECK));assert(deck);assert.throws(()=>d19MovingProvider(deck,1));
 for(const tick of [0,1,870,1739,1740,1741,1770,1800]){
  const p=original.pose(tick),transforms=d19MovingTransforms(selected,p,gear);
  assert.equal(transforms.size,39);assert(!transforms.has(D19_DOCK_DECK));assert(transforms.has(D19_THRESHOLD));
  for(const root of selected.placements.filter(x=>x.instanceId!==D19_DOCK_DECK)){const t=transforms.get(root.instanceId)!;assert.deepEqual(t.position,[root.transform.position[0],root.transform.position[1],root.transform.position[2]+p.heightDelta]);}
  assert.deepEqual(transforms.get(D19_RAMP)!.position,[274+p.foldTransform.position[0],444+p.foldTransform.position[1],-6+p.heightDelta+p.foldTransform.position[2]]);
  for(let i=0;i<16;i++)assert(transforms.has(D19_GEAR+':'+i));
  const moved=d19MovingProvider(floor,p.heightDelta);assert.equal(moved.sample(274.92,448.53)!.heightH,sample.heightH+p.heightDelta);assert.equal(moved.bounds.bottomH,floor.bounds.bottomH+p.heightDelta);
 }
 assert.throws(()=>d19MovingTransforms(base,original.pose(0),gear));
 assert.throws(()=>d19MovingTransforms(selected,{...original.pose(0),heightDelta:2},gear));
 const foot={east:274.92,north:448.53,height:-5.91},other={east:274,north:436,height:-6};
 const body=(principal:string,f=foot):D09DynamicBody=>({...f,principal,radius:.28,bodyHeight:1.8});
 assert(d19SweptColumn(other,other));assert(d19SweptColumn({east:250,north:444,height:100},{east:300,north:444,height:100}));assert(!d19SweptColumn({east:250,north:422,height:-6},{east:300,north:422,height:-6}));
 const staticStage=createD19ThresholdStage(base,threshold,4),lease=staticStage.lease()!;
 let bodies=[body('pilot')],active:D09DynamicResourceView|undefined,rolled=0,finalized=0,started=0,finished=0,selection=true;
 // Intentional test-only resource transaction stub, not actual live V/S.
 const stage=(r:D09BerthReservation,p:ReturnType<typeof original.pose>)=>{const before=active;active={reservationId:r.id,tick:p.tick,visualLease:r.visualLease,supportLease:r.supportLease,pose:p};return{view:()=>active,rollback(){rolled++;active=before;},finalize(){finalized++;}};};
 const provider:D09DynamicResourcePort={ready:()=>true,pose:original.pose,prepareStart:(r,s,l,p)=>stage(r,p as ReturnType<typeof original.pose>),prepareAdvance:(r,a,b)=>stage(r,b as ReturnType<typeof original.pose>),prepareFinish:(r,p)=>stage(r,p as ReturnType<typeof original.pose>),current:()=>active};
 const host={selection:(id:string,revision:number,epoch:number,l:D09ThresholdLease)=>selection&&id==='pilot'&&revision===7&&epoch===4?{principal:id,revision,epoch,source:selected}:undefined,bodies:()=>bodies,lockedSelection:()=>selection,start:()=>{started++;},finish:()=>{finished++;}};
 assert(!createD09DynamicBerth(host).ready('pilot',7,4,lease));
 const berth=createD09DynamicBerth({...host,provider});assert(berth.ready('pilot',7,4,lease));
 const record={physicalBerth:true as const,principal:'pilot',domainId:'weiyang-hub',domainRevision:7,selectionDigest:lease.selectionDigest,generation:4,shipId:lease.ship};
 bodies.push(body('intruder',other));assert(!berth.ready('pilot',7,4,lease));assert(!berth.reserve(record,lease,()=>true,()=>true));bodies.pop();
 assert(!berth.reserve(record,lease,()=>true,()=>false));assert(!berth.locked());assert.equal(rolled,1);assert(!active);
 let r!:D09BerthReservation;assert(berth.reserve(record,lease,()=>true,q=>{r=q;return true;}));assert(berth.locked());assert.equal(started,1);
 assert(!berth.permitsStep('pilot',foot,foot));assert(!berth.permitsStep('intruder',{east:250,north:444,height:100},{east:300,north:444,height:100}));assert(berth.permitsStep('intruder',{east:250,north:422,height:-6},{east:300,north:422,height:-6}));
 assert(!berth.reserve(record,lease,()=>true,()=>true));assert(!berth.advance({...r,epoch:3},original.pose(0),original.pose(1),()=>true));assert(!berth.advance(r,original.pose(0),original.pose(2),()=>true));
 bodies.push(body('intruder',other));assert(!berth.advance(r,original.pose(0),original.pose(1),()=>true));bodies.pop();
 assert(!berth.advance(r,original.pose(0),original.pose(1),()=>false));assert.equal((active as D09DynamicResourceView|undefined)?.tick,0);assert.equal(rolled,2);
 assert(!berth.finish(r,original.pose(0),()=>true));
 for(let i=0;i<1800;i++)assert(berth.advance(r,original.pose(i),original.pose(i+1),()=>true));
 assert(!berth.finish(r,original.pose(1800),()=>false));assert(berth.locked());assert.equal(rolled,3);
 assert(berth.finish(r,original.pose(1800),()=>true));assert.equal(finished,1);assert(!berth.locked());assert.equal(finalized,1802);
 staticStage.retire();console.log('D19 moving source exact transforms, source floor shift, 1800 transactional fixture ticks; no live renderer or granted departure');
});
