import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CASES = ['plaza-turn', 'crater-turn', 'front-turn', 'rear-turn', 'walk-stream', 'sled', 'cable', 'cold-entry'];
const DEVICES = ['pc', 'mobile-real'];

function frames(frameMs: number, draws = 40): unknown[] {
  return Array.from({length: 130}, (_, index) => ({
    frameMs,
    cpuStages: {build: 1, upload: 0.5, draw: frameMs * 0.5},
    gpuMs: null,
    draws,
    triangles: 100_000,
    uploadBytes: 1024,
    index,
  }));
}

function runs(baselineMs: number, candidateMs: number): unknown[] {
  const rows: unknown[] = [];
  for (const device of DEVICES) {
    for (const name of CASES) {
      for (let pair = 1; pair <= 3; pair += 1) {
        rows.push({
          deviceClass: device,
          case: name,
          runId: `${device}-${name}-${pair}`,
          sameConditions: true,
          hardware: device === 'pc' ? 'Ryzen 7 8745H / Radeon 780M' : 'example-phone',
          viewport: '1280x720',
          dpr: 1,
          quality: 'smooth',
          rawEvidence: `raw/${device}-${name}-${pair}.json`,
          errorCount: 0,
          baseline: frames(baselineMs, 60),
          candidate: frames(candidateMs, 30),
        });
      }
    }
  }
  return rows;
}

function evidence(baselineMs: number, candidateMs: number): unknown {
  return {
    scope: 'production-browser',
    baselineSha: 'a'.repeat(40),
    candidateSha: 'b'.repeat(40),
    checks: {sameContent: true, sameQuality: true, coverage: true, collision: true, interaction: true, multiplayer: true, rollback: true},
    runs: runs(baselineMs, candidateMs),
  };
}

function gate(payload: unknown): {status: number | null; stdout: string; stderr: string} {
  const dir = mkdtempSync(join(tmpdir(), 'engine-perf-gate-'));
  try {
    const file = join(dir, 'evidence.json');
    writeFileSync(file, JSON.stringify(payload), 'utf8');
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'tools/check-engine-perf-release.mjs', file], {cwd: ROOT, encoding: 'utf8', timeout: 120_000});
    return {status: result.status, stdout: result.stdout, stderr: result.stderr};
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

test('release gate: a complete paired evidence file passes', () => {
  const result = gate(evidence(30, 10));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS/);
  assert.match(result.stdout, /plaza-turn/);
});

test('release gate: a turn regression is rejected', () => {
  const result = gate(evidence(30, 40));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /RELEASE EVIDENCE FAIL/);
  assert.match(result.stderr, /plaza-turn/);
});

test('release gate: missing acceptance checks and paired runs are rejected', () => {
  const payload = evidence(30, 10) as {checks: Record<string, boolean>; runs: unknown[]};
  payload.checks.collision = false;
  payload.runs = payload.runs.slice(0, 4);
  const result = gate(payload);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing acceptance: collision/);
  assert.match(result.stderr, /requires >=3 matched pairs/);
});

test('release gate: rejects missing or fixture-only evidence', () => {
  const missing = spawnSync(process.execPath, ['--import', 'tsx', 'tools/check-engine-perf-release.mjs'], {cwd: ROOT, encoding: 'utf8'});
  assert.equal(missing.status, 2);
  const fixture = spawnSync(process.execPath, ['--import', 'tsx', 'tools/check-engine-perf-release.mjs', '-'], {
    cwd: ROOT,
    encoding: 'utf8',
    input: JSON.stringify({scope: 'fixture', runs: []}),
  });
  assert.equal(fixture.status, 1);
  assert.match(fixture.stderr, /production-browser evidence required/);
  assert.match(fixture.stderr, /mobile-real\/rear-turn/);
});

