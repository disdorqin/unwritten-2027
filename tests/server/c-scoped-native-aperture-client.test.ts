import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {loadOriginalRiverCenter} from '../../src/client/engine/world/original-river-center';
import {originalRiverBankPins} from '../../src/client/engine/world/original-river-banks';
import {loadOriginalWarriorCity} from '../../src/client/engine/world/original-warrior-city';
import {isolatedNativeApertureGrant,selectScopedNativeAperture} from '../../src/client/engine/world/scoped-native-aperture-selection';
import type {SupportSurfaceProvider} from '../../src/client/engine/physics/support';
const signal=new AbortController().signal;
async function get(uri:string){const p=uri.split('?')[0]!;assert(p.startsWith('/models/'));const b=await readFile(resolve('public'+p));return Uint8Array.from(b).buffer;}
test('exact original river native single-owner client preselection masks only old source scope and preserves all ordinary outside grid',async()=>{
 const banks=new Map(Object.values(originalRiverBankPins).map(p=>[p.chunkId,{domainId:'underground/mine-2',sourceResource:p.support} as SupportSurfaceProvider]));
 const original=await loadOriginalRiverCenter(signal,banks,()=>undefined,get),grant=isolatedNativeApertureGrant('river','a'.repeat(32),1);
 const p=await selectScopedNativeAperture({grant,original,signal,fetchBytes:get});
 assert.equal(p.selection.registry.chunks.length,2);
 assert.equal(p.selection.visualDependencies.has(p.originalV.uri),false);
 assert(p.selection.visualDependencies.has(p.openV.uri));
 assert(!p.selection.visualDependencies.has(p.raw.newV.uri));
 const old=original.sourceGridSurfaces.get(p.nativeChunk)!;
 let outside=0,inside=0;
 for(let e=old.bounds.west;e<=old.bounds.east;e+=.4)for(let n=old.bounds.south;n<=old.bounds.north;n+=.4){
  if(p.inScope(e,n)){assert.equal(p.masked.sample(e,n),null);inside++;}
  else {assert.deepEqual(p.masked.sample(e,n),old.sample(e,n));outside++;}
 }
 assert(outside>1000&&inside>10);
 assert.equal(p.authority,'none');assert.equal(p.selection.registry.chunks[0]!.instances.length,2);
});
test('same native selection component supports exact city replacement without replaying 200m mainline',async()=>{
 const original=await loadOriginalWarriorCity(signal,get),grant=isolatedNativeApertureGrant('city','b'.repeat(32),1);
 const p=await selectScopedNativeAperture({grant,original,signal,fetchBytes:get});
 assert.equal(p.selection.registry.chunks.length,2);
 assert(!p.selection.visualDependencies.has(p.originalV.uri));
 assert(p.selection.visualDependencies.has(p.openV.uri));
 assert(!p.selection.visualDependencies.has(p.raw.newV.uri));
});
