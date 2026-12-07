import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const outPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/activities/q1-activity-bindings.json');
const mapPath = resolve(repoRoot, 'assets-source/world-v4/legacy/runtime/b-activity-port-map.json');
const bindings = JSON.parse(readFileSync(outPath, 'utf8'));
const map = JSON.parse(readFileSync(mapPath, 'utf8'));

const DOMAIN_HINT = {
  'cable.': 'mountain/front-ridge',
  'underground.': 'underground',
  'weiyang.': 'weiyang',
  'goalB.': 'sky',
  'world.': 'cross-domain',
  'zodiac.': 'town/underground',
  'mirror.': 'mirror-lake',
  'tavern.': 'town/town-core',
};

test('Q1-06 receipt pins the A fixed SHA and the 15 semantic ids of the port map', () => {
  assert.equal(bindings.schemaVersion, 1);
  assert.equal(bindings.task, 'Q1-06');
  assert.equal(bindings.line, 'Q1');
  assert.equal(bindings.generatedBy, 'tools/asset-pipeline/export-legacy/q1/q1-activity-bindings.mjs');
  assert.equal(bindings.adapter, map.adapter);
  assert.equal(bindings.aFixedSHA, map.aFixedSHA);
  assert.equal(bindings.summary.bindings, 15);
  assert.equal(bindings.summary.expected, 15);
  const outIds = bindings.bindings.map((b) => b.semanticId);
  const mapIds = map.bindings.map((b) => b.semanticId);
  assert.deepEqual([...outIds].sort(), [...mapIds].sort());
  assert.equal(new Set(outIds).size, outIds.length, 'semanticIds must be unique');
});

test('every binding is honestly prepared-only, unwired and owned by AB', () => {
  for (const b of bindings.bindings) {
    assert.equal(b.wired, false, `${b.semanticId} must not claim wiring`);
    assert.equal(b.owner, 'AB', `${b.semanticId} owner`);
    assert.equal(b.status, 'prepared-only', `${b.semanticId} status`);
    assert.equal(b.evidence.sourceExists, true, `${b.semanticId} source missing`);
    assert.ok(existsSync(resolve(repoRoot, b.evidence.file)), `file ${b.evidence.file}`);
    const expectedHint = Object.entries(DOMAIN_HINT).find(([prefix]) => b.semanticId.startsWith(prefix));
    assert.equal(b.domainHint, expectedHint ? expectedHint[1] : 'unknown', `${b.semanticId} domain hint`);
  }
  assert.equal(bindings.summary.wired, 0);
  assert.match(bindings.honestyNote, /No activity is claimed playable/);
});

test('viewer-extracted evidence lines match the real viewer.ts text (no fabricated anchors)', () => {
  const viewerLines = readFileSync(resolve(repoRoot, 'tools/voxel-tavern/town-blockout/viewer.ts'), 'utf8').split(/\r?\n/);
  let checked = 0;
  for (const b of bindings.bindings) {
    if (!b.source.startsWith('viewer.ts')) continue;
    assert.equal(b.evidence.file, 'tools/voxel-tavern/town-blockout/viewer.ts');
    assert.ok(['hint-line', 'symbol', 'action-id'].includes(b.evidence.resolution), `${b.semanticId} res`);
    assert.equal(b.evidence.lineDrift, 0, `${b.semanticId} drift`);
    assert.ok(b.evidence.lines.length > 0, `${b.semanticId} has no line`);
    for (const line of b.evidence.lines) {
      assert.ok(line >= 1 && line <= viewerLines.length, `line ${line} out of range`);
    }
    for (const item of b.evidence.excerpt) {
      const actual = viewerLines[item.line - 1].trim();
      assert.equal(item.text, actual, `${b.semanticId} excerpt line ${item.line} mismatch`);
      checked += 1;
    }
  }
  assert.ok(checked >= 40, `expected real excerpts, got ${checked}`);
  assert.equal(bindings.summary.resolvedFromViewer, 12);
});

test('revision guards appear only on the authoritative shaft/zodiac transitions', () => {
  const revIds = bindings.bindings
    .filter((b) => b.interface.accept.revisionRequired)
    .map((b) => b.semanticId)
    .sort();
  assert.deepEqual(revIds, [
    'underground.firstShaft.depart',
    'underground.returnShaft.depart',
    'zodiac.stone.deposit',
    'zodiac.stone.pickup',
  ]);
  assert.equal(bindings.summary.withRevisionField, 4);
  assert.ok(bindings.summary.withGuardSignals >= 4);
  const cable = bindings.bindings.find((b) => b.semanticId === 'cable.front.ride');
  assert.equal(cable.interface.accept.revisionRequired, false);
  assert.match(cable.interface.deny.behavior, /server refuses/);
  assert.match(cable.interface.return.behavior, /no client-side teleport/);
});

test('Q1-derived anchors and chunk anchors are recorded, exact start/end left to AB', () => {
  const tavern = bindings.bindings.find((b) => b.semanticId === 'tavern.interiorVisibility');
  assert.equal(tavern.evidence.resolution, 'q1-anchor-file');
  assert.equal(tavern.anchorEvidence.file, 'assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json');
  assert.deepEqual(tavern.anchorEvidence.keys, ['door', 'interior', 'stairs']);
  const mirror = bindings.bindings.find((b) => b.semanticId === 'mirror.lake.rotatingDisplay');
  assert.equal(mirror.evidence.resolution, 'chunk-anchors');
  assert.equal(mirror.anchorEvidence.resolution, 'chunk-anchors');
  for (const b of bindings.bindings) {
    assert.equal(b.interface.anchor.start, null, `${b.semanticId} must not guess start anchor`);
    assert.equal(b.interface.anchor.end, null, `${b.semanticId} must not guess end anchor`);
    assert.match(b.interface.anchor.note, /AB runtime/);
  }
});

test('wiring blockers are explicit and no domain authority is claimed from review captures', () => {
  assert.equal(bindings.blockedForWiring.length, 4);
  assert.ok(bindings.blockedForWiring.some((s) => /accepted-domain entry/.test(s)));
  assert.ok(bindings.blockedForWiring.some((s) => /Two-client real Presence/.test(s)));
  assert.ok(bindings.blockedForWiring.some((s) => /authorisation to merge A fixed SHA/.test(s)));
  assert.equal(map.blockedForWiring.length, bindings.blockedForWiring.length);
});
