import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {closedD09ManifestPins,verifyClosedD09Sources} from './verify-closed-d09-sources.mjs';
const raw=p=>readFile(p.startsWith('/models/')?'public'+p:p);
test('three additional original D09 berths remain exact closed source only',async()=>{
 const r=await verifyClosedD09Sources();
 assert.deepEqual(r.map(x=>x.ship),Object.keys(closedD09ManifestPins));
 for(const a of r)assert.deepEqual([a.placements,a.visualPins,a.meshPins,a.candidateOnly,a.mountAllowed,a.originalNeighborBlocked],[22,15,20,true,false,true]);
});
test('manifest drift, blocked contract drift, and absent exact mesh fail closed',async()=>{
 const manifest=closedD09ManifestPins.interceptor.path,contract='assets-source/world-v4/review-d6-pre/d-firstpiece-entry-contract.json';
 const drift=path=>async p=>{const b=await raw(p);if(p!==path)return b;const c=Buffer.from(b);c[Math.min(100,c.length-1)]^=1;return c;};
 await assert.rejects(verifyClosedD09Sources(drift(manifest),['interceptor']),/SHA mismatch/);
 await assert.rejects(verifyClosedD09Sources(drift(contract),['interceptor']),/SHA mismatch/);
 const meshMissing='assets-source/world-v4/space/d09-native-interceptor/port-dock-interceptor.mesh.json';
 await assert.rejects(verifyClosedD09Sources(async p=>{if(p===meshMissing)throw Error('missing exact S pin');return raw(p);},['interceptor']),/missing exact S pin/);
});
