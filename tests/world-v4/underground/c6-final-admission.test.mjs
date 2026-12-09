import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const root = 'assets-source/world-v4/underground/c6-pre/';
const read = f => JSON.parse(readFileSync(root + f + '.json', 'utf8'));
const hash = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const ramp = read('ramp-endpoint-review'), domain = read('domain-admission-final'), first = read('first-item-mine-camp');
test('receipts remain non-mountable and reference the unchanged registry', () => {
  for (const r of [ramp, domain, first]) {
    assert.equal(r.candidateOnly, true);
    assert.equal(r.mountAllowed, false);
  }
  assert.equal(hash(first.registryRef.path), first.registryRef.sha256);
});
test('canonical ramp endpoint and adjacent-floor receipt preserves all samples and gaps', () => {
  assert.equal(ramp.endpoints.length, 4);
  for (const e of ramp.endpoints) {
    assert.equal(e.mouthAccepted, true);
    assert.equal(e.exactBothSupport, 3);
    assert.equal(e.samples.length, 39);
  }
  const samples = ramp.endpoints.flatMap(e => e.samples).filter(s => s[6] !== null);
  assert.equal(samples.length, 130);
  assert.equal(samples.filter(s => s[8] !== null).length, 130);
  assert.equal(samples.filter(s => s[9] !== null).length, 109);
  assert.equal(ramp.stair.length, 17);
  assert.equal(ramp.stair[0].world.height, -187.6);
  assert.equal(ramp.stair.at(-1).world.height, -190);
});
test('domain proposal preserves old checkpoints and denies unauthorized transfers', () => {
  assert.equal(domain.decisions.length, 5);
  for (const d of domain.decisions) {
    assert.equal(d.approved, false);
    assert.equal(d.corners.length, 8);
    assert.ok(d.corners.every(c => c.versioned.admitted && c.versioned.maxError <= .005001));
    assert.equal(d.boundaries.length, 6);
    assert.ok(d.boundaries.every(b => b.edgeAdmitted && b.outsideRejected));
  }
  const city = domain.decisions.find(d => d.domainId === 'underground/warrior-city');
  assert.deepEqual(city.old.origin, city.versionedWireOrigin.origin);
  assert.deepEqual(city.retainOrigin.extent, [316,340,32]);
  assert.equal(city.preferred, 'extent-only');
  assert.equal(domain.oldFeet.length, 34);
  assert.equal(domain.oldFeet.filter(f => !f.sameWire).length, 27);
  assert.ok(domain.oldFeet.every(f => f.persistentUnchanged && f.old.admitted && f.proposed.admitted));
  assert.equal(domain.transitions.length, 8);
  assert.ok(domain.transitions.every(t => t.sharedSocket && !t.approved && t.fromWire.admitted && t.toWire.admitted));
  assert.ok(domain.deniedCrystalSeams.length === 2 && domain.deniedCrystalSeams.every(t => !t.transferAllowed));
});
test('first-item selection and route receipt preserve isolation gates', () => {
  const s = first.selection;
  assert.equal(new Set(s.chunkIds).size, 9);
  assert.equal(new Set(s.uniqueAssetIds).size, 63);
  assert.equal(s.instances, 318);
  assert.deepEqual(s.collisionCounts, {floors:205, blockers:814});
  assert.equal(new Set(s.visualUris).size, 96);
  assert.equal(new Set(s.supportUris).size, 63);
  assert.equal(first.offline.routes.reduce((n,r)=>n+r.flatSamples,0),2400);
  assert.ok(first.offline.routes.every(r => !r.failures.length));
  assert.equal(first.frontiers.length,2);
  assert.ok(first.frontiers.every(f => f.status.includes('not installed')));
  assert.equal(first.dynamic.length,6);
  assert.ok(first.dynamic.every(d=>d.enabled===false));
  assert.ok(first.activities.every(a=>a.enable===false));
  assert.match(first.entryAndReturn.conditionalConnection.status,/excluded from selection/);
  assert.equal(first.entryAndReturn.conditionalConnection.oldClosedRays,9);
  assert.equal(first.entryAndReturn.originalReturnAuthority.policy,'src/presence/underground-return-transport.ts');
});
