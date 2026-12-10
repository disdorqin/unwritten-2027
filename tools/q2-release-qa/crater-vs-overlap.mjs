import {createServer} from 'node:http';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
import {SidecarReadAhead} from '../../src/client/engine/assets/sidecar-read-ahead.ts';
const [source,publicDir]=process.argv.slice(2),{DomainLoader}=await import(pathToFileURL(path.resolve(source,'src/client/engine/world/domain-loader.ts')).href);
const {resources}=JSON.parse(fs.readFileSync(path.join(publicDir,'models/world-v4/legacy/c/crater-r1/envelope.json')));
const [v,s]=['q1-crater.0.0.lod0.glb','/0.0.collision.json'].map(end=>resources.find(r=>r.uri.endsWith(end)));
const files=new Map([v,s].map(r=>{const b=fs.readFileSync(path.join(publicDir,r.uri));assert.equal(b.length,r.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),r.sha256);return [r.uri,b]}));
let latency=0,requests=0;const server=createServer((req,res)=>{requests++;const b=files.get(new URL(req.url,'http://localhost').pathname);res.setHeader('Cache-Control','no-store');const send=()=>res.end(b);if(latency)setTimeout(send,latency);else send()});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,read=async(uri,signal)=>{const r=await fetch(origin+uri,{signal});assert.equal(r.status,200);return r.arrayBuffer()};
const make=()=>Object.assign(Object.create(DomainLoader.prototype),{deps:{fetchSidecarBytes:(uri,_base,signal)=>read(uri,signal)},sReadAhead:new SidecarReadAhead()});
try{const distributions=[];for(latency of [0,15]){const arms=[[],[]];for(let run=0;run<5;run++)for(const a of [0,1,1,0]){const l=make(),sig=new AbortController().signal,now=performance.now(),count=requests,vis=read(v.uri,sig);const release=a?l.sReadAhead.begin('pin',sig,x=>read(s.uri,x)):undefined;
 const vb=await vis;assert.equal(await crypto.subtle.digest('SHA-256',vb).then(x=>Buffer.from(x).toString('hex')),v.sha256);
 const raw=await l.fetchVerifiedSidecar({uri:s.uri,sha256:s.sha256,byteLength:s.bytes},'',sig,'pin');assert.ok(raw.assetId);release?.();assert.equal(requests-count,2);arms[a].push(+(performance.now()-now).toFixed(2))}
distributions.push({rttAddedMs:latency,serial:arms[0],overlap:arms[1]})}
console.log(JSON.stringify({scope:'same fixed crater center V/S HTTP microbenchmark, native Node; no GPU, browser scene or FPS. Added latency is simulated server delay per response.',pins:[v,s],distributions},null,2))}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
