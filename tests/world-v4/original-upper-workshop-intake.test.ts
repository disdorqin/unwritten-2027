import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {Entity,Vec3,type Application} from 'playcanvas';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {loadOriginalUpperWorkshop} from '../../src/client/engine/world/original-upper-workshop-intake';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';

test('ordinary loader installs and retires one summit workshop V/S together, with exact world orientation and no repair authority',async()=>{
 const source='public/models/world-v4/legacy/original-upper-workshop-r1/',receipt=JSON.parse(await readFile(source+'receipt.json','utf8'));
 const bytes=async(uri:string)=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer,ctl=new AbortController();
 const s=await loadOriginalUpperWorkshop(ctl.signal,bytes),id=s.registry.chunks[0]!.chunkId,ground=new SupportIndex();
 let count=0,fail=true,entity:Entity|undefined;
 const app={root:new Entity('ordinary-mountain')} as unknown as Application;
 const containers={currentGeneration:0,async load(k:LoadKey){
   const pin=k.assetId.endsWith('.parts')?receipt.partsV:receipt.staticV;
   assert.equal(k.uri,pin.uri+'?v='+pin.sha256);assert.equal(k.contentHash,pin.sha256);assert.equal(k.byteLength,pin.bytes);
   if(fail)throw Error('unavailable V');assert.equal(createHash('sha256').update(new Uint8Array(await bytes(k.uri))).digest('hex'),k.contentHash);
   return {key:loadKeyOf(k),instantiate:(name:string)=>entity=new Entity(name)};
 },acquire:()=>{count++;return true},release:()=>{count--},disposeInstance:(_k:unknown,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,containers:containers as never,support:ground,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(s);loader.indexVerifiedSelection(s);
 const foot=(e:number,n:number,domainId='summit')=>ground.query({east:e,north:n,heightH:347.1,maxDrop:.1,domainId});
 assert.equal(ground.diagnostics.analyticSurfaces,0);assert.notEqual((await loader.mountChunk(id,{requireReady:true})).state,'mounted');assert.equal(foot(276.72,696.75),null);
 fail=false;const retry=await loader.mountChunk(id,{requireReady:true});assert.equal(retry.state,'mounted',JSON.stringify(retry));
 assert.equal(ground.diagnostics.analyticSurfaces,1);assert.equal(count,2);
 for(const a of receipt.stands){assert.equal(foot(a.e,a.n)?.topH,a.h);assert.equal(foot(a.e,a.n,'town'),null);}
 const mark=entity!.getWorldTransform().transformPoint(new Vec3(2,1,3));assert(Math.hypot(mark.x-282,mark.y-348,mark.z+700)<1e-4);
 assert(ground.bodyBlocked({domainId:'summit',east:274.45,north:698,standH:347.065,radius:.27}));assert.equal(foot(287,698),null);
 assert.deepEqual(loader.getPortals('summit'),[]);loader.exitDomain('summit');assert.equal(foot(276.72,696.75),null);
 assert.equal(count,0);assert.equal(ground.diagnostics.analyticSurfaces,0);
 await assert.rejects(loadOriginalUpperWorkshop(ctl.signal,async()=>new ArrayBuffer(959)),/hash/);
 ctl.abort();await assert.rejects(loadOriginalUpperWorkshop(ctl.signal,async()=>{throw Error('unexpected fetch')}),{name:'AbortError'});
});
