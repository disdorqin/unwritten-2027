
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyV4Package} from '../tools/verify-v4-package.mjs';

test('package gate rejects wrong release, stale JS, missing pin and poisoned caching',async t=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),files=new Map();
 const source=p=>{if(!files.has(p))files.set(p,execFileSync('git',['show','HEAD:'+p],{cwd:root,maxBuffer:32*1024*1024}));return files.get(p);};
 const sha='a'.repeat(40),main='/assets/host-hash12345.js',html='<script type="module" src="'+main+'"></script>';
 const dist=await mkdtemp(join(tmpdir(),'uw4-package-'));
 t.after(()=>rm(dist,{recursive:true,force:true}));await mkdir(join(dist,'assets'));
 await writeFile(join(dist,'v4-slice.html'),html);await writeFile(join(dist,main.slice(1)),'new-js');
 const immutable='public, max-age=31536000, immutable',bad=new Map();
 const special=new Map([
  ['/healthz',['text/plain','v4-slice ja02 '+sha,'no-store']],
  ['/',['text/html',html,'no-store']],['/v4-slice.html',['text/html',html,'no-store']],
  [main,['text/javascript','new-js',immutable]],
 ]);
 const sky='/models/world-v4/sky/',skyFiles='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
 const legacy='assets-source/world-v4/legacy/';
 const aliases=new Map([
  [sky+'east-link-exact-r1/bridge.json',skyFiles+'uw.sky.core-link-r3.east-overpass.json'],
  [sky+'east-link-exact-r1/east-apron.json',skyFiles+'uw.sky.main-island-r2.main-terrain-1--1.json'],
  [sky+'annex-link-exact-r1/main-north.json',skyFiles+'uw.sky.main-island-r2.main-terrain-1-0.json'],
  [sky+'annex-link-exact-r1/bridge.json',skyFiles+'uw.sky.annex.bridge64.json'],
  [sky+'annex-link-exact-r1/receiving-terrain.json',skyFiles+'uw.sky.annex.terrain-0-0.json'],
  ['/models/world-v4/legacy/original-tour-r1/route.json',legacy+'q1/railway/q1-tour-rail.json'],
 ]);
 const mime={'.json':'application/json','.gltf':'model/gltf+json','.glb':'model/gltf-binary','.js':'text/javascript','.wasm':'application/wasm','.png':'image/png','.bin':'application/octet-stream'};
 const rows=new Map();
 function row(path){
  if(bad.has(path))return bad.get(path);
  if(special.has(path))return special.get(path);
  const version=path.match(/^(.*)\?v=([a-f0-9]{64})$/);
  if(version)path=version[1];
  if(!/^\/(?:vertical-slice|models)\/[A-Za-z0-9._/-]+$/.test(path)||path.includes('..'))return;
  if(!rows.has(path)){
   const file=aliases.get(path)??(path.startsWith('/models/')?'public'+path:legacy+path.slice('/vertical-slice/'.length));
   try{rows.set(path,[mime[extname(path)],source(file),'no-cache']);}
   catch(e){if(e.status!==128)throw e;return;}
  }
  const entry=rows.get(path);
  if(version&&entry&&createHash('sha256').update(entry[1]).digest('hex')!==version[2])return;
  return entry;
 }
 let cachedMissing=false,staleValidator=false;
 const server=createServer((req,res)=>{
  assert(['GET','HEAD'].includes(req.method));const r=row(req.url);
  if(!r)return res.writeHead(404,{'cache-control':cachedMissing?'public, max-age=31536000':'no-store'}).end();
  if(staleValidator&&req.method==='GET'&&req.headers['if-none-match'])return res.writeHead(304).end();
  res.writeHead(200,{'content-type':r[0],'cache-control':r[2],'content-length':Buffer.byteLength(r[1])}).end(req.method==='HEAD'?undefined:r[1]);
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const run=()=>verifyV4Package('http://127.0.0.1:'+server.address().port,dist,sha,source);
 const good=await run();assert.ok(good.checks>=200);assert.ok(good.coreChecks>=32);
 cachedMissing=true;await assert.rejects(run,/missing static path must not be cached/);cachedMissing=false;
 staleValidator=true;await assert.rejects(run,/healthz/);staleValidator=false;
 const cabin='/models/world-v4/legacy/original-upper-cabins-r1/cabin-0.glb';
 const registry='/vertical-slice/legacy-world.registry.json';
 const firstLod='/models/world-v4/legacy/original-upper-tile-r1/q1-crater.0.-1.lod0.glb';
 for(const [path,replacement] of [
  ['/healthz',['text/plain','town-preview '+sha,'no-store']],['/',['text/html','3.x','no-store']],
  [main,['text/javascript','old-js',immutable]],[registry,['text/html',html,'no-cache']],[cabin,null],
  [firstLod,null],['/models/world-v4/legacy/original-summit-wing-r1/wing-rack.glb',null],['/',['text/html',html,immutable]],[main,['text/javascript','new-js','no-cache']],
  [cabin,['model/gltf-binary',row(cabin)[1],immutable]],
 ]){
  bad.set(path,replacement);await assert.rejects(run,err=>err.message.includes(path));bad.delete(path);
 }
});
