import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {loadMountedMountainRoute,mountainActivation,mountainCrossing} from '../../src/client/engine/world/mounted-mountain-route';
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
 assert.equal(r.registry.chunks.filter(c=>c.domainId==='summit').length,106);
 assert(r.registry.chunks.some(c=>c.chunkId==='original-rear-props/south-entry'));
 assert(r.registry.chunks.some(c=>c.chunkId==='original-rear-props/north-wall'));
 assert.equal(new Set(r.registry.chunks.map(c=>c.chunkId)).size,r.registry.chunks.length);
 assert(!reads.some(p=>p.endsWith('.glb')||p.endsWith('.collision.json')));
 assert.equal(reads.filter(p=>p.endsWith('.bin')).length,1);
 const e=300,n=650,at=(domain:string)=>[...r.surfaces.values()].filter(s=>s.domainId===domain).map(s=>s.sample(e,n)?.heightH).filter(x=>x!==undefined);
 assert(r.ownsFrontAt({east:300,north:668,height:347}));assert(!r.ownsFrontAt({east:300,north:668,height:300}));assert(!r.ownsFrontAt({east:-40,north:650,height:18}));
 assert.equal(at('town').length,1);assert.deepEqual(at('town'),at('mountain'));
 for(const c of r.registry.chunks.filter(c=>c.assets)){assert.equal(c.assets![0].visual.lods.length,3);assert(r.surfaces.has(c.chunkId));for(const l of c.assets![0].visual.lods)assert(r.pins.has(l.uri));}
});
