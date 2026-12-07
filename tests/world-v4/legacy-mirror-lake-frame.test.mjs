import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root='assets-source/world-v4/legacy/';
test('mirror lake review deterministically restores source-local collision, original bytes unchanged',()=>{
 const receipt=JSON.parse(execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/import-source/legacy-mirror-lake-frame-review.mjs'],{encoding:'utf8'}));
 const {sidecar,...review}=receipt;
 assert.deepEqual(JSON.parse(readFileSync(root+'runtime/c-mirror-lake-frame-r2.review.json','utf8')),review);
 const bytes=readFileSync(root+receipt.sidecarUri);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.sidecarSha256);
 assert.deepEqual(JSON.parse(bytes),sidecar);
 assert.equal(review.mountAllowed,false);assert.equal(review.authority,'none');
 assert.equal(review.floors,29);assert.equal(review.blockers,159);assert.equal(review.visualInstances,360);
});
