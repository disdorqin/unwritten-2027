import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

// C1 surface parity, static intake. This does NOT claim the forest is live:
// it pins the exact gap so a future F7-hosted visual can be paired against the
// authored source without mistaking the terrain proxy or far skyline for trees.
const host=readFileSync('src/client/engine/vertical-slice-main.ts','utf8');
const registry=JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json','utf8'));
const source=readFileSync('tools/voxel-tavern/town-blockout/town-d-r30-forest.ts','utf8');

test('authored ridge forest exists as a distinct original group with clearance rules',()=>{
 assert.match(source,/export function planRidgeForest/);
 assert.match(source,/export function mountRidgeForest/);
 assert.match(source,/ridgeForestRouteClearance/,'route/land-use exclusion preserved');
 for(const kind of ["'pine'","'flagpine'","'shrub'","'rock'"])assert.ok(source.includes(kind),'kind '+kind);
});

test('current 4.0 front-ridge chunk is a terrain proxy, not the forest: gap is explicit',()=>{
 const chunk=registry.chunks.find((c:any)=>c.chunkId==='front-ridge');
 assert.ok(chunk,'front-ridge chunk present');
 assert.deepEqual(chunk.assetIds,['uw.mountain.front-ridge.ridge-proxy.01'],'only the terrain proxy is registered');
 assert.equal(chunk.instances.length,1);
 // No forest V/S is wired into the formal host yet; guard against a fake
 // claim that the terrain proxy restores trees.
 assert.ok(!/mountRidgeForest|planRidgeForest|town-d-r30-forest/.test(host),
  'formal host has no ridge-forest wiring yet (gap stays UNVERIFIED until paired in-frame)');
});

test('skyline is a separate visual-only horizon, never the near forest',()=>{
 const skyline=registry.chunks.find((c:any)=>c.chunkId==='town-skyline');
 assert.ok(skyline,'skyline chunk exists');
 assert.match(host,/town-skyline/, 'skyline wired independently');
 // The far horizon must never be presented as near trees or walkable ridge.
 assert.match(host,/farClip/, 'far clip handled separately from near terrain');
});
