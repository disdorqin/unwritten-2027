import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root='tools/asset-pipeline/import-source/space-terrain-lab/',evidence='assets-source/world-v4/research/space-terrain-lab/';
test('all fixed source blobs and WASM payload remain exact, offline',()=>{
 const lock=JSON.parse(readFileSync(evidence+'source-lock.json','utf8'));assert.equal(lock.verified.length,49);
 for(const row of [...lock.verified,...lock.wasm.storage]){
  const b=readFileSync(root+row.path),sha=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');assert.equal(sha,row.sha,row.path);
 }
 const bytes=Buffer.concat(lock.wasm.storage.map(row=>Buffer.from(readFileSync(root+row.path,'utf8').trim(),'base64')));
 assert.equal(bytes.length,lock.wasm.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),lock.wasm.sha256);assert(WebAssembly.validate(bytes));
 const audit=JSON.parse(readFileSync(evidence+'crate-license-audit.json','utf8'));assert.equal(audit.lockGraph.length,12);assert(audit.lockGraph.every(p=>p.verified&&p.license));
});
