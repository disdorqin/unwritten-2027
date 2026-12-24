import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createAnonymousGuestLedger,guestCookieName,previewGuestCookieName} from '../../src/presence/anonymous-guest-ledger';

type Ledger=ReturnType<typeof createAnonymousGuestLedger>;
function issue(ledger:Ledger,cookie='',origin='https://preview.invalid'){
 let status=0,setCookie='';
 ledger.respond({method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1',host:'preview.invalid',origin,cookie}} as unknown as IncomingMessage,
  {setHeader(name:string,value:string){if(name==='Set-Cookie')setCookie=value;},writeHead(code:number){status=code;return this;},end(){}} as unknown as ServerResponse);
 return {status,setCookie,credential:setCookie.split(';')[0]!};
}
test('preview uses secure isolated credential; same-ledger HTTPS migration retains the accepted guest',()=>{
 const oldDir=mkdtempSync(join(tmpdir(),'uw4-old-test-')),previewDir=mkdtempSync(join(tmpdir(),'uw4-preview-test-'));
 let old=createAnonymousGuestLedger(oldDir,{secureCookie:true}),preview=createAnonymousGuestLedger(previewDir,{secureCookie:true});
 try{
  assert.throws(()=>createAnonymousGuestLedger(previewDir,{secureCookie:false,previewCookie:true}),/requires HTTPS/);
  const formal=issue(old),beta=issue(preview);
  assert.equal(formal.status,204);assert.equal(beta.status,204);assert(formal.credential.startsWith(guestCookieName+'='));
  const owner={},bind=preview.bind({headers:{cookie:beta.credential}} as IncomingMessage,owner)!;
  const next={domain:'town',revision:1,foot:{east:2,north:5,height:3,yaw:0}};
  assert(preview.commit(bind.principal,owner,bind.checkpoint,next));preview.release(bind.principal,owner);
  preview.close();preview=createAnonymousGuestLedger(previewDir,{secureCookie:true,previewCookie:true});
  assert.equal(preview.bind({headers:{cookie:beta.credential}} as IncomingMessage,{}),undefined,'legacy bearer is not preview WS/POLL authorization');
  const migrated=issue(preview,beta.credential);assert.equal(migrated.status,204);
  assert(migrated.credential.startsWith(previewGuestCookieName+'='));assert.match(migrated.setCookie,/; Secure$/);
  assert.equal(migrated.credential.split('=')[1],beta.credential.split('=')[1]);
  const restored=preview.bind({headers:{cookie:migrated.credential}} as IncomingMessage,owner)!;
  assert.equal(restored.principal,bind.principal);assert.deepEqual(restored.checkpoint,next);
  preview.release(restored.principal,owner);
  const distinct=issue(preview,formal.credential);
  assert.notEqual(distinct.credential.split('=')[1],formal.credential.split('=')[1],'different formal ledger is never migrated');
  assert.equal(old.bind({headers:{cookie:distinct.credential}} as IncomingMessage,{}),undefined);
 }finally{old.close();preview.close();rmSync(oldDir,{recursive:true,force:true});rmSync(previewDir,{recursive:true,force:true});}
});
