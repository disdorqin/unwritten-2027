import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root=new URL('../../../',import.meta.url);
const source=JSON.parse(readFileSync(new URL('assets-source/world-v4/legacy/q1/q1-upper-cable-source.json',root),'utf8'));
test('upper cable certifies against the original four-sector source without treating geometry readiness as live permission',()=>{
  for(const row of source.sources){
    const body=readFileSync(new URL(row.path,root),'utf8').replaceAll('\r\n','\n');
    assert.equal(createHash('sha256').update(body).digest('hex'),row.sha256LF,row.path);
  }
  assert.deepEqual(source.installed,['A','B','C2']);
  assert.equal(source.mountAllowed,false);
  assert.equal(source.audit.candidateEnvelopeClear,true);
  for(const key of ['groundHits','obstacleHits','missingHeights'])assert.equal(source.audit[key],0);
  assert.equal(source.audit.samples,487620);
  assert(source.audit.minMoving>=.25);
  assert.equal(source.docks.length,4);
  assert.equal(source.fixtureRoundTrip[0].from,source.fixtureRoundTrip[1].to);
  assert.equal(source.fixtureRoundTrip[1].from,source.fixtureRoundTrip[0].to);
  assert(source.negativeChecks.includes('clock-loss'));
  assert(source.negativeChecks.includes('unsynchronized-authority'));
});
