// Actual image HTTP gate: feature disabled by default, or exact native
// dynamic assets in an authenticated-isolated preview configuration only.
// No login, gameplay mutation, QA clock, or real guest ledger operation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const mode=process.argv[2];assert(process.argv.length===3&&['--disabled','--enabled'].includes(mode));
const enabled=mode==='--enabled',base='http://127.0.0.1:8090';
const palace=JSON.parse(await readFile(new URL('../src/shared/original-ice-palace-core-pin.json',import.meta.url),'utf8'));
const puzzle=JSON.parse(await readFile(new URL('../src/shared/original-ice-palace-puzzle-pin.json',import.meta.url),'utf8'));
const get=(path,method='GET')=>fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(10000)});
const health=await get('/healthz');
assert.equal(health.status,200);assert.equal(health.headers.get('x-uw4-guest-cookie-mode'),enabled?'isolated-preview':null);
if(enabled)assert(health.headers.get('cache-control')==='no-store');
const modeResponse=await get('/vertical-slice/original-ice-puzzle-mode.json');
assert.equal(modeResponse.status,200);assert.equal(modeResponse.headers.get('cache-control'),'no-store');assert.deepEqual(await modeResponse.json(),{enabled});
for(const p of [palace.dynamicSupport,puzzle.visual]){
 if(!enabled){
  for(const method of ['HEAD','GET'])assert.equal((await get(p.uri,method)).status,404,'disabled preview source exposed '+p.uri);
 }else{
  const h=await get(p.uri,'HEAD');assert.equal(h.status,200);assert.equal(Number(h.headers.get('content-length')),p.bytes);
  const r=await get(p.uri);assert.equal(r.status,200);assert.match(r.headers.get('content-type')??'',p.uri.endsWith('.glb')?/^model\/gltf-binary\b/i:/^application\/json\b/i);
  const b=Buffer.from(await r.arrayBuffer());assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);
 }
}
console.log(JSON.stringify({nativeIcePuzzle:enabled,isolatedPreview:enabled,exactDynamicHttpPins:enabled?2:0,disabledSourceHttp404:enabled?0:4,scope:'image HTTP configuration only; no gameplay authority'}));
