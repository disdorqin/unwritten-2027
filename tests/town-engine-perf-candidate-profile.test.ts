import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  CANDIDATE_DEFAULT,
  CANDIDATE_EVIDENCE_SCOPES,
  candidateProfileFingerprint,
  candidateRollbackPaths,
  createCandidateProfile,
  describeCandidateProfile,
  disabledCandidateFeatures,
  validateCandidateProfile,
} from '../tools/voxel-tavern/town-blockout/engine-perf/candidate-profile.ts';
import type {CandidateRollback} from '../tools/voxel-tavern/town-blockout/engine-perf/candidate-profile.ts';

test('the default candidate is release-shaped and matches the 3.3 budgets', () => {
  assert.deepEqual(validateCandidateProfile(CANDIDATE_DEFAULT), []);
  assert.equal(CANDIDATE_DEFAULT.budgets.maxDraws, 300);
  assert.equal(CANDIDATE_DEFAULT.budgets.maxTriangles, 1_500_000);
  assert.equal(CANDIDATE_DEFAULT.budgets.pcP95Ms, 17);
  assert.equal(CANDIDATE_DEFAULT.budgets.mobileP95Ms, 34);
  assert.equal(CANDIDATE_DEFAULT.residency.near, 128);
  assert.equal(CANDIDATE_DEFAULT.residency.middle, 384);
  assert.equal(CANDIDATE_DEFAULT.residency.far, 1536);
  assert.equal(CANDIDATE_DEFAULT.lod.impostorPx, 32);
  assert.equal(CANDIDATE_DEFAULT.lod.fullPx, 38.4);
  assert.deepEqual([...CANDIDATE_DEFAULT.evidenceScopes], [...CANDIDATE_EVIDENCE_SCOPES]);
});

test('overrides merge one layer at a time without losing the rest', () => {
  const mobile = createCandidateProfile({
    name: 'town-3.3-mobile',
    features: {meshAo: true, lightmap: true},
    budgets: {maxDraws: 220},
    lod: {impostorPx: 40, fullPx: 48},
  });
  assert.equal(mobile.name, 'town-3.3-mobile');
  assert.equal(mobile.features.meshAo, true);
  assert.equal(mobile.features.lightmap, true);
  assert.equal(mobile.features.staticCompiler, true, 'untouched features keep their default');
  assert.equal(mobile.budgets.maxDraws, 220);
  assert.equal(mobile.budgets.maxTriangles, CANDIDATE_DEFAULT.budgets.maxTriangles);
  assert.equal(mobile.lod.impostorPx, 40);
  assert.deepEqual(validateCandidateProfile(mobile), []);
});

test('bad budgets are rejected instead of silently adopted', () => {
  const profile = createCandidateProfile({budgets: {maxDraws: 0, mobileP95Ms: 12}});
  const problems = validateCandidateProfile(profile);
  assert.ok(problems.some((problem) => problem.includes('maxDraws')));
  assert.ok(problems.some((problem) => problem.includes('mobile p95')));
});

test('residency bands must stay ordered', () => {
  const profile = createCandidateProfile({residency: {middle: 100, far: 90, simulation: 95}});
  const problems = validateCandidateProfile(profile);
  assert.ok(problems.some((problem) => problem.includes('middle must exceed near')));
  assert.ok(problems.some((problem) => problem.includes('far must exceed middle')));
  assert.ok(problems.some((problem) => problem.includes('simulation')));
});

test('the LOD hysteresis band is enforced in projected pixels', () => {
  const tooTight = createCandidateProfile({lod: {impostorPx: 32, fullPx: 33}});
  assert.ok(validateCandidateProfile(tooTight).some((problem) => problem.includes('hysteresis band')));
  const zero = createCandidateProfile({lod: {impostorPx: 0}});
  assert.ok(validateCandidateProfile(zero).some((problem) => problem.includes('impostorPx')));
});

test('impostors cannot ship without naming which atlas was baked', () => {
  const noAtlas = createCandidateProfile({lod: {atlasRevision: null}});
  assert.ok(validateCandidateProfile(noAtlas).some((problem) => problem.includes('atlasRevision')));
  const impostorsOff = createCandidateProfile({features: {impostorLod: false}, lod: {atlasRevision: null}});
  assert.deepEqual(validateCandidateProfile(impostorsOff), []);
});

test('every enabled feature keeps an explicit rollback path', () => {
  const paths = candidateRollbackPaths(CANDIDATE_DEFAULT);
  assert.equal(paths.length, Object.values(CANDIDATE_DEFAULT.features).filter(Boolean).length);
  assert.ok(paths.some((path) => path.startsWith('impostorLod: draw every tree as the full 3D proxy')));
  assert.ok(paths.some((path) => path.startsWith('offlinePacks: compile the region on entry')));
  const stripped = {...CANDIDATE_DEFAULT, rollback: {} as CandidateRollback};
  const problems = validateCandidateProfile(stripped);
  assert.ok(problems.some((problem) => problem.includes('rollback.staticCompiler')));
});

test('disabled features are reported and the fingerprint is deterministic', () => {
  const profile = createCandidateProfile({features: {lightmap: true, meshAo: true}});
  assert.deepEqual(disabledCandidateFeatures(profile), []);
  assert.equal(candidateProfileFingerprint(profile), candidateProfileFingerprint({...profile}));
  const different = candidateProfileFingerprint(createCandidateProfile({budgets: {maxDraws: 299}}));
  assert.notEqual(candidateProfileFingerprint(profile), different);
  const lines = describeCandidateProfile(profile);
  assert.equal(lines[0].startsWith('profile town-3.3-candidate ('), true);
  assert.ok(lines.some((line) => line.includes('draws<=300')));
});
