import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';

function guest(ledger:ReturnType<typeof createAnonymousGuestLedger>){
 let cookie='';
 const response={
  setHeader(name:string,value:string){if(name==='Set-Cookie')cookie=value.split(';')[0]!;},
  writeHead(status:number){assert.equal(status,204);return this;},
  end(){},
 };
 ledger.respond({headers:{'x-unwritten-guest':'1'},method:'POST',url:'/presence/guest'} as never,response as never);
 assert.ok(cookie);
 const request={headers:{cookie}} as never, owner={};
 const auth=ledger.bind(request,owner);
 assert.ok(auth);
 return {cookie,request,owner,id:auth.principal};
}

test('sky resident walk receipts are owner-bound, per-resident CAS bits and survive guest-ledger restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'f4-sky-walk-'));
 let resumeCookie='';
 let ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 try{
  const first=guest(ledger),second=guest(ledger);
  resumeCookie=first.cookie;
  assert.equal(ledger.skyWalkFor(first.owner,first.id),0);
  const sky={domain:'sky',revision:1,foot:{east:0,north:34.65,height:763.8,yaw:0}} as const;
  assert(ledger.commit(first.id,first.owner,ledger.checkpointForPrincipal(first.id)!,sky));
  let prior=ledger.checkpointForPrincipal(first.id)!;
  for(const [bit,foot] of [[1,{east:-31,north:-19,height:750,yaw:0}],[2,{east:-20,north:12,height:750,yaw:0}],[4,{east:18,north:-17,height:750,yaw:0}]] as const){
   const next={...prior,foot};
   assert.equal(ledger.commitSkyWalk(first.owner,first.id,prior,foot,bit),true);
   prior=next;
  }
  assert.equal(ledger.skyWalkFor(first.owner,first.id),7);
  assert.equal(ledger.commitSkyWalk(first.owner,first.id,prior,prior.foot!,1),false,'a resident visit cannot be replayed');
  assert.equal(ledger.commitSkyWalk({},first.id,prior,prior.foot!,2),false,'another connection cannot commit this principal');
  assert.equal(ledger.skyWalkFor(second.owner,second.id),0,'another visitor starts with an independent mask');
  ledger.release(first.id,first.owner);
  ledger.release(second.id,second.owner);
 }finally{ledger.close();}

 ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 try{
  const req={headers:{cookie:resumeCookie}} as never,owner={};
  const auth=ledger.bind(req,owner);
  assert(auth);
  assert.equal(ledger.skyWalkFor(owner,auth.principal),7);
  assert.equal(ledger.checkpointForPrincipal(auth.principal)?.foot?.east,18);
  assert.equal(ledger.commitSkyWalk(owner,auth.principal,{domain:'town',revision:0},{east:0,north:0,height:0,yaw:0},1),false,'non-sky checkpoints cannot earn resident visits');
  ledger.release(auth.principal,owner);
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});
