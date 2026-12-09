import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createCP01PinnedJson,createCFullPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
import {closedBatchEncodedBytes} from '../../../src/client/engine/world/closed-candidate-encoded-budget';
import type {CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
const base='/models/world-v4/underground/runtime/';
test('D mixed host exact closed-batch preflight, both fixed selections',()=>{
 for(const [id,files] of [['c-p01-closed',createCP01PinnedJson('public/models')],['c-full-closed-r2',createCFullPinnedJson('public/models')]] as const){
  const env=JSON.parse(files.get(base+id+'.envelope.json')!.toString()),r=JSON.parse(files.get(env.registryUri)!.toString()) as CompiledRegistry;
  const raw=JSON.parse(files.get(base+id+'.visual-dependencies.json')!.toString());
  const sort=(a:VerifiedVisualPin,b:VerifiedVisualPin)=>a.uri<b.uri?-1:a.uri>b.uri?1:0;
  const glb=(env.resources as VerifiedVisualPin[]).filter(p=>p.kind==='V'&&p.uri.endsWith('.glb')).sort(sort),png=(env.resources as VerifiedVisualPin[]).filter(p=>p.kind==='V'&&p.uri.endsWith('.png')).sort(sort);
  const deps=new Map<string,VerifiedVisualPin[]>(glb.map((p,i)=>[p.uri,[p,...png.filter((_,j)=>Boolean(BigInt('0x'+raw.masks[i])&(1n<<BigInt(j))))]]));
  let peak=0,images=0,ss=0,batches=0;
  const checked=new Set<string>();
  for(const domain of env.domains){const chunks=r.chunks.filter(c=>c.domainId===domain);for(let i=0;i<chunks.length;i+=6){
   const batch=chunks.slice(i,i+6),b=closedBatchEncodedBytes(r,batch,deps,8*1024*1024,8*1024*1024);
   peak=Math.max(peak,b.visualBytes);images=Math.max(images,b.imageBytes);ss=Math.max(ss,b.supportBytes);batches++;
   assert.throws(()=>closedBatchEncodedBytes(r,batch,new Map(),8*1024*1024,8*1024*1024),/missing candidate dependency/);
   assert.throws(()=>closedBatchEncodedBytes(r,batch,deps,b.visualBytes-1,8*1024*1024),/budget exceeded/);
   // Byte lengths from real local files, rather than only manifest arithmetic.
   for(const c of batch)for(const inst of c.instances){const a=r.sharedAssets![inst.assetId],lod=a.visual.lods.find(l=>l.level===0)!;for(const p of deps.get(lod.uri)!){if(checked.has(p.uri))continue;const b=readFileSync('public'+p.uri);assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);checked.add(p.uri);}}
  }}
  assert(images>0);console.log(JSON.stringify({id,glbs:deps.size,batches,peakEncodedVisualBytes:peak,peakEncodedImageBytes:images,peakEncodedSupportBytes:ss}));
 }
});
