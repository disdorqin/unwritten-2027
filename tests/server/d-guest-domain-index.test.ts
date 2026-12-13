import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';

test('durable domain contacts reflect commits, offline guests, revocation, expiry and restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'uw-domain-index-'));
 let now=1000,ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
 const owner={},foot={east:1,north:2,height:3,yaw:0};
 let cookie='',status=0;
 function respond(url:string,old?:string){
  ledger.respond({method:'POST',url,headers:{'x-unwritten-guest':'1',...(old?{cookie:old}:{})}} as unknown as IncomingMessage,
   {setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]!;},writeHead(n:number){status=n;return this;},end(){}} as unknown as ServerResponse);
  assert.equal(status,204);
 }
 try{
  assert.deepEqual(ledger.contactsForDomain('weiyang-hub'),[]);
  respond('/presence/guest');const firstCookie=cookie,req={headers:{cookie}} as IncomingMessage;
  const b=ledger.bind(req,owner)!;
  const first={domain:'weiyang-hub',revision:1,foot};
  assert(ledger.commit(b.principal,owner,b.checkpoint,first));
  assert.deepEqual(ledger.contactsForDomain('weiyang-hub'),[{principalId:b.principal,domainId:'weiyang-hub',foot}]);
  const copy=ledger.contactsForDomain('weiyang-hub');(copy[0]!.foot as {east:number}).east=99;
  assert.equal(ledger.contactsForDomain('weiyang-hub')[0]?.foot.east,1);
  const moved={...first,foot:{...foot,height:9}};
  assert(ledger.commit(b.principal,owner,first,moved));
  ledger.release(b.principal,owner);
  assert.equal(ledger.contactsForDomain('weiyang-hub')[0]?.foot.height,9);
  ledger.close();ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
  assert.equal(ledger.contactsForDomain('weiyang-hub')[0]?.foot.height,9);
  const restored=ledger.bind(req,owner)!;
  const sky={domain:'sky',revision:2,foot};
  assert(ledger.commit(b.principal,owner,restored.checkpoint,sky));
  assert.deepEqual(ledger.contactsForDomain('weiyang-hub'),[]);
  assert.deepEqual([...ledger.acceptedDomains()],['sky']);
  ledger.release(b.principal,owner);respond('/presence/guest/revoke',firstCookie);
  assert.deepEqual(ledger.contactsForDomain('sky'),[]);
  respond('/presence/guest');const second=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;
  assert(ledger.commit(second.principal,owner,second.checkpoint,first));
  now+=31*24*60*60*1000;
  assert.deepEqual(ledger.contactsForDomain('weiyang-hub'),[]);
  assert.deepEqual([...ledger.acceptedDomains()],[]);
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});

test('occupancy query benchmark: 512 persisted visitors, four on the ship, 100 identical reads',()=>{
 const dir=mkdtempSync(join(tmpdir(),'uw-domain-index-bench-'));
 const now=1000,foot={east:1,north:2,height:3,yaw:0};
 for(let i=0;i<512;i++){
  const principal=i.toString(16).padStart(32,'0'),hash=i.toString(16).padStart(64,'0');
  writeFileSync(join(dir,hash+'.json'),JSON.stringify({version:1,principal,expiresAt:now+10000,revoked:false,checkpoint:{domain:i<4?'weiyang-hub':'town',revision:1,foot}}));
 }
 const ledger=createAnonymousGuestLedger(dir,{secureCookie:false,now:()=>now});
 try{
  const cold=performance.now();assert.equal(ledger.contactsForDomain('weiyang-hub').length,4);
  const coldMs=performance.now()-cold, samples:number[]=[];
  for(let i=0;i<100;i++){const t=performance.now();assert.equal(ledger.contactsForDomain('weiyang-hub').length,4);samples.push(performance.now()-t);}
  samples.sort((a,b)=>a-b);
  console.log('D_OCCUPANCY_BENCH '+JSON.stringify({rows:512,contacts:4,reads:100,coldMs,p50:samples[50],p95:samples[95],total:samples.reduce((a,b)=>a+b,0)}));
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});
