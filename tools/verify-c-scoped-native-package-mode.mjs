// Final OCI exact native C source closure + small HTTP mode boundary.
// No actual guest principal, login, gameplay, or second build.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {readScopedApertureSource} from '../src/server/c-scoped-aperture-readiness.ts';
const mode=process.argv[2];assert(process.argv.length===3&&['--source','--disabled','--river','--city'].includes(mode));
const groups=['river','city'],sources=Object.fromEntries(groups.map(g=>[g,readScopedApertureSource(resolve('public/models'),g)]));
for(const g of groups){const s=sources[g];assert.equal(s.entryAllowed,false);assert.equal(s.authority,'none');assert.equal(s.nativeOwnerPins.removedInstanceRecords,g==='river'?18:6);}
if(mode==='--source'){console.log(JSON.stringify({scope:'exact OCI source closure only',groups:groups.map(g=>({group:g,pins:sources[g].packagePins.length,open:sources[g].nativeOwnerPins.open.sha256}))}));process.exit(0);}
const group=mode==='--disabled'?undefined:mode.slice(2),base='http://127.0.0.1:8090',get=path=>fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(15000)});
const health=await get('/healthz');assert.equal(health.status,200);if(group)assert.equal(health.headers.get('x-uw4-guest-cookie-mode'),'isolated-preview');
const config=await get('/vertical-slice/original-ice-puzzle-mode.json');assert.equal(config.status,200);assert.equal(config.headers.get('cache-control'),'no-store');assert.equal((await config.json()).scopedNativeAperture,group);
let checked=0;
for(const g of groups){
 const s=sources[g],open=s.nativeOwnerPins.open,registry=s.packagePins.find(p=>p.uri.endsWith('.registry.json')),env=s.packagePins.find(p=>p.uri.endsWith('.envelope.json'));
 if(g!==group){for(const p of [open,env,registry]){assert.equal((await get(p.uri)).status,404);checked++;}continue;}
 const oldSupport=s.packagePins.find(p=>p.sha256===s.sourceSupportSha256),candidateV=s.packagePins.find(p=>p.kind==='V'),candidateS=s.packagePins.find(p=>p.kind==='S');
 for(const p of [open,env,registry,oldSupport,candidateV,candidateS]){
  assert(p);const r=await get(p.uri);assert.equal(r.status,200,p.uri);
  const b=Buffer.from(await r.arrayBuffer());assert.equal(b.length,p.bytes,p.uri);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256,p.uri);checked++;
 }
}
for(const g of ['mine','palace']){assert.equal((await get('/models/world-v4/underground/runtime/c-aperture-'+g+'-review.envelope.json')).status,404);checked++;}
console.log(JSON.stringify({scope:'exact isolated image HTTP boundary only',group:group??'off',checks:checked,guestMutation:false}));
