// Run in the patched candidate, not against an unpatched production ledger.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createAnonymousGuestLedger as create} from '../../src/presence/anonymous-guest-ledger.ts';
const dir=mkdtempSync(join(tmpdir(),'f4-dialogue-'));let l=create(dir,{secureCookie:false});
try{
 let cookie;const res={setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0];},writeHead(n){assert.equal(n,204);return this;},end(){}};
 l.respond({headers:{'x-unwritten-guest':'1'},method:'POST',url:'/presence/guest'},res);
 const req={headers:{cookie}},a={},b={},auth=l.bind(req,a),id=auth.principal;
 assert.equal(l.skyDreamFor(a,id),0);assert.equal(l.commitSkyDream(a,id,0,1,()=>true),false);
 assert(l.commit(id,a,auth.checkpoint,{domain:'sky',revision:1,foot:{east:0,north:0,height:750,yaw:0}}));
 assert.equal(l.commitSkyDream(a,id,0,7,()=>true),false);
 for(const [before,after] of [[0,2],[2,3],[3,7],[7,15]])assert(l.commitSkyDream(a,id,before,after,()=>true));
 assert.equal(l.skyDreamFor(b,id),undefined);l.release(id,a);l.close();l=create(dir,{secureCookie:false});
 assert.equal(l.bind(req,b).principal,id);assert.equal(l.skyDreamFor(b,id),15);assert.equal(l.skyDreamFor(a,id),undefined);
 console.log('original guest cookie and four CAS steps survive ledger close/reopen; stranger and jump rejected');
}finally{l.close();rmSync(dir,{recursive:true,force:true});}
