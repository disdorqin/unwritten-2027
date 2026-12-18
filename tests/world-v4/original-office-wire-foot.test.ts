import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {originalOfficeContactHeight,originalOfficeWireFoot} from '../../src/client/engine/network/original-office-wire-foot';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createMountedZodiacRuntime} from '../../src/presence/mounted-zodiac-runtime';
import type {ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
test('original office exact S and actual Node motion policy agree across centimetre tread edges', {timeout:120000},async()=>{
 const base='public/models/world-v4/legacy/original-town-office-r1/';
 const registry=JSON.parse(readFileSync(base+'registry.json','utf8')),chunk=registry.chunks[0],instance=chunk.instances[0];
 const s=toSupportColliders(parseCollisionSidecar(JSON.parse(readFileSync(base+'office.collision.json','utf8')),instance.assetId),instance.instanceId,instance.transform,{domainId:'town'});
 const support=new SupportIndex();for(const c of [...s.floors,...s.blockers])support.insert({...c,chunkId:chunk.chunkId});
 const dawnEpoch=1795850000000,now=()=>dawnEpoch+1000;
 const policy=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch});
 const allowed=(p:{east:number;north:number;height:number})=>policy.mountedGuestMotion.supportsStep('town',p,p,0);
 const round=(p:{east:number;north:number;height:number})=>({east:Math.round(p.east*100)/100,north:Math.round(p.north*100)/100,height:Math.round(p.height*100)/100});
 const edge={east:198.12,north:232.46666666666653,height:11.52};
 try{
  const stairCheckpoint={east:198.18,north:228.90,height:9.28};
  assert.ok(allowed(stairCheckpoint));
  assert.equal(support.query({...stairCheckpoint,domainId:'town',heightH:9.4,maxDrop:.24}),null,'point landing misses the next tread');
  assert.ok(Math.abs((originalOfficeContactHeight(stairCheckpoint,support)??NaN)-9.28)<1e-9);
  const savedDrop={...stairCheckpoint,east:198.21};
  assert.ok(allowed(savedDrop));
  assert.ok(Math.abs((originalOfficeContactHeight(savedDrop,support)??NaN)-9.28)<1e-9);
  assert.equal(originalOfficeContactHeight({...stairCheckpoint,height:9.27},support),undefined,'no adjacent height inference');
  assert.equal(originalOfficeContactHeight({...stairCheckpoint,east:198.18,north:228.56},support),undefined,'no expanded tread radius');
  assert.equal(originalOfficeContactHeight(stairCheckpoint,new SupportIndex()),undefined,'no unmounted owner');
  assert.equal(originalOfficeContactHeight(round(edge),support),undefined,'no body obstruction waiver');
  assert.ok(allowed(edge));assert.equal(allowed(round(edge)),false);
  const chosen=originalOfficeWireFoot(edge,support);assert.equal(chosen.original,true);assert.ok(chosen.foot);assert.ok(allowed(chosen.foot));assert.equal(chosen.foot.north,232.46);
  assert.deepEqual(originalOfficeWireFoot(edge,new SupportIndex()),{original:false,foot:edge});
  assert.deepEqual(originalOfficeWireFoot({east:223,north:180,height:12},support),{original:false,foot:{east:223,north:180,height:12}});
  // The original blocked rounded point cannot be treated as a local legal foot.
  assert.deepEqual(originalOfficeWireFoot(round(edge),support),{original:true});
  const path=[[196.05,233.05,12.36],[196.3,233.8,12.36],[198.12,233.8,12.36],[198.12,228.9,9],[196.25,228.9,9],[196.25,232.3,9],[195.75,232.3,9]];
  const geometry=policy.zodiacGeometry!;assert.ok(geometry);
  let samples=0,naiveRejected=0,selected=0,withheld=0,maxShift=0,oldGuideLost=0,newGuidePassed=0;
  for(const fps of [30,60,90,120])for(const offset of [-.14,-.08,-.025,0,.025,.08,.14]){
   const start=path[0]!,sim=new LocalWalkSim({east:start[0]!,north:start[1]!,height:start[2]!},support);sim.setDomainId('town');
   let at=dawnEpoch+1000;
   const make=()=>{let save:ZodiacStarStoneSave|undefined;return createMountedZodiacRuntime({geometry,store:{load:()=>save,save:x=>{save=structuredClone(x);return undefined}},now:()=>at,nightOpen:()=>true})};
   const old=make(),next=make(),contact=(p:{east:number;north:number;height:number})=>({peerId:1,available:true,down:false,context:{principalId:'1'.repeat(32),domainId:'town',domainRevision:0,foot:{...p,yaw:0},now:at}});
   const prepare={action:'prepare',id:'mouse',revision:0},pickup={action:'pickup',id:'mouse',revision:0};
   for(const runtime of [old,next]){assert.equal(runtime.action(contact(sim.pose),pickup),false);assert.ok(runtime.action(contact(sim.pose),prepare));}
   const connected=new Set([1]);
   for(const target of path.slice(1)){
    for(let k=0;k<fps*8;k++){
     const p=sim.pose,dx=target[0]!+offset-p.east,dn=target[1]!-p.north,d=Math.hypot(dx,dn);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/fps)));
     const q=sim.update(1/fps,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     assert.equal(sim.blockedCount,0);if(!q.grounded)continue;
     samples++;assert.ok(allowed(q));
     at+=Math.round(1000/fps); // the original ledger accepts integer wall milliseconds
     const naive=round(q);
     if(!allowed(naive)){naiveRejected++;old.observe([],connected);}else old.observe([contact(naive)],connected);
     const r=originalOfficeWireFoot(q,support);assert.ok(r.original);
     if(!r.foot){withheld++;console.log('D_OFFICE_WITHHELD '+JSON.stringify({fps,offset,q,r}));continue;}
     assert.ok(allowed(r.foot),JSON.stringify({q,r}));selected++;
     next.observe([contact(r.foot)],connected);
     maxShift=Math.max(maxShift,Math.hypot(q.east-r.foot.east,q.north-r.foot.north,q.height-r.foot.height));
    }
   }
   assert.ok(Math.abs(sim.pose.height-9)<.001);
   const end=contact(round(sim.pose));
   const original=old.action(end,pickup);if(!original)oldGuideLost++;
   const ready=next.snapshot(end).sites.find(s=>s.id==='mouse');
   assert.ok(next.action(end,pickup),'real source guide must survive the staircase '+JSON.stringify({fps,offset,end,ready,old:original,support:geometry.supports({...end.context.foot,layer:'town'}),approach:ready&&geometry.approach?.({...end.context.foot,layer:'town'},ready.stand)}));
   assert.equal(next.snapshot(end).carried[0]?.id,'mouse');newGuidePassed++;
   assert.equal(next.action(end,pickup),false,'no duplicate grant');
  }
  assert.ok(naiveRejected>0);assert.equal(withheld,0);assert.equal(selected,samples);assert.ok(maxShift<.015);
  assert.equal(oldGuideLost,7);assert.equal(newGuidePassed,28);
  console.log('D_OFFICE_WIRE_EDGE '+JSON.stringify({samples,naiveRejected,selected,withheld,maxShift,oldGuideLost,newGuidePassed,actualOriginalPolicy:true,originalReducer:true,browser:false}));
 }finally{policy.dispose();}
});
