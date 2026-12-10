import assert from 'node:assert/strict';import path from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
import {SidecarReadAhead} from '../../src/client/engine/assets/sidecar-read-ahead.ts';
const {DomainLoader}=await import(pathToFileURL(path.resolve(process.argv[2],'src/client/engine/world/domain-loader.ts')).href);
const bytes=Buffer.from(JSON.stringify({schemaVersion:1,assetId:'x',floors:[],colliders:[]})),pin={uri:'/x.json',byteLength:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
const body=x=>new Uint8Array(x).buffer, owner=new AbortController(), l=Object.assign(Object.create(DomainLoader.prototype),{sReadAhead:new SidecarReadAhead(),deps:{fetchSidecarBytes:()=>{throw Error('duplicate transport')}}});
for(const scenario of ['404','bad-length','bad-hash','valid']){
 let n=0;const r=l.sReadAhead.begin('x',owner.signal,async()=>{n++;if(scenario==='404')throw Error('HTTP 404');return body(scenario==='bad-length'?[]:scenario==='bad-hash'?Buffer.alloc(bytes.length):bytes)});
 const task=l.fetchVerifiedSidecar(pin,'',owner.signal,'x');if(scenario==='valid')assert.equal((await task).assetId,'x');else await assert.rejects(task,scenario==='404'?/404/:scenario==='bad-hash'?/content hash mismatch/:/byte length mismatch/);assert.equal(n,1);r();
}
const c=new AbortController();l.sReadAhead.begin('x',c.signal,async()=>body(bytes));const t=l.fetchVerifiedSidecar(pin,'',c.signal,'x');c.abort();await assert.rejects(t,{name:'AbortError'});console.log('PASS: 404, length, SHA, retry, single read and abort on actual candidate validator');
