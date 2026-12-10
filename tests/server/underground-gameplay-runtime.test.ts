import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createAnonymousGuestLedger } from '../../src/presence/anonymous-guest-ledger.js';
import { createPresenceServer } from '../../src/presence/server.js';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { RECORD_BYTES } from '../../src/presence/protocol.js';
import { createUndergroundGameplayRuntime } from '../../src/presence/underground-gameplay-runtime.js';
import { createUndergroundInventoryStore } from '../../src/presence/underground-inventory-store.js';
import type { UndergroundMiningState } from '../../src/presence/underground-mining.js';
import type { UndergroundMiningPoint } from '../../src/shared/underground-mining.js';
import type { UndergroundCampPickaxeResult } from '../../src/shared/underground-camp-pickaxe.js';

const layer='underground/mine', target:UndergroundMiningPoint={layer,east:-178,north:72,height:-90};
const ore=[{marker:{id:'qb-vein',position:[target.east,target.north,target.height] as const,mineral:'stardust' as const,amount:2,depth:-90 as const,
  region:'test-fixture',grade:'scatter' as const},layer,coreAt:{...target,east:-174},surface:'crystal' as const,strikes:3 as const}];
async function eventually<T>(read:()=>T|undefined,timeout=2500):Promise<T>{const end=Date.now()+timeout;while(Date.now()<end){const v=read();if(v!==undefined)return v;await delay(10);}throw Error('timed out waiting for underground gameplay state');}
function pose(point:UndergroundMiningPoint,seq:number){const domain=defaultPresenceWorldDomains.find(x=>x.id===layer)!;const p=worldFootToPresenceLocal(domain,point);assert.ok(p);const b=Buffer.alloc(RECORD_BYTES);
 b.writeUInt16LE(Math.round(p.east*100),2);b.writeUInt16LE(Math.round(p.north*100),4);b.writeUInt16LE(Math.round(p.height*100),6);b.writeUInt16LE(seq&0xffff,10);return b;}

test('the original pickaxe and ore authorities execute only through one authenticated Presence WebSocket', {timeout:15000}, async t=>{
 const root=await mkdtemp(join(tmpdir(),'unwritten-underground-gameplay-'));
 const ledger=createAnonymousGuestLedger(root,{secureCookie:false});
 const inventory=createUndergroundInventoryStore(root);
 let miningState:UndergroundMiningState|undefined,now=Date.now();
 const snowballSites=Array.from({length:6},(_,i)=>({id:`mine1/snow/90-A-0${i+1}`,at:{...target,east:target.east+i*.1}}));
 const collectedSnowballs=new Set<string>();
 const host={ores:ore,openings:[],pickaxeSite:{domainId:layer,east:target.east,north:target.north,height:target.height},now:()=>now,
  strikeDelayMs:()=>100,
  readInventory:inventory.inventory,
  acceptMining(context:any,sequence:number,intent:any){
   const bag=inventory.inventory(context.principalId);if(!bag?.pickaxe||intent.operation!=='strike'||intent.targetId!=='qb-vein')return;
   // The fixture's server sight test is deliberately independent of client-provided feet/held/ray fields.
   if(Math.hypot(context.foot.east-target.east,context.foot.north-target.north,context.foot.height-target.height)>1.2)return;
   return {sequence,action:'strike' as const,targetId:'qb-vein',feet:{layer,east:context.foot.east,north:context.foot.north,height:context.foot.height},active:true,held:'pickaxe' as const};
  },
  hasPickaxeSight(context:any){return context.domainId===layer&&Math.hypot(context.foot.east-target.east,context.foot.north-target.north)<=1.15&&Math.abs(context.foot.height-target.height)<=.35;},
  hasMineArrival(_id:string,context:any){return context.domainId===layer;},
  commitMiningAndInventory(id:string,next:UndergroundMiningState,reward?:{kind:'fragment'|'core';mineral:string;amount:number}){
   if(!inventory.commitMiningAndInventory(id,next,reward))return false;
   miningState=structuredClone(next);return true;
  },
  async grantPickaxeOnce(id:string,_pickup:unknown):Promise<UndergroundCampPickaxeResult>{return inventory.grantPickaxeOnce(id);},
  snowballSites,
  supportsSnowballPickup(context:any,site:any){return context.domainId===layer&&Math.hypot(context.foot.east-site.at.east,context.foot.north-site.at.north)<1;},
  async collectSnowballOnce(id:string,siteId:string){const key=id+'/'+siteId;if(collectedSnowballs.has(key))return'already-collected' as const;collectedSnowballs.add(key);return'granted' as const;},
  readSnowballCount(id:string){return [...collectedSnowballs].filter(k=>k.startsWith(id+'/')).length;},
  initialMiningState:miningState,
 };
 const gameplay=createUndergroundGameplayRuntime(host);
 let inTransit=false;
 const runtime={...gameplay.runtime,blocksMotion:()=>inTransit};
 const server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
 worldDomainEndpoints:[{domainId:'underground/mine-2',path:'/presence-mine-2'}],
  anonymousGuest:ledger,undergroundRuntime:runtime,
  authorizeInitialWorldDomain:domain=>domain===layer,
  mountedGuestMotion:{initialFoot:{east:target.east,north:target.north,height:target.height,yaw:0},supportsStep:()=>true},
  connectionLog(){},wallNow:()=>now});
 let socket:WebSocket|undefined;
 t.after(async()=>{socket?.terminate();await server.close();ledger.close();await rm(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${server.address().port}`;const issue=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);
 const cookie=issue.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as IncomingMessage,owner);assert.ok(binding);
 assert.equal(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:layer,revision:1,foot:{...target,yaw:0}}),true);
 ledger.release(binding.principal,owner);
 const frames:any[]=[];socket=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie}});socket.on('message',(data,binary)=>{if(!binary)frames.push(JSON.parse(data.toString()));});await once(socket,'open');
 socket.send(JSON.stringify({type:'join',name:'qb-gameplay'}));await eventually(()=>frames.find(x=>x.type==='join'&&x.self));
 let wireSeq=0,actionSeq=0;const sendPose=async()=>{const from=frames.length;socket!.send(pose(target,++wireSeq));await eventually(()=>frames.slice(from).find(x=>x.type==='world-domain-foot'));};
 const sendAction=async(intent:Record<string,unknown>)=>{const v=frames.filter(x=>x.kind==='underground-runtime').at(-1)?.state?.version??0;
  socket!.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:++actionSeq,intent}));
  return eventually(()=>frames.filter(x=>x.kind==='underground-runtime').map(x=>x.state).find(s=>s.version>v));};
 await sendPose();const offer=await eventually(()=>frames.find(x=>x.kind==='underground-runtime'&&x.state?.pickaxeOffer)?.state);
 assert.deepEqual(offer.pickaxeOffer,{east:target.east,north:target.north,height:target.height});assert.equal(offer.held,null);
 const picked=await sendAction({action:'pickaxe',operation:'claim',siteId:'mine-camp-old-pickaxe'});assert.equal(picked.held,'pickaxe');assert.equal(picked.pickaxe.claimed,true);assert.equal(picked.pickaxeOffer,undefined);
 assert.equal(inventory.inventory(binding.principal)?.pickaxe,true);
 await sendAction({action:'pickaxe',operation:'claim',siteId:'mine-camp-old-pickaxe'});assert.equal(inventory.inventory(binding.principal)?.pickaxe,true);
 await sendAction({action:'snow-combat',operation:'gather',siteId:'mine1/snow/90-A-01',count:999});
 const gathered=await sendAction({action:'snow-combat',operation:'gather',siteId:'mine1/snow/90-A-01',count:999});assert.equal(gathered.snowCombat.ammo,1);
 assert.equal(collectedSnowballs.size,1,'one real registered snowball site grants at most one durable receipt');
 inTransit=true;
 socket.send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:1,sequence:++actionSeq,intent:{action:'snow-combat',operation:'gather',siteId:'mine1/snow/90-A-02'}}));
 await delay(100);assert.equal(collectedSnowballs.size,1,'transport blocks inventory actions even at a previously accepted foot');
 inTransit=false;
 // Claims embedded in a mining message (position, held slot, reward) are ignored; the host derives all three.
 await sendAction({action:'mining',operation:'strike',targetId:'qb-vein',feet:{east:999,north:999,height:0},held:'other',reward:{mineral:'moonstone',amount:999}});
 assert.equal(inventory.inventory(binding.principal)?.fragments.stardust,1);assert.deepEqual(inventory.inventory(binding.principal)?.cores,{});
 now+=101;await sendAction({action:'mining',operation:'strike',targetId:'qb-vein'});now+=101;await sendAction({action:'mining',operation:'strike',targetId:'qb-vein'});
 assert.equal(inventory.inventory(binding.principal)?.fragments.stardust,3);
 assert.equal(gameplay.snapshot().cores.length,1);assert.equal(gameplay.snapshot().deposits[0]?.hits,3);
 // Unknown targets and unsupported operations never become inventory rewards.
 await sendAction({action:'mining',operation:'pickup',targetId:'not-a-core'});await sendAction({action:'mining',operation:'strike',targetId:'other-wall'});
 assert.equal(inventory.inventory(binding.principal)?.fragments.stardust,3);
 const restored=createUndergroundInventoryStore(root);
 assert.equal(restored.inventory(binding.principal)?.fragments.stardust,3);
 assert.equal(restored.inventory(binding.principal)?.pickaxe,true);
 assert.deepEqual(restored.mining(),gameplay.snapshot());
});
