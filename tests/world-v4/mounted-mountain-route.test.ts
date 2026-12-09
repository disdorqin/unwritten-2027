import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {loadMountedMountainRoute,mountainIntakeGate,mountainActivation,mountainCrossing} from '../../src/client/engine/world/mounted-mountain-route';
test('original natural walking step is shortened only on its proper crossing plane and direction',()=>{
 const from={east:300,north:667.95,height:347},to={east:300.2,north:668.15};
 const cross=mountainCrossing('mountain',from,to)!;
 assert.equal(cross.target,'summit');assert.equal(cross.point.north,668);assert.equal(cross.point.height,347);assert(Math.abs(cross.point.east-300.05)<1e-8);
 assert(!mountainCrossing('summit',from,to));assert(!mountainCrossing('mountain',{...from,east:306},{...to,east:306}));assert(!mountainCrossing('mountain',{...from,height:343},to));
 assert.equal(mountainCrossing('summit',{...from,north:668},{east:300,north:667.87})?.target,'mountain');
 assert.equal(mountainCrossing('town',{...from,north:649.9},{east:300,north:650.2})?.target,'mountain');
 assert(!mountainActivation('town',{east:190,north:180,height:12}));
 assert(!mountainActivation('underground',{east:300,north:700,height:2}));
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

test('a temporary mountain intake failure retries without per-frame requests or duplicate indexing',async()=>{
 let loads=0,installs=0,errors=0;
 const take=mountainIntakeGate(async()=>{if(++loads===1)throw Error('temporary 503');return 1;},()=>{installs++;},()=>{errors++;});
 const pending=take(performance.now());assert.equal(take(performance.now()),undefined);await pending;
 for(let i=0;i<100;i++)assert.equal(take(performance.now()),undefined);
 assert.equal(loads,1);assert.equal(installs,0);assert.equal(errors,1);
 await take(performance.now()+1500);await take(performance.now()+30000);assert.equal(loads,2);assert.equal(installs,1);
});
