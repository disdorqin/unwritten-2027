import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {sendPinnedAssetRange} from '../src/server/pinned-asset-range';

test('life-band pin resumes from the last received byte, with unchanged representation',async t=>{
 const bytes=await readFile('public/models/world-v4/weiyang/original-rooms-v1/life-band.glb');
 const sha=createHash('sha256').update(bytes).digest('hex'),etag='"'+sha+'"';
 assert.equal(sha,'4078146f9cf241bd91013ffbfe0cb63c35cd0b7212de4bafb56d7cc4340517ae');
 const server=createServer((q,r)=>sendPinnedAssetRange(q,r,bytes,sha,{'content-type':'model/gltf-binary','cache-control':'no-cache'}));
 t.after(()=>new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve())));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const endpoint='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const full=await fetch(endpoint);assert.equal(full.status,200);assert.equal(full.headers.get('etag'),etag);
 const first=Buffer.from(await full.arrayBuffer());assert.deepEqual(first,bytes);
 const offset=6042758;
 const resumed=await fetch(endpoint,{headers:{range:`bytes=${offset}-`,'if-range':etag}});
 assert.equal(resumed.status,206);assert.equal(resumed.headers.get('content-range'),`bytes ${offset}-${bytes.length-1}/${bytes.length}`);
 assert.equal(resumed.headers.get('accept-ranges'),'bytes');
 assert.deepEqual(Buffer.concat([first.subarray(0,offset),Buffer.from(await resumed.arrayBuffer())]),bytes);
 const suffix=await fetch(endpoint,{headers:{range:'bytes=-1024'}});
 assert.equal(suffix.status,206);assert.deepEqual(Buffer.from(await suffix.arrayBuffer()),bytes.subarray(-1024));
 const missing=await fetch(endpoint,{headers:{range:`bytes=${bytes.length}-`}});
 assert.equal(missing.status,416);assert.equal(missing.headers.get('content-range'),'bytes */'+bytes.length);
 const stale=await fetch(endpoint,{headers:{range:'bytes=4-9','if-range':'"old"'}});
 assert.equal(stale.status,200);assert.deepEqual(Buffer.from(await stale.arrayBuffer()),bytes);
 const head=await fetch(endpoint,{method:'HEAD',headers:{range:'bytes=0-9'}});
 assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),bytes.length);assert.equal((await head.arrayBuffer()).byteLength,0);
});

import {fetchResumableVisual} from '../src/client/engine/assets/resume-pinned-visual';
test('interrupted transfer requests only missing pinned bytes',async ()=>{
 const original=Buffer.from('0123456789'),tag='"pinned"',requests:(string|null)[]=[];
 const abort=new AbortController();
 const fake:typeof fetch=async(_url,options)=>{
  const h=new Headers(options?.headers),range=h.get('range');requests.push(range);
  if(requests.length===1){
   let sent=false;
   return new Response(new ReadableStream({
    pull(c){if(!sent){sent=true;c.enqueue(Uint8Array.from(original.subarray(0,6)));}else c.error(new Error('connection lost'));}
   }),{headers:{etag:tag}});
  }
  assert.equal(h.get('if-range'),tag);
  return new Response(Uint8Array.from(original.subarray(6)),{status:206,headers:{etag:tag,'content-range':'bytes 6-9/10'}});
 };
 assert.deepEqual(Buffer.from(await fetchResumableVisual('/model',original.length,abort.signal,fake)),original);
 assert.deepEqual(requests,[null,'bytes=6-']);
});
test('resume rejects a wrong range and safely restarts when the server returns 200',async ()=>{
 const original=new Uint8Array([2,3,4,5]),signal=new AbortController().signal;
 for(const full of [false,true]){
  let count=0;
  const fake:typeof fetch=async()=>{
   if(++count===1)return new Response(original.subarray(0,2));
   return full?new Response(original):new Response(original.subarray(1),{status:206,headers:{'content-range':'bytes 1-3/4'}});
  };
  const result=fetchResumableVisual('/model',4,signal,fake);
  if(full)assert.deepEqual(new Uint8Array(await result),original);else await assert.rejects(result,/invalid pinned visual resume/);
  assert.equal(count,2);
 }
});
test('abort and overlong responses do not retry',async ()=>{
 const abort=new AbortController();abort.abort();let requests=0;
 const fake:typeof fetch=async()=>{requests++;return new Response(new Uint8Array(5));};
 await assert.rejects(fetchResumableVisual('/model',4,abort.signal,fake),{name:'AbortError'});
 await assert.rejects(fetchResumableVisual('/model',4,new AbortController().signal,fake),/exceeds expected size/);
 assert.equal(requests,1);
});
