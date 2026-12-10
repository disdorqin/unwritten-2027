import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyV4Package} from '../tools/verify-v4-package.mjs';

test('read-only package gate rejects healthy legacy, wrong root, stale JS and missing asset',async t=>{
  const sha='a'.repeat(40),html='<script type="module" src="/assets/host-hash12345.js"></script>';
  const dir=await mkdtemp(join(tmpdir(),'uw4-package-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'v4-slice.html'),html);await writeFile(join(dir,'assets/host-hash12345.js'),'new-js');
  const cabin='/models/world-v4/legacy/original-upper-cabins-r1/cabin-0.glb',glb=Buffer.from('test-cabin');
  const immutable='public, max-age=31536000, immutable';
  const baseline=new Map([['/healthz',['text/plain','v4-slice ja02 '+sha,'no-store']],['/',['text/html',html,'no-store']],['/v4-slice.html',['text/html',html,'no-store']],
    ['/assets/host-hash12345.js',['text/javascript','new-js',immutable]],['/vertical-slice/legacy-world.registry.json',['application/json','{}','no-cache']],
    [cabin,['model/gltf-binary',glb,'no-cache']]]);
  const headframe='/models/world-v4/legacy/original-return-r1/shaft-headframe.glb',upper='/models/world-v4/legacy/original-upper-tile-r1/';
  const collision=upper+'0.-1.collision.json',cutUris=[collision,...[0,1,2].map(i=>upper+'q1-crater.0.-1.lod'+i+'.glb')];
  for(const uri of [headframe,...cutUris])baseline.set(uri,[uri.endsWith('.json')?'application/json':'model/gltf-binary',Buffer.from(uri),'no-cache']);
  const cut={dependencies:cutUris.map(uri=>{const b=baseline.get(uri)[1];return {uri,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')};})};
  baseline.set(upper+'manifest.json',['application/json',Buffer.from(JSON.stringify(cut)),'no-cache']);
  const camp='/models/world-v4/legacy/original-mine-camp-recovery-r1/';
  baseline.set(camp+'camp.glb',['model/gltf-binary',Buffer.from('original-camp'),'no-cache']);
  baseline.set(camp+'support.json',['application/json',Buffer.from('{}'),'no-cache']);
  const cosmos={};
  for(const [name,content,tail,type] of [['worker','test-worker','js','text/javascript'],['wasm','test-wasm','wasm','application/wasm']]){
    const bytes=Buffer.from(content),sha256=createHash('sha256').update(bytes).digest('hex');
    const uri='/models/world-v4/terrain/cosmos-'+(name==='worker'?'worker-':'')+sha256.slice(0,16)+'.'+tail;
    cosmos[name]={uri,bytes:bytes.length,sha256};baseline.set(uri,[type,bytes,'no-cache']);
  }
  const workface='/models/world-v4/legacy/original-first-mine-workface-r1/';
  const waterline='/models/world-v4/legacy/original-mine-waterline-r1/';
  for(const [prefix,ore] of [[workface,'original-workface-1'],[waterline,'original-waterline']]){
    for(const file of ['support.json','props.glb',...[0,1,2,3,'core'].map(i=>ore+'-'+i+'.glb')]){
      baseline.set(prefix+file,[file.endsWith('.glb')?'model/gltf-binary':'application/json',Buffer.from(file),'no-cache']);
    }
  }
  let served=baseline;
  let cachedMissing=false,staleValidator=false;
  const s=createServer((req,res)=>{
    assert(['GET','HEAD'].includes(req.method));const row=served.get(req.url);
    if(!row)return res.writeHead(404,{'cache-control':cachedMissing?'public, max-age=31536000':'no-store'}).end();
    if(staleValidator&&req.method==='GET'&&req.headers['if-none-match'])return res.writeHead(304).end();
    res.writeHead(200,{'content-type':row[0],'cache-control':row[2],'content-length':Buffer.byteLength(row[1])}).end(req.method==='HEAD'?undefined:row[1]);});
  await new Promise(ok=>s.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>s.close(ok)));
  const source=p=>p.startsWith('public/')?baseline.get(p.slice(6))[1]:Buffer.from(p.includes('cosmos')?JSON.stringify(cosmos):p.includes('cabin')?JSON.stringify({cabins:[{uri:cabin,bytes:glb.length,sha256:createHash('sha256').update(glb).digest('hex')}]}):'{}');
  const run=()=>verifyV4Package('http://127.0.0.1:'+s.address().port,dir,sha,source);
  assert.equal((await run()).checks,31);
  cachedMissing=true;await assert.rejects(run,/missing static path must not be cached/);cachedMissing=false;
  staleValidator=true;await assert.rejects(run,/healthz/);staleValidator=false;
  for(const [path,replacement] of [['/healthz',['text/plain','town-preview '+sha,'no-store']],['/',['text/html','3.x','no-store']],
    ['/assets/host-hash12345.js',['text/javascript','old-js',immutable]],['/vertical-slice/legacy-world.registry.json',['text/html',html,'no-cache']],[cabin,null],[collision,null],[cutUris[2],null],[headframe,null],[camp+'support.json',null],[cosmos.wasm.uri,null],[cosmos.worker.uri,null],[workface+'original-workface-1-core.glb',null],[waterline+'support.json',null],
    ['/',['text/html',html,immutable]],['/v4-slice.html',['text/html',html,immutable]],['/assets/host-hash12345.js',['text/javascript','new-js','no-cache']],[cabin,['model/gltf-binary',glb,immutable]]]){
    served=new Map(baseline);if(replacement)served.set(path,replacement);else served.delete(path);
    await assert.rejects(run,err=>err.message.includes(path));
  }
});
