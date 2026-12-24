import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:http';
import type {IncomingMessage} from 'node:http';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {readScopedApertureSource} from '../../src/server/c-scoped-aperture-readiness';
import type {CScopedEntryReceipt} from '../../src/presence/c-scoped-aperture-admission';
test('isolated durable C receipt and checkpoint use one CAS, expired disconnected guest remains occupancy',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'c-scoped-ledger-')),source=readScopedApertureSource(resolve('public/models'),'river');
 let time=1798106400000,ledger=createAnonymousGuestLedger(dir,{secureCookie:true,previewCookie:true,now:()=>time});
 const server=createServer((req,res)=>ledger.respond(req,res));
 try{
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const addr=server.address();assert(addr&&typeof addr!=='string');
  const response=await fetch('http://127.0.0.1:'+addr.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
  const req={headers:{cookie}} as IncomingMessage,owner={},b=ledger.bind(req,owner)!;
  const cp={domain:source.domainId,revision:1,foot:{...source.oldSafeFoot,yaw:0}};
  assert(ledger.commit(b.principal,owner,b.checkpoint,cp));
  const receipt:CScopedEntryReceipt={schemaVersion:1,group:source.group,principalId:b.principal,domainId:source.domainId,domainRevision:1,generation:1,envelopeSha256:source.envelopeSha256,registrySha256:source.registrySha256,sourceRevisionSha256:source.sourceRevisionSha256,newOwnerHash:source.newOwnerHash,enteredAt:time};
  assert(!ledger.commitScopedEntry(b.principal,{},cp,undefined,receipt,()=>true));
  assert(!ledger.commitScopedEntry(b.principal,owner,cp,undefined,receipt,()=>false));
  assert(ledger.commitScopedEntry(b.principal,owner,cp,undefined,receipt,()=>true));
  assert(!ledger.commit(b.principal,owner,cp,{...cp,revision:2}));
  const moved={...cp,foot:{...cp.foot,east:cp.foot.east+.1}};
  assert(!ledger.commitScopedStep(b.principal,owner,cp,moved,receipt,()=>false));
  assert(ledger.commitScopedStep(b.principal,owner,cp,moved,receipt,()=>true));
  ledger.release(b.principal,owner);ledger.close();
  ledger=createAnonymousGuestLedger(dir,{secureCookie:true,previewCookie:true,now:()=>time});
  const owner2={},bound=ledger.bind(req,owner2)!;assert.deepEqual(bound.checkpoint,moved);
  assert.deepEqual(ledger.scopedEntryFor(b.principal,owner2),receipt);
  assert(!ledger.commitScopedEntry(b.principal,owner2,moved,receipt,undefined,()=>false));
  ledger.release(b.principal,owner2);time+=31*24*60*60*1000;
  assert(!ledger.bind(req,{}));assert.deepEqual(ledger.durableScopedEntries(),[receipt]);
 }finally{server.close();ledger.close();rmSync(dir,{recursive:true,force:true});}
});
