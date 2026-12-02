import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createAnonymousGuestLedger,guestCookieName} from '../../src/presence/anonymous-guest-ledger';
import {createWeiyangElevatorFileStore,createWeiyangElevatorJournal,type WeiyangElevatorReceipt} from '../../src/presence/weiyang-elevator-journal';
test('real guest CAS plus one shared car journal, before/after commit interruption, restart and expiry',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gd-car-journal-'));let now=10000;
 let ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
 let cookie='',owner={},id='',inject:'none'|'before'|'after'='none',failFinalize=false;
 const req={method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1'}} as unknown as IncomingMessage;
 const response={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(){return this;},end(){}} as unknown as ServerResponse;
 const request=()=>({headers:{cookie}} as IncomingMessage);
 const baseStore=createWeiyangElevatorFileStore(dir);
 function journal(){
  return createWeiyangElevatorJournal({store:{
   load:baseStore.load,save(row){if(failFinalize&&!row.pending){failFinalize=false;throw Error('simulated car finalize interruption');}baseStore.save(row);}
  },now:()=>now,checkpoint:id=>ledger.checkpointForPrincipal(id),
   commitGuest(id,source,target){
    if(inject==='before')throw Error('interrupted before guest CAS');
    const ok=ledger.commit(id,owner,source,target);
    if(inject==='after')throw Error('interrupted after guest CAS');return ok;
   }});
 }
 try{
  ledger.respond(req,response);assert.ok(cookie.startsWith(guestCookieName+'='));
  const bound=ledger.bind(request(),owner)!;id=bound.principal;
  const middle={east:256,north:256,height:0,yaw:0};
  const initial={domain:'weiyang-hub',revision:7,foot:middle};
  // isolated accepted-domain prerequisite; no production story or membership grant
  assert.ok(ledger.commit(id,owner,bound.checkpoint,{domain:'town',revision:1,foot:middle}));
  let c=ledger.checkpointForPrincipal(id)!;
  assert.ok(ledger.commit(id,owner,c,{...initial,revision:2}));
  let j=journal(),r=j.read();
  const depart=(to:'lower'|'middle'|'upper')=>{
   const c=ledger.checkpointForPrincipal(id)!;
   const next:WeiyangElevatorReceipt={revision:r.revision+1,deck:r.deck,trip:{from:r.deck,to,startedAt:now,rider:{id,domainRevision:c.revision,foot:c.foot!}}};
   assert.ok(j.commit(r,next,undefined,()=>true));r=j.read();
  };
  const exit=(height:number)=>{
   const c=ledger.checkpointForPrincipal(id)!;
   return j.commit(r,{revision:r.revision+1,deck:r.trip!.to},{id,domainRevision:c.revision,foot:{...c.foot!,height}},()=>true);
  };
  depart('lower');assert.equal(exit(-6),false);now+=5500;
  inject='before';assert.throws(()=>exit(-6),/before guest/);
  assert.ok(baseStore.load()?.pending);assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,0);
  // Re-open both authorities; exact source leaves the rider on the arrived car.
  ledger.close();ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
  owner={};assert.ok(ledger.bind(request(),owner));j=journal();r=j.read();assert.ok(r.trip?.rider);assert.equal(baseStore.load()?.pending,undefined);
  inject='after';assert.throws(()=>exit(-6),/after guest/);
  assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,-6);assert.ok(baseStore.load()?.pending);
  ledger.close();ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
  owner={};assert.ok(ledger.bind(request(),owner));inject='none';j=journal();r=j.read();assert.equal(r.deck,'lower');assert.equal(r.trip,undefined);
  assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,-6);
  depart('upper');now+=9500;failFinalize=true;assert.throws(()=>exit(6),/finalize interruption/);
  assert.equal(ledger.checkpointForPrincipal(id)?.foot?.height,6);assert.ok(baseStore.load()?.pending);
  j=journal();r=j.read();assert.equal(r.deck,'upper');assert.equal(r.trip,undefined);
  depart('middle');ledger.release(id,owner);
  now+=5500;assert.ok(j.read().trip,'valid offline visitor retains car');
  now+=31*24*60*60*1000;assert.equal(j.read().deck,'middle');assert.equal(j.read().trip,undefined);
 }finally{ledger.close();await rm(dir,{recursive:true,force:true});}
});
