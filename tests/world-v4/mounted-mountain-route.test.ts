import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Entity,type Application} from 'playcanvas';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as pin} from '../../src/client/engine/physics/legacy-front-ridge';
import {loadMountedFrontRidge,loadMountedMountainRoute,rebindOriginalMiddleStation,mountainIntakeGate,mountainActivation,mountainCrossing} from '../../src/client/engine/world/mounted-mountain-route';
import {loadCandidateRegistry,loadCandidateVisualDependencies} from '../../src/client/engine/world/candidate-registry';
import {FULL_UNDERGROUND_PIN} from '../../src/client/engine/world/closed-full-underground-intake';
test('original natural walking step is shortened only on its proper crossing plane and direction',()=>{
 const from={east:300,north:667.95,height:347},to={east:300.2,north:668.15};
 const cross=mountainCrossing('mountain',from,to)!;
 assert.equal(cross.target,'summit');assert.equal(cross.point.north,668);assert.equal(cross.point.height,347);assert(Math.abs(cross.point.east-300.05)<1e-8);
 assert(!mountainCrossing('summit',from,to));assert(!mountainCrossing('mountain',{...from,east:306},{...to,east:306}));assert(!mountainCrossing('mountain',{...from,height:343},to));
 assert.equal(mountainCrossing('summit',{...from,north:668},{east:300,north:667.87})?.target,'mountain');
 assert.equal(mountainCrossing('town',{...from,north:649.9},{east:300,north:650.2})?.target,'mountain');
 // The western turn of the original middle-station detour runs along E249.5.
 for(const foot of [{east:249.5,north:518.5,height:9.38},{east:249.5,north:650,height:8.55}]){
  assert(mountainActivation('town',foot),'cold town intake missing at '+JSON.stringify(foot));
 }
 assert(!mountainActivation('town',{east:190,north:180,height:12}));
 assert(!mountainActivation('underground',{east:300,north:700,height:2}));
});
test('original middle platform follows the H140 authority domain without changing the pinned V/S',async()=>{
 const original=JSON.parse(await readFile('assets-source/world-v4/legacy/legacy-world.registry.json','utf8'));
 const old=original.chunks.find((c:{chunkId:string})=>c.chunkId==='north-ridge');
 const bound=rebindOriginalMiddleStation(original);
 const found=bound.chunks.filter(c=>c.chunkId==='north-ridge');
 assert.equal(found.length,1);assert.equal(old.domainId,'mountain');
 assert.equal(found[0]?.domainId,'town');assert.equal(found[0]?.instances[0]?.domainId,'town');
 assert.deepEqual(found[0]?.instances[0]?.transform,old.instances[0].transform);
 assert.strictEqual(found[0]?.bounds,old.bounds);assert.strictEqual(bound.sharedAssets,original.sharedAssets);
 assert.strictEqual(rebindOriginalMiddleStation({...original,sharedAssets:{}}).chunks.find(c=>c.chunkId==='north-ridge'),old);
});
test('ordinary host combines pinned original V and S; two wire domains share unchanged ridge cells, and distant entry fetches no geometry',async()=>{
 const reads:string[]=[];
 const r=await loadMountedMountainRoute({fetchBytes:async uri=>{const path=uri.split('?')[0];reads.push(path);return Uint8Array.from(await readFile('public'+path)).buffer;}});
 assert.equal(r.registry.chunks.filter(c=>c.domainId==='summit').length,107);
 assert(r.registry.chunks.some(c=>c.chunkId==='original-rear-props/south-entry'));
 assert(r.registry.chunks.some(c=>c.chunkId==='original-rear-props/north-wall'));
 assert.equal(new Set(r.registry.chunks.map(c=>c.chunkId)).size,r.registry.chunks.length);
 assert(!reads.some(p=>p.endsWith('.glb')||p.endsWith('.collision.json')));
 assert.equal(reads.filter(p=>p.endsWith('.bin')).length,1);
 const e=300,n=650,at=(domain:string)=>[...r.surfaces.values()].filter(s=>s.domainId===domain).map(s=>s.sample(e,n)?.heightH).filter(x=>x!==undefined);
 assert(r.ownsFrontAt({east:300,north:668,height:347}));assert(!r.ownsFrontAt({east:300,north:668,height:300}));assert(!r.ownsFrontAt({east:-40,north:650,height:18}));
 const frame=r.registry.chunks.find(c=>c.chunkId==='original-front-fixed-frame/side-rails')!;
 assert(r.pins.has(frame.assets![0].visual.lods[0].uri));const side=r.surfaces.get(frame.chunkId)!;
 const q={east:296.2,north:663.25,standH:347,radius:.27,bodyHeight:1.7};
 assert.equal(side.sample(q.east,q.north),null);assert(side.blocksBody!(q));assert(!side.blocksBody!({...q,east:300}));
 const rearGate=r.registry.chunks.find(c=>c.chunkId==='original-rear-fixed-frame/gate')!;
 assert.equal(rearGate.domainId,'summit');assert(r.pins.has(rearGate.assets![0].visual.lods[0].uri));
 const rearSurface=r.surfaces.get(rearGate.chunkId)!;
 assert(rearSurface.blocksBody!({...q,east:302.5,north:673}));
 assert(!rearSurface.blocksBody!({...q,east:300,north:673}));
 assert.equal(rearSurface.sample(300,673),null);
 assert.equal(at('town').length,1);assert.deepEqual(at('town'),at('mountain'));
 for(const c of r.registry.chunks.filter(c=>c.chunkId.startsWith('front-r2/'))){assert.equal(c.assets![0].visual.lods.length,3);assert(r.surfaces.has(c.chunkId));for(const l of c.assets![0].visual.lods)assert(r.pins.has(l.uri));}
});

test('early front-ridge V/S and the original route form disjoint admissions with no early gate or hall',async()=>{
 const reads:string[]=[];
 const options={fetchBytes:async(uri:string)=>{const path=uri.split('?')[0]!;reads.push(path);return Uint8Array.from(await readFile('public'+path)).buffer;}};
 const front=await loadMountedFrontRidge(options);
 assert.equal(reads.length,2);
 assert(front.registry.chunks.length>70);
 assert(front.registry.chunks.every(c=>c.chunkId.startsWith('front-r2/')&&front.surfaces.has(c.chunkId)));
 const rest=await loadMountedMountainRoute(options,front);
 assert.equal(reads.filter(p=>p===pin.supportUri).length,1);
 assert(rest.registry.chunks.some(c=>c.chunkId==='original-rear-fixed-frame/gate'));
 assert(!rest.registry.chunks.some(c=>front.surfaces.has(c.chunkId)));
 assert(rest.ownsRidgeCell===front.ownsRidgeCell);
 const complete=await loadMountedMountainRoute(options);
 const ids=(cs:typeof complete.registry.chunks)=>cs.map(c=>c.chunkId).sort();
 assert.deepEqual(ids([...front.registry.chunks,...rest.registry.chunks]),ids(complete.registry.chunks));
});

test('mounted original ridge shared binary is budgeted once across domains and LODs; inline gates are blocker-only',async()=>{
 const r=await loadMountedMountainRoute({fetchBytes:async u=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer});
 const ids=['town','mountain'].map(domain=>[...r.surfaces.entries()].find(([,s])=>s.domainId===domain&&s.sample(300,650))![0]);
 const gate='original-front-fixed-frame/side-rails',support=new SupportIndex(),leases=new Map<string,number>();
 const containers={currentGeneration:0,async load(k:LoadKey){
   assert(k.verifiedPins?.length);return {key:loadKeyOf(k),instantiate(name:string){return new Entity(name)}};
 },acquire(k:LoadKey){const id=loadKeyOf(k);leases.set(id,(leases.get(id)??0)+1);return true},
 release(k:LoadKey){const id=loadKeyOf(k),n=leases.get(id)!;assert(n>0);if(n===1)leases.delete(id);else leases.set(id,n-1);return true},
 disposeInstance(_entry:unknown,e:Entity){e.destroy()}};
 const create=(supportBytes:number,surfaces=r.surfaces)=>new DomainLoader({app:{root:new Entity('source-grid-test')} as unknown as Application,
  support,planner:new ChunkStreamPlanner(),containers:containers as never,assetBaseUrl:'/',sourceGridSurfaces:surfaces,visualDependencies:r.pins,
  worksetBudget:{visualBytes:16*1024*1024,supportBytes,predictedBytes:16*1024*1024,predictedChunks:8},yieldFrame:async()=>{}});
 const loader=create(pin.supportBytes,new Map());
 const selection={registry:r.registry,visualDependencies:r.pins,sourceGridSurfaces:r.surfaces};
 loader.indexVerifiedSelection(selection);
 loader.indexVerifiedSelection(selection);
 const before=loader.partitionDiagnostics.chunks;
 assert.equal(before,r.registry.chunks.length);
 const foreign=new Map(r.pins);
 const [uri,pins]=[...foreign][0];foreign.set(uri,[{...pins[0],sha256:'0'.repeat(64)},...pins.slice(1)]);
 assert.throws(()=>loader.indexVerifiedSelection({...selection,visualDependencies:foreign}),/selection V closure/);
 const wrongGrid=new Map(r.surfaces);wrongGrid.set(ids[0],{...wrongGrid.get(ids[0])!,domainId:'sky'});
 assert.throws(()=>loader.indexVerifiedSelection({...selection,sourceGridSurfaces:wrongGrid}),/selection source grid/);
 const badRegistry={...r.registry,chunks:r.registry.chunks.map((c,i)=>i===0?{...c,bounds:{...c.bounds,max:[...c.bounds.max.slice(0,2),c.bounds.max[2]+1] as [number,number,number]}}:c)};
 assert.throws(()=>loader.indexVerifiedSelection({...selection,registry:badRegistry}),/conflicting indexed chunk/);
 assert.equal(loader.partitionDiagnostics.chunks,before);
 const empty=create(pin.supportBytes,new Map());
 const last=r.registry.chunks.length-1;
 const malformedBounds={...r.registry,chunks:r.registry.chunks.map((c,i)=>i===last?{...c,bounds:{min:c.bounds.max,max:[c.bounds.min[0]-1,c.bounds.min[1]-1,c.bounds.min[2]-1] as [number,number,number]}}:c)};
 assert.throws(()=>empty.indexVerifiedSelection({...selection,registry:malformedBounds}),/invalid chunk bounds/);
 assert.equal(empty.partitionDiagnostics.chunks,0);
 empty.indexVerifiedSelection(selection);
 assert.equal(empty.partitionDiagnostics.chunks,before);

 const town=await loader.mountChunk(ids[0],{requireReady:true});assert.equal(town.state,'mounted');
 assert.equal(loader.worksetBudgetDiagnostics!.supportBytes,pin.supportBytes);
 const mountain=await loader.mountChunk(ids[1],{requireReady:true});assert.equal(mountain.state,'mounted');
 assert.equal(loader.worksetBudgetDiagnostics!.supportBytes,pin.supportBytes);
 assert.equal((await loader.mountChunk(ids[1],{lod:2,requireReady:true})).state,'mounted');
 assert.equal(loader.worksetBudgetDiagnostics!.supportBytes,pin.supportBytes);
 const g=await loader.mountChunk(gate,{requireReady:true});assert.equal(g.state,'mounted');
 assert.equal(g.runtime.colliders,0);assert.equal(g.runtime.blockers,1);
 assert(support.bodyBlocked({east:296.2,north:663.25,standH:347,radius:.27,domainId:'mountain'}));
 assert(!support.bodyBlockingSurfaces({east:300,north:663.25,standH:347,radius:.27,domainId:'mountain'}).length);
 loader.exitDomain('town');assert.equal(loader.worksetBudgetDiagnostics!.supportBytes,pin.supportBytes);
 loader.exitDomain('mountain');assert.equal(loader.worksetBudgetDiagnostics!.supportBytes,0);assert.equal(leases.size,0);
 assert.equal(support.diagnostics.analyticSurfaces,0);
 const low=create(pin.supportBytes-1);low.index(r.registry);
 assert.notEqual((await low.mountChunk(ids[0],{requireReady:true})).state,'mounted');assert.equal(low.worksetBudgetDiagnostics!.reservations,0);
 const malformed=new Map(r.surfaces);malformed.set(ids[0],{...malformed.get(ids[0])!,sourceResource:undefined});
 const bad=create(pin.supportBytes,malformed);bad.index(r.registry);
 assert.notEqual((await bad.mountChunk(ids[0],{requireReady:true})).state,'mounted');assert.equal(bad.worksetBudgetDiagnostics!.reservations,0);
 console.log('C_SOURCE_GRID_BUDGET '+JSON.stringify({sharedBytes:pin.supportBytes,wireDomains:2,lodSwap:true,inlineBlocker:true,exit:loader.worksetBudgetDiagnostics}));
});

test('same loader indexes mountain and all 94 pinned underground chunks without scene or S admission',async()=>{
 // Read precisely the bytes the existing isolated Node entry serves. A
 // checkout may convert JSON line endings; the canonical helper only
 // restores bytes that match the original frozen SHA and length.
 const {createCFullPinnedJson}=await import('../../src/server/c-p01-pinned-json.mjs');
 const exact=createCFullPinnedJson('public/models');
 const fetchBytes=async(uri:string)=>{const path=uri.split('?')[0]!;return Uint8Array.from(exact.get(path)??await readFile('public'+path)).buffer;};
 const m=await loadMountedMountainRoute({fetchBytes});
 const u=await loadCandidateRegistry(FULL_UNDERGROUND_PIN,{fetchBytes});
 const v=await loadCandidateVisualDependencies({uri:'/models/world-v4/underground/runtime/c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},u.envelope,{fetchBytes});
 const support=new SupportIndex(),planner=new ChunkStreamPlanner(),root=new Entity('multi-domain-intake');
 const loader=new DomainLoader({app:{root} as unknown as Application,support,planner,containers:{} as never,assetBaseUrl:'/'});
 loader.indexVerifiedSelection({registry:m.registry,visualDependencies:m.pins,sourceGridSurfaces:m.surfaces});
 loader.indexVerifiedSelection({registry:u.registry,visualDependencies:v});
 assert.equal(loader.partitionDiagnostics.chunks,m.registry.chunks.length+94);
 assert.equal(loader.report().chunks.filter(c=>c.state==='indexed').length,m.registry.chunks.length+94);
 assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(root.children.length,0);
 assert.equal(u.envelope.entryAllowed,false);
 console.log('C_MULTI_DOMAIN_INTAKE '+JSON.stringify({mountain:m.registry.chunks.length,underground:94,undergroundVisualClosures:v.size,domains:[...new Set(loader.report().chunks.map(c=>c.domainId))],registeredSupport:0}));
});

test('a temporary mountain intake failure retries without per-frame requests or duplicate indexing',async()=>{
 let loads=0,installs=0,errors=0;
 const take=mountainIntakeGate(async()=>{if(++loads===1)throw Error('temporary 503');return 1;},()=>{installs++;},()=>{errors++;});
 const pending=take(performance.now());assert.ok(pending);assert.equal(take(performance.now()),pending);await pending;
 for(let i=0;i<100;i++)assert.equal(take(performance.now()),undefined);
 assert.equal(loads,1);assert.equal(installs,0);assert.equal(errors,1);
 const retry=take(performance.now()+1500);assert.ok(retry);assert.equal(take(performance.now()+1501),retry);await retry;await take(performance.now()+30000);assert.equal(loads,2);assert.equal(installs,1);
});
