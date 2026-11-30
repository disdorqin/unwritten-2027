/** Runs every engine-perf gate and browser verifier in one sequential pass.
 *
 * This is the candidate acceptance loop for the Friend1 lane: typecheck,
 * dependency boundary, the full unit suite, then each real-WebGL verifier.
 * Everything is sequential on purpose - the machine must not run two WebGL
 * pages at once, and the handoff notes already say GPU work is serial.
 *
 * Usage:
 *   node tools/verify-engine-perf-candidate.mjs            # everything
 *   node tools/verify-engine-perf-candidate.mjs --quick    # no browser stages
 *   node tools/verify-engine-perf-candidate.mjs --only compiler-sample,sky-city
 *
 * Writes .evidence/engine-perf/candidate-verification.json and exits non-zero
 * when any stage fails. It never claims frame rates: the browser stages prove
 * that the module still runs with real WebGL and still matches its evidence
 * counters, not that the game hits 60/30 FPS.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';

import {candidateProfileFingerprint, createCandidateProfile} from './voxel-tavern/town-blockout/engine-perf/candidate-profile.ts';

const ROOT = process.cwd();
const EVIDENCE = resolve(ROOT, '.evidence/engine-perf/candidate-verification.json');
const BASELINE = resolve(ROOT, 'tools/voxel-tavern/town-blockout/engine-perf/evidence-baseline.json');
const NODE = process.execPath;

/**
 * The baseline pins per-stage counters, but those counters were recorded under a
 * specific candidate profile (budgets, residency bands, LOD thresholds). If the
 * profile changes, the old baseline is describing a different policy. Bind the
 * fingerprint so a policy edit cannot silently keep a stale baseline green.
 */
const PROFILE_FINGERPRINT = candidateProfileFingerprint(createCandidateProfile());

const tsxTests = () =>
  readdirSync(resolve(ROOT, 'tests'))
    .filter((name) => /^town-engine-perf-.*\.test\.ts$/.test(name))
    .sort()
    .map((name) => resolve(ROOT, 'tests', name));

const staticStages = () => [
  {
    name: 'typecheck',
    command: NODE,
    args: ['node_modules/typescript/bin/tsc', '-p', 'tools/voxel-tavern/engine-perf-tsconfig.json', '--noEmit'],
  },
  {name: 'boundary', command: NODE, args: ['tools/check-engine-perf-boundary.mjs']},
  {name: 'docs-audit', command: NODE, args: ['--import', 'tsx', 'tools/check-engine-perf-docs.mjs']},
  {name: 'abba-selfcheck', command: NODE, args: ['--import', 'tsx', 'tools/check-engine-perf-abba.mjs']},
  {name: 'unit-suite', command: NODE, args: ['--import', 'tsx', '--test', ...tsxTests()]},
];

const browserStages = () => [
  {name: 'impostor-runtime', command: NODE, args: ['tools/verify-impostor-runtime.mjs'], evidence: '.evidence/engine-perf/pf02c-impostor-runtime.json'},
  {name: 'impostor-lod-ab', command: NODE, args: ['tools/verify-impostor-lod.mjs'], evidence: '.evidence/engine-perf/pf02c-impostor-lod.json'},
  {name: 'compiler-sample', command: NODE, args: ['tools/verify-compiler-sample.mjs'], evidence: '.evidence/engine-perf/pf02a-compiler-sample.json'},
  {name: 'variant-switch', command: NODE, args: ['tools/verify-variant-switch.mjs'], evidence: '.evidence/engine-perf/pf02b-variant-switch.json'},
  {name: 'voxel-ao', command: NODE, args: ['tools/verify-voxel-ao.mjs'], evidence: '.evidence/engine-perf/pf04a-voxel-ao.json'},
  {name: 'mesh-ao', command: NODE, args: ['tools/verify-mesh-ao.mjs'], evidence: '.evidence/engine-perf/pf04b-mesh-ao.json'},
  {name: 'mesh-lightmap', command: NODE, args: ['tools/verify-mesh-lightmap.mjs'], evidence: '.evidence/engine-perf/pf04b-mesh-lightmap.json'},
  {name: 'static-pack-town', command: NODE, args: ['tools/verify-static-pack.mjs'], evidence: '.evidence/engine-perf/pf06-static-pack.json'},
  {name: 'static-pack-region', command: NODE, args: ['tools/verify-static-pack.mjs', '--page', 'region'], evidence: '.evidence/engine-perf/pf05-region-pack-runtime.json'},
  {name: 'sky-city', command: NODE, args: ['tools/verify-sky-city-region.mjs'], evidence: '.evidence/engine-perf/pf05-sky-city-region.json'},
  {name: 'underground', command: NODE, args: ['tools/verify-underground-region.mjs'], evidence: '.evidence/engine-perf/pf05-underground-region.json'},
];

const readBaseline = () => {
  if (!existsSync(BASELINE)) return null;
  try {
    return JSON.parse(readFileSync(BASELINE, 'utf8'));
  } catch {
    return null;
  }
};

const valueAt = (object, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);

const captureBaseline = (baseline, evidence) => {
  const next = structuredClone(baseline);
  for (const [stage, contract] of Object.entries(next.stages)) {
    if (!evidence[stage]) continue;
    for (const [path, entry] of Object.entries(contract.expect)) {
      const actual = valueAt(evidence[stage].data, path);
      if (typeof actual === 'number' || typeof actual === 'boolean' || typeof actual === 'string') {
        entry.value = actual;
      }
    }
  }
  return next;
};

const compareBaseline = (contract, data) => {
  const mismatches = [];
  for (const [path, entry] of Object.entries(contract.expect)) {
    const actual = valueAt(data, path);
    const tolerance = typeof entry.tolerance === 'number' ? entry.tolerance : 0;
    let ok;
    if (typeof entry.value === 'number') ok = typeof actual === 'number' && Math.abs(actual - entry.value) <= tolerance;
    else ok = actual === entry.value;
    if (!ok) mismatches.push({path, expected: entry.value, actual: actual ?? null, tolerance});
  }
  return mismatches;
};

const parseArgs = (argv) => {
  const only = [];
  let quick = false;
  let updateBaseline = false;
  let noBaseline = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--quick') quick = true;
    else if (arg === '--update-baseline') updateBaseline = true;
    else if (arg === '--no-baseline') noBaseline = true;
    else if (arg === '--only') {
      const value = argv[++index] ?? '';
      only.push(...value.split(',').map((item) => item.trim()).filter(Boolean));
    } else if (arg.startsWith('--only=')) {
      only.push(...arg.slice('--only='.length).split(',').map((item) => item.trim()).filter(Boolean));
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return {quick, only, updateBaseline, noBaseline};
};

const tail = (text, limit = 2400) => (text.length <= limit ? text : `…${text.slice(-limit)}`);

const readEvidence = (relative) => {
  const absolute = resolve(ROOT, relative);
  if (!existsSync(absolute)) return {exists: false};
  try {
    const json = JSON.parse(readFileSync(absolute, 'utf8'));
    if (Array.isArray(json)) {
      return {exists: true, ok: json.every((item) => item && item.ok !== false), count: json.length};
    }
    return {exists: true, ok: json.ok !== false, schema: json.schema ?? null};
  } catch (error) {
    return {exists: true, ok: false, error: error instanceof Error ? error.message : String(error)};
  }
};

const main = () => {
  const options = parseArgs(process.argv.slice(2));
  const stages = options.quick ? staticStages() : [...staticStages(), ...browserStages()];
  const selected = options.only.length > 0 ? stages.filter((stage) => options.only.includes(stage.name)) : stages;
  if (selected.length === 0) throw new Error('no stage matched --only');

  const baseline = readBaseline();
  const results = [];
  const startedAll = Date.now();
  for (const stage of selected) {
    const started = Date.now();
    const run = spawnSync(stage.command, stage.args, {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: stage.name === 'unit-suite' ? 900000 : 300000,
      maxBuffer: 64 * 1024 * 1024,
      env: {...process.env, CI: '1'},
    });
    const ms = Date.now() - started;
    const exitCode = run.status ?? (run.error ? 1 : 0);
    const evidenceRaw = stage.evidence ? readEvidence(stage.evidence) : null;
    const evidence = evidenceRaw;
    const evidenceData = stage.evidence && existsSync(resolve(ROOT, stage.evidence)) ? JSON.parse(readFileSync(resolve(ROOT, stage.evidence), 'utf8')) : null;
    const baselineContract = !options.noBaseline && baseline ? baseline.stages[stage.name] : null;
    const mismatches = baselineContract && evidenceData ? compareBaseline(baselineContract, evidenceData) : [];
    const passed = exitCode === 0 && (!evidence || evidence.ok !== false) && mismatches.length === 0;
    const result = {
      name: stage.name,
      command: [stage.command, ...stage.args].join(' '),
      status: passed ? 'pass' : 'fail',
      exitCode,
      ms,
      evidence,
      baseline: baselineContract ? {checked: mismatches.length === 0, mismatches} : null,
      outputTail: passed ? undefined : tail(`${run.stdout ?? ''}\n${run.stderr ?? ''}`),
    };
    results.push(result);
    const suffix = evidence && evidence.exists ? ` evidence=${evidence.ok ? 'ok' : 'bad'}` : '';
    console.log(`${passed ? 'PASS' : 'FAIL'} ${stage.name} (${(ms / 1000).toFixed(1)}s, exit ${exitCode})${suffix}`);
  }

  if (options.updateBaseline && baseline) {
    const evidenceByStage = {};
    for (const result of results) {
      if (!result.name || !baseline.stages[result.name]) continue;
      const contract = baseline.stages[result.name];
      const file = resolve(ROOT, contract.evidence);
      if (existsSync(file)) evidenceByStage[result.name] = {data: JSON.parse(readFileSync(file, 'utf8'))};
    }
    writeFileSync(
      BASELINE,
      `${JSON.stringify({...captureBaseline(baseline, evidenceByStage), candidateProfileFingerprint: PROFILE_FINGERPRINT, recordedAt: new Date().toISOString()}, null, 2)}\n`,
      'utf8',
    );
    console.log(`baseline updated → ${BASELINE}`);
    baseline.candidateProfileFingerprint = PROFILE_FINGERPRINT;
  }

  if (!options.noBaseline && baseline) {
    const stored = typeof baseline.candidateProfileFingerprint === 'string' ? baseline.candidateProfileFingerprint : null;
    const matches = stored !== null && stored === PROFILE_FINGERPRINT;
    results.push({
      name: 'baseline-profile',
      command: 'candidateProfileFingerprint(createCandidateProfile())',
      status: matches ? 'pass' : 'fail',
      exitCode: matches ? 0 : 1,
      ms: 0,
      evidence: null,
      baseline: {checked: matches, recorded: stored, current: PROFILE_FINGERPRINT},
      outputTail: matches
        ? undefined
        : `baseline profile fingerprint ${stored ?? '(missing)'} != current ${PROFILE_FINGERPRINT}; run --update-baseline after a deliberate profile change`,
    });
    console.log(`${matches ? 'PASS' : 'FAIL'} baseline-profile (fingerprint ${PROFILE_FINGERPRINT})`);
  }

  const failed = results.filter((result) => result.status !== 'pass');
  const report = {
    schema: 'town-engine-perf/candidate-verification@1',
    generatedAt: new Date().toISOString(),
    host: process.platform,
    node: process.version,
    quick: options.quick,
    elapsedMs: Date.now() - startedAll,
    summary: {total: results.length, passed: results.length - failed.length, failed: failed.length},
    stages: results,
    notes: [
      'Gates and functional WebGL evidence only: no stage measures frame rate.',
      'Browser stages run sequentially because this machine must not open two WebGL pages at once.',
      'A green run means the candidate modules still load and still match their own counters, not that the town holds 60/30 FPS.',
    ],
  };
  mkdirSync(dirname(EVIDENCE), {recursive: true});
  writeFileSync(EVIDENCE, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\n${report.summary.passed}/${report.summary.total} stages passed in ${(report.elapsedMs / 1000).toFixed(1)}s → ${EVIDENCE}`);
  if (failed.length > 0) {
    for (const item of failed) console.error(`failed: ${item.name}\n${item.outputTail ?? ''}`);
    process.exitCode = 1;
  }
};

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
