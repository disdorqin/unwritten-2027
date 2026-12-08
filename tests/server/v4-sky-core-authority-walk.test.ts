/** C exact original core S and original sky mounted Node geometry.
 * Each independent old restored checkpoint is a fixture; no fabricated
 * flight, orbital unlock, or browser-level entrance claim. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {createMountedPresenceSky} from '../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {verifyOriginalSkyCorePolicy,leaseOriginalSkyCoreSupport} from '../../src/client/engine/physics/original-sky-core';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {originalSkyWireFoot} from '../../src/client/engine/network/original-sky-wire-foot';
const d=defaultPresenceWorldDomains.find(x=>x.id==='sky')!;
type P={east:number;north:number;height:number;yaw:number};
const wire=(p:P,seq:number)=>{const q=worldFootToPresenceLocal(d,p);assert.ok(q);const b=Buffer.alloc(12);[0,Math.round(q.east*100),Math.round(q.north*100),Math.round(q.height*100),Math.round(p.yaw*65536/(2*Math.PI))&65535,seq&65535].forEach((v,i)=>b.writeUInt16LE(v,i*2));return b;};
async function wait<T>(f:()=>T|undefined,ms=2000):Promise<T>{const end=performance.now()+ms;while(performance.now()<end){const v=f();if(v!==undefined)return v;await delay(5);}throw Error('sky walk timeout');}
test('original sky dorm, tower and hall local S routes accepted by original Node',{timeout:90000},async()=>{
 const raw=await verifyOriginalSkyCorePolicy(new Uint8Array(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json')).buffer);
 const support=new SupportIndex(),release=leaseOriginalSkyCoreSupport(support,raw,'sky','original-core-fixture'),host=createMountedPresenceSky();
 const dir=await mkdtemp(join(tmpdir(),'uw-sky-walk-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 let now=Date.now(),server:Awaited<ReturnType<typeof createPresenceServer>>|undefined;
 const sockets:WebSocket[]=[];
 const h=raw.hall,steps=Array.from({length:h.stairSteps},(_,k)=>{const angle=h.stairStartAngle+(k+.5)*Math.PI*2/h.stairSteps;return [h.stairX+h.stairRadius*Math.cos(angle),(k+1)*h.stairRise,h.stairZ+h.stairRadius*Math.sin(angle)] as const;});
 const bridge=[h.bridgeStartX+h.bridgeLength*Math.cos(h.bridgeAngle),h.upperY,h.bridgeStartZ+h.bridgeLength*Math.sin(h.bridgeAngle)] as const;
 const routes=[raw.dormRoute,raw.tower.route,[[16,0,1] as const,[16,0,-2.75] as const,...steps,bridge,[18,h.upperY,-6] as const]];
 try{
  assert.ok(host.prepareFlightCollision());
  // Fixed reproduced boundary: nearest cm lies on the first 0.30m tread.
  const edge={east:-.0015645216946811175,north:27.178620932931814,height:750};
  const rounded={east:0,north:27.18,height:750};
  assert.equal(host.supportsStep(rounded,rounded),false);
  const corrected=originalSkyWireFoot(edge,support);
  assert.ok(corrected.original&&corrected.foot);
  assert.ok(host.supportsStep(corrected.foot,corrected.foot));
  const gate={east:0,north:36.75,height:763.8};
  assert.equal(host.supportsStep(gate,gate),false);
  assert.deepEqual(originalSkyWireFoot(gate,support),{original:true,foot:undefined});
  assert.deepEqual(originalSkyWireFoot(edge,new SupportIndex()),{original:false,foot:edge});
  server=await createPresenceServer({host:'127.0.0.1',port:0,now:()=>now,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{domainId:'sky',path:'/presence-sky'}],anonymousGuest:ledger,clientLedGuestMotion:true,mountedGuestMotion:{initialFoot:{east:223,north:180,height:12,yaw:0},supportsStep:(domain,a,b)=>domain==='sky'&&host.supportsStep(a,b)},connectionLog(){}});
  const origin='http://127.0.0.1:'+server.address().port,reports=[];
  for(let i=0;i<routes.length;i++){
   const route=routes[i]!,[e,y,z]=route[0]!,start={east:e,north:-z,height:750+y,yaw:0};
   const issued=await fetch(origin+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issued.status,204);
   const cookie=issued.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
   assert.ok(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'sky',revision:1,foot:start}));ledger.release(binding.principal,owner);
   const s=new WebSocket(origin.replace('http:','ws:')+'/presence',{headers:{cookie}});sockets.push(s);const frames:any[]=[];
   s.on('message',(b,bin)=>{if(!bin)frames.push(JSON.parse(b.toString()));});await once(s,'open');s.send(JSON.stringify({type:'join',name:'sky-route-'+i}));await wait(()=>frames.find(x=>x.type==='join'&&x.self));
   const sim=new LocalWalkSim(start,support);sim.setDomainId('sky');let sequence=0,accepted=0,walkFrames=0,metres=0,changedCells=0,maxAdjustment=0;
   async function sample(p:P,elapsed=100){now+=elapsed;const mark=frames.length,selected=originalSkyWireFoot(p,support);assert.ok(selected.original&&selected.foot,JSON.stringify({p,selected}));const naive=wire(p,0),chosen=wire({...selected.foot,yaw:p.yaw},0);if(!naive.equals(chosen))changedCells++;maxAdjustment=Math.max(maxAdjustment,Math.hypot(selected.foot.east-p.east,selected.foot.north-p.north,selected.foot.height-p.height));s.send(wire({...selected.foot,yaw:p.yaw},++sequence));const ack=await wait(()=>frames.slice(mark).find(x=>x.type==='world-domain-foot'||x.type==='world-domain-motion-status'),1500).catch(()=>{throw Error('sky no acknowledgement '+JSON.stringify({route:i,p,tail:frames.slice(-3)}));});assert.equal(ack.type,'world-domain-foot',JSON.stringify({route:i,p,ack}));assert.equal(ack.domain,'sky');assert.equal(ack.revision,1);assert.ok(Math.hypot(ack.foot.east-p.east,ack.foot.north-p.north,ack.foot.height-p.height)<.015);accepted++;}
   await sample(start);
   for(const [e,h,z] of [...route.slice(1),...route.slice(0,-1).reverse()]){
    const n=-z;let k=0;
    for(;k<3000;k++){
     const p=sim.pose,dx=e-p.east,dn=n-p.north,l=Math.hypot(dx,dn);if(l<.005)break;
     const m=Math.sqrt(Math.min(1,l/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{forward:dn/l*m,right:dx/l*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     walkFrames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);assert.equal(sim.blockedCount,0);
     if(walkFrames%6===0)await sample(q);
    }
    assert.ok(k<3000);assert.ok(Math.abs(sim.pose.height-(750+h))<.001);
   }
   await sample(sim.pose);assert.ok(Math.hypot(sim.pose.east-start.east,sim.pose.north-start.north)<.005);assert.equal(sim.pose.height,750);
   reports.push({route:['dorm','tower','hall'][i],walkFrames,metres,accepted,changedCells,maxAdjustment});
   s.close();await once(s,'close');
  }
  assert.equal(host.supportsStep({east:0,north:0,height:750},{east:0,north:0,height:750}),false);
  console.log('D_SKY_AUTHORITY_ROUTES '+JSON.stringify({reports,realOriginalNode:true,restoredSkyCheckpoints:true,browser:false,entryAndExit:false}));
 }finally{for(const s of sockets)s.terminate();await server?.close();release();host.dispose();ledger.close();await rm(dir,{recursive:true,force:true});}
});
