import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createLegacyBudgetPreparation} from '../../src/server/d-legacy-budget-preparation.mjs';
test('the isolated town ledger exactly replays all 18 old digests before adding collision byte identities',()=>{
 const scratch=mkdtempSync(join(process.cwd(),'d-town-budget-test-'));
 try{
  const r=createLegacyBudgetPreparation(process.cwd(),scratch);
  assert.equal(r.sha256,'9238db70072e14d448b38842cbf8a111426ec4514f0396089e0cde0fee28aee5');
  assert.equal(r.bytes.length,24368);
  assert.deepEqual(r.summary,{visualBytes:49432840,supportBytes:4186180,assets:18,sidecars:18});
  assert.deepEqual(r.registry.chunks.map(c=>c.chunkId),['town-core','town-landmark','town-street']);
  for(const a of Object.values(r.registry.sharedAssets!)){
   const b=r.sourceBytes.get('/vertical-slice/'+a.collision.uri)!;
   assert.equal(b.length,a.collision.byteLength);
   assert.equal(createHash('sha256').update(b).digest('hex'),a.collision.sha256);
  }
  assert.equal(readdirSync(scratch).length,0);
 }finally{rmSync(scratch,{recursive:true,force:true});}
});
