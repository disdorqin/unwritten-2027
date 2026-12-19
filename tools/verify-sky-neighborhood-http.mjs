#!/usr/bin/env node
// Verify the authored sky annex against an already-running isolated 4.0 host.
// This is an HTTP probe, not a build/deploy tool; it never changes the target.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [rawBase,mode]=process.argv.slice(2);
if(!rawBase||!['--enabled','--disabled'].includes(mode)){
 console.error('Usage: node tools/verify-sky-neighborhood-http.mjs <isolated-host-url> --enabled|--disabled');
 process.exit(2);
}
const base=new URL(rawBase);
if(!['http:','https:'].includes(base.protocol))throw Error('host URL must use http or https');
const root=resolve('assets-source/world-v4/sky');
const academy=JSON.parse(await readFile(resolve(root,'academy-full-v1/mount-pins-r1.json'),'utf8'));
const annex=JSON.parse(await readFile(resolve(root,'annex-neighbourhood-intake-v1/mount-pins-r1.json'),'utf8'));
const visuals=[],supports=[];
const active=new Set(academy.academy.visual.map(row=>row.assetId));
for(const row of academy.academy.visual)visuals.push({uri:row.uri,file:resolve('public',row.uri.slice(1)),bytes:row.bytes,sha:row.sha,mime:'model/gltf-binary'});
for(const row of academy.terrain)if(row.cell!=='0-0'){
 active.add(row.assetId);
 visuals.push({uri:row.v.uri,file:resolve('public',row.v.uri.slice(1)),bytes:row.v.bytes,sha:row.v.sha,mime:'model/gltf-binary'});
}
for(const row of academy.pins)if(active.has(row.id))supports.push({uri:'/models/world-v4/sky/academy-intake-v1/support/'+row.support.file,
 file:resolve(root,'academy-full-v1/compiled-support-r1',row.support.file),bytes:row.support.bytes,sha:row.support.sha256,mime:'application/json'});
for(const row of annex.assets){
 visuals.push({uri:row.visual.uri,file:resolve('public',row.visual.uri.slice(1)),bytes:row.visual.bytes,sha:row.visual.sha256,mime:'model/gltf-binary'});
 supports.push({uri:'/models/world-v4/sky/annex-neighbourhood-intake-v1/support/'+row.support.file,
  file:resolve(root,'annex-neighbourhood-intake-v1',row.support.file),bytes:row.support.bytes,sha:row.support.sha256,mime:'application/json'});
}
const all=[...visuals,...supports];
if(all.length!==154||new Set(all.map(row=>row.uri)).size!==154||visuals.length!==77||supports.length!==77)
 throw Error(`Unexpected sky-neighborhood closure: ${visuals.length} visual, ${supports.length} support`);
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const jsonResponse=await fetch(new URL('/__uw4/sky-neighborhood-ready',base),{cache:'no-store'});
if(!jsonResponse.ok)throw Error(`neighborhood status endpoint returned HTTP ${jsonResponse.status}`);
const status=await jsonResponse.json();
const enabled=status?.enabled===true;
if(enabled!==(mode==='--enabled'))throw Error(`expected enabled=${mode==='--enabled'}, got ${JSON.stringify(status)}`);

let ok=0,failed=[];
if(mode==='--enabled'){
 // Bound concurrent image I/O; GET bodies are hashed rather than trusting a
 // status, ETag, or Content-Length supplied by an intermediary.
 let next=0;
 await Promise.all(Array.from({length:4},async()=>{
  while(next<all.length){
   const row=all[next++];
   try{
    const local=await readFile(row.file);
    if(local.length!==row.bytes||sha(local)!==row.sha)throw Error('local candidate pin mismatch');
    const response=await fetch(new URL(row.uri,base),{cache:'no-store'});
    const body=Buffer.from(await response.arrayBuffer());
    if(response.status!==200||body.length!==row.bytes||response.headers.get('content-length')!==String(row.bytes)||
      response.headers.get('etag')!==`"${row.sha}"`||response.headers.get('content-type')!==row.mime||sha(body)!==row.sha)
     throw Error(`HTTP ${response.status}, bytes=${body.length}, length=${response.headers.get('content-length')}, etag=${response.headers.get('etag')}, type=${response.headers.get('content-type')}`);
    ok++;
   }catch(error){failed.push({uri:row.uri,error:String(error)});}
  }
 }));
}else{
 // The image can still expose public GLBs through ordinary model serving;
 // the feature-owned collision sidecars must remain gated and unavailable.
 for(const row of supports){
  try{
   const response=await fetch(new URL(row.uri,base),{method:'HEAD',cache:'no-store'});
   if(response.status!==404)throw Error(`expected gated sidecar 404, got ${response.status}`);
   ok++;
  }catch(error){failed.push({uri:row.uri,error:String(error)});}
 }
}
const expected=mode==='--enabled'?154:77;
console.log(JSON.stringify({mode,host:base.origin,status:status.enabled,visualRoutes:visuals.length,supportRoutes:supports.length,
 checked:ok,expected,failures:failed.length,details:failed.slice(0,12)},null,2));
if(ok!==expected||failed.length)process.exitCode=1;
