/* Q1 real-entry + cross-domain evidence tests. Checks values against the
   already frozen Q1-02 anchors and the real captured sidecar, and locks the
   honesty caveats (high-limit support, null return shaft) against drift. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '../../..');
const base = resolve(repoRoot, 'assets-source/world-v4/legacy/q1');
const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
const entry = readJson(resolve(base, 'tavern/q1-tavern-entry-route.json'));
const cross = readJson(resolve(base, 'q1-cross-domain-first.json'));
const anchors = readJson(resolve(base, 'tavern/tavern-anchors.json'));

test('entry route uses the REAL south-wall gap, not the failed tread9 probe', () => {
  assert.deepEqual(entry.entryIdentity.door.pointENH, [159, 225, 16.9]);
  assert.ok(Math.abs(entry.entryIdentity.door.width - 2.485876) < 1e-4);
  assert.equal(entry.entryIdentity.door.height, 2.7);
  assert.deepEqual(entry.entryIdentity.door.pointENH, anchors.anchors.door.pointENH);
  assert.deepEqual(entry.rejectionOfTread9.abFailedProbe,
    { east: 156.554, north: 220.927, height: 16 });
  assert.match(entry.rejectionOfTread9.reason, /not the south-wall gap/);
});

test('entry samples are real live captures with explicit coordinate fields', () => {
  assert.equal(entry.samples.length, 10);
  const labels = entry.samples.map(s => s.label);
  assert.ok(labels.includes('door-gap-south-wall'));
  assert.ok(labels.includes('stair-base') && labels.includes('stair-top'));
  for (const s of entry.samples) {
    assert.ok(Number.isFinite(s.east) && Number.isFinite(s.north));
    assert.ok(Number.isFinite(s.supportAtHighLimit));
    assert.ok(s.terrainAt && Number.isFinite(s.terrainAt.height));
    assert.equal(typeof s.canEnter, 'boolean');
    assert.equal(typeof s.obstructedAtHighLimit.obstructed, 'boolean');
    assert.ok(s.domain && 'support' in s.domain);
  }
  const gap = entry.samples.find(s => s.label === 'door-gap-south-wall');
  assert.equal(gap.north, 225);
  assert.equal(gap.canEnter, true);
  const baseStep = entry.samples.find(s => s.label === 'stair-base');
  const topStep = entry.samples.find(s => s.label === 'stair-top');
  assert.ok(topStep.supportAtHighLimit > baseStep.supportAtHighLimit, 'stair must rise');
});

test('entry caveats state the high-limit support interpretation (no false GO)', () => {
  assert.ok(entry.caveats.length >= 4);
  assert.ok(entry.caveats.some(c => /HIGHEST support/i.test(c)));
  assert.ok(entry.caveats.some(c => /does NOT prove/i.test(c)));
  assert.match(entry.honesty, /Not a G1\/G2 pass claim/);
});

test('cross-domain first article references the real captured sidecar', () => {
  const sidecarPath = resolve(base, 'collision', cross.firstArticle.assetId + '.collision.json');
  assert.ok(existsSync(sidecarPath), 'referenced sidecar missing');
  const sidecar = readJson(sidecarPath);
  assert.equal(cross.firstArticle.colliderCount, sidecar.colliders.length);
  assert.equal(cross.firstArticle.projectionKey, sidecar.projectionContract.requireKey);
  assert.equal(cross.firstArticle.sourceBlobSha, sidecar.capturedFrom.sourceBlobSha);
  assert.equal(cross.firstArticle.domainId, 'crater');
});

test('cross-domain anchors are real runtime data with a null return boundary', () => {
  const a = cross.realRuntimeAnchors;
  for (const key of ['east', 'north', 'height']) assert.ok(Number.isFinite(a.craterLip[key]));
  assert.equal(a.westShaft.domainId, 'west');
  assert.ok(Number.isFinite(a.westShaft.height));
  assert.ok(a.approaches.length >= 8);
  assert.ok(a.approaches.every(p => p.domainId === 'west' && Number.isFinite(p.east)));
  assert.equal(cross.returnBoundary.status, 'not-ready');
  assert.equal(a.returnShaft, null);
  assert.match(cross.returnBoundary.note, /NOT invented/);
});

test('cross-domain domain list includes the real old domains', () => {
  for (const d of ['town', 'west', 'mountain', 'summit', 'sky', 'underground/crystal',
    'weiyang-hub', 'alien-red-landing']) {
    assert.ok(cross.worldDomains.includes(d), `missing domain ${d}`);
  }
  assert.equal(cross.worldDomains.length, 20);
  assert.match(cross.honesty, /No new sidecar, mount, portal binding, permission or authority/);
});
