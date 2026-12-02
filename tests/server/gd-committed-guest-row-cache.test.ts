import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createCommittedGuestRowCache} from '../../src/presence/committed-guest-row-cache';
import {loadGDLedgerCacheCandidate} from './gd-ledger-cache-candidate';
test('bounded committed-only cache never negative-caches failures or caller mutations',()=>{
 const c=createCommittedGuestRowCache<{value:number}>(2);let reads=0;
 const load=()=>{reads++;return {value:1};};
 assert.equal(c.read('a',load)?.value,1);assert.equal(c.read('a',load)?.value,1);assert.equal(reads,1);
 const x={value:2};c.publish('a',x);x.value=9;assert.equal(c.read('a',load)?.value,2);
 assert.equal(c.read('missing',()=>undefined),undefined);assert.equal(c.read('missing',()=>({value:5}))?.value,5);
 c.read('third',load);assert.equal(c.size(),2);
 assert.equal(c.read('a',load)?.value,1);assert.equal(reads,3);c.clear();assert.equal(c.size(),0);
});
test('real optimized ledger still checks owner, expected checkpoint, revocation, expiry and disk restart',async()=>{
 const candidate=await loadGDLedgerCacheCandidate(),dir=await mkdtemp(join(tmpdir(),'gd-cache-identity-'));
 let now=1000,ledger=candidate.createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now}),owner={},cookie='',status=0;
 function respond(url:string,old?:string){
  const req={method:'POST',url,headers:{'x-unwritten-guest':'1',...(old?{cookie:old}:{})}} as unknown as IncomingMessage;
  const res={setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(code:number){status=code;return this;},end(){}} as unknown as ServerResponse;
  ledger.respond(req,res);return status;
 }
 try{
  assert.equal(respond('/presence/guest'),204);const original=cookie,req={headers:{cookie}} as IncomingMessage;
  const b=ledger.bind(req,owner)!;assert.ok(b);
  const checkpoint={domain:'mountain',revision:1,foot:{east:1,north:2,height:3,yaw:0}};
  assert.equal(ledger.commit(b.principal,{},b.checkpoint,checkpoint),false);
  assert.ok(ledger.commit(b.principal,owner,b.checkpoint,checkpoint));
  assert.equal(ledger.commit(b.principal,owner,b.checkpoint,checkpoint),false);
  const copy=ledger.checkpointForPrincipal(b.principal)!;(copy.foot as {height:number}).height=99;
  assert.equal(ledger.checkpointForPrincipal(b.principal)?.foot?.height,3);
  assert.equal(respond('/presence/guest/revoke',original),409);
  ledger.close();ledger=candidate.createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});owner={};
  assert.deepEqual(ledger.bind(req,owner)?.checkpoint,checkpoint);
  ledger.release(b.principal,owner);assert.equal(respond('/presence/guest/revoke',original),204);
  assert.equal(ledger.bind(req,{}),undefined);assert.equal(ledger.checkpointForPrincipal(b.principal),undefined);
  assert.equal(respond('/presence/guest'),204);
  const second=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(second);
  now+=31*24*60*60*1000;
  assert.equal(ledger.principal(second.principal,owner),undefined);
  assert.equal(ledger.checkpointForPrincipal(second.principal),undefined);
 }finally{ledger.close();await candidate.dispose();await rm(dir,{recursive:true,force:true});}
});
