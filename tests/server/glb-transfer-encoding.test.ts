import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer,request} from 'node:http';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {gunzipSync} from 'node:zlib';
import {glbTransferGzip,staticTransferGzip,sendStaticGlbOrIdentity} from '../../src/server/glb-transfer-encoding.ts';
test('GLB gzip is explicitly negotiated, no double compression or mutable cache change',()=>{
 const p='/vertical-slice/runtime/Scene_tavern-local.glb',n=16371592;
 assert(glbTransferGzip(p,n,'br, gzip'));
 assert(glbTransferGzip(p,n,'*;q=0.4'));
 assert(!glbTransferGzip(p,n,'gzip;q=0, *;q=1'));
 assert(!glbTransferGzip(p,n,'gzip;q=invalid'));
 assert(!glbTransferGzip('/presence',n,'gzip'));
 assert(!glbTransferGzip(p,100,'gzip'));
 assert(!glbTransferGzip(p,n,undefined));
});
test('content-hashed client bundles negotiate lossless gzip while non-app and small files stay identity',()=>{
 const p='/assets/v4-slice-DBRuK6Y-.js';
 assert(staticTransferGzip(p,3_004_150,'br, gzip'));
 assert(!staticTransferGzip(p,3_004_150,'gzip;q=0'));
 assert(!staticTransferGzip('/presence',3_004_150,'gzip'));
 assert(!staticTransferGzip('/assets/tiny.js',1024,'gzip'));
});
test('actual original tavern GLB transfer negotiates, round-trips byte-identically and HEAD has no body',async()=>{
 const p='/vertical-slice/runtime/Scene_tavern-local.glb';
 const source=readFileSync('assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb');
 let opens=0;
 const s=createServer((req,res)=>{void sendStaticGlbOrIdentity(req,res,p,source.length,'model/gltf-binary','no-cache',()=>{opens++;return Readable.from([source]);}).catch(()=>res.destroy());});
 await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));
 try{
  const port=(s.address() as {port:number}).port;
  const fetchRaw=(method:string,accept:string)=>new Promise<{status:number|undefined;headers:import('node:http').IncomingHttpHeaders;bytes:Buffer}>((resolve,reject)=>{
   const q=request({hostname:'127.0.0.1',port,path:p,method,headers:{'Accept-Encoding':accept}},r=>{const chunks:Buffer[]=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,bytes:Buffer.concat(chunks)}));r.on('error',reject);});q.on('error',reject);q.end();
  });
  const a=await fetchRaw('GET','gzip');
  assert.equal(a.status,200);assert.equal(a.headers['content-encoding'],'gzip');assert.equal(a.headers.vary,'Accept-Encoding');assert.equal(a.headers['cache-control'],'no-cache');
  assert.deepEqual(gunzipSync(a.bytes),source);assert(a.bytes.length<source.length/4);
  const b=await fetchRaw('GET','gzip;q=0');
  assert.equal(b.headers['content-encoding'],undefined);assert.equal(Number(b.headers['content-length']),source.length);assert.deepEqual(b.bytes,source);
  const h=await fetchRaw('HEAD','gzip');
  assert.equal(h.headers['content-encoding'],'gzip');assert.equal(h.bytes.length,0);assert.equal(opens,2);
  console.log('TAVERN_WIRE_GZIP '+JSON.stringify({raw:source.length,gzip:a.bytes.length}));
 }finally{await new Promise<void>((r,j)=>s.close(e=>e?j(e):r()));}
});
test('hashed JavaScript static transfer is gzip-negotiated and byte-exact',async()=>{
 const p='/assets/v4-slice-DBRuK6Y-.js',source=Buffer.from('const boot = "original town";\n'.repeat(20_000));
 const s=createServer((req,res)=>{void sendStaticGlbOrIdentity(req,res,p,source.length,'text/javascript','public, max-age=31536000, immutable',()=>Readable.from([source])).catch(()=>res.destroy());});
 await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));
 try{
  const port=(s.address() as {port:number}).port;
  const fetchRaw=(method:string,accept:string)=>new Promise<{headers:import('node:http').IncomingHttpHeaders;bytes:Buffer}>((resolve,reject)=>{
   const q=request({hostname:'127.0.0.1',port,path:p,method,headers:{'Accept-Encoding':accept}},r=>{const chunks:Buffer[]=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({headers:r.headers,bytes:Buffer.concat(chunks)}));r.on('error',reject);});q.on('error',reject);q.end();
  });
  const a=await fetchRaw('GET','gzip');assert.equal(a.headers['content-encoding'],'gzip');assert.equal(a.headers.vary,'Accept-Encoding');assert.deepEqual(gunzipSync(a.bytes),source);assert(a.bytes.length<source.length/10);
  const b=await fetchRaw('GET','gzip;q=0');assert.equal(b.headers['content-encoding'],undefined);assert.equal(Number(b.headers['content-length']),source.length);assert.deepEqual(b.bytes,source);
  const h=await fetchRaw('HEAD','gzip');assert.equal(h.headers['content-encoding'],'gzip');assert.equal(h.bytes.length,0);
 }finally{await new Promise<void>((r,j)=>s.close(e=>e?j(e):r()));}
});
