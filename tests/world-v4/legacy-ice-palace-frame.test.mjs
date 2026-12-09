import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root='assets-source/world-v4/legacy/';
test('ice palace isolated source placement and authored ramp sidecars are reproducible',()=>{
 const {sidecars,...review}=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/legacy-ice-palace-frame-review.mjs'],{encoding:'utf8'}));
 assert.deepEqual(JSON.parse(readFileSync(root+'runtime/c-ice-palace-frame-r2.review.json','utf8')),review);
 for(const s of sidecars){
  const bytes=readFileSync(root+s.uri),row=review.rows.find(r=>r.sidecarUri===s.uri);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sidecarSha256);assert.deepEqual(JSON.parse(bytes),s.sidecar);
 }
 assert.equal(review.mountAllowed,false);assert.equal(review.authority,'none');
 assert.deepEqual(review.origin,[484,72,12]);assert.equal(review.rows.reduce((n,r)=>n+r.ramps,0),8);
});
