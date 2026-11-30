/** Checks that the candidate documents only reference evidence that exists.
 *
 * The lane keeps a single progress card plus the engine README and the handoff
 * document. Drift between "we claim X" and "the file exists" is the cheapest
 * kind of false claim to catch, so it is a gate:
 *
 * 1. every `.evidence/...` path mentioned in those documents must exist and
 *    must not carry `ok:false`;
 * 2. every token written as a commit (提交 `<sha>`) must resolve;
 * 3. the baseline stage list, the verifier's browser stages and the README's
 *    validator count must agree;
 * 4. local paths cited by the handoff (including `file.ts:line` anchors) must
 *    still exist at the cited place;
 * 5. the README engine-defaults table must spell the values that
 *    `assets/option-defaults.ts` declares.
 */
import {execSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';

import {candidateProfileFingerprint, createCandidateProfile} from './voxel-tavern/town-blockout/engine-perf/candidate-profile.ts';
import {PERF_OPTION_DEFAULTS} from './voxel-tavern/town-blockout/engine-perf/assets/option-defaults.ts';

const ENGINE = 'tools/voxel-tavern/town-blockout/engine-perf';
const DOCS = [
  `${ENGINE}/README.md`,
  'docs/交流区/现役/3.3-Friend1-性能引擎候选交接.md',
  'docs/交流区/现役/3.3-Friend1-性能引擎进度卡.md',
];
const BASELINE = `${ENGINE}/evidence-baseline.json`;
const VERIFIER = 'tools/verify-engine-perf-candidate.mjs';
const HANDOFF = 'docs/交流区/现役/3.3-Friend1-性能引擎候选交接.md';

const EVIDENCE = /\.evidence\/engine-perf\/([A-Za-z0-9._-]+\.json)/g;
const DOCUMENTED_COMMIT = /(?:代码)?提交\s*`([0-9a-f]{7,40})`/g;
const LOCAL_PATH = /`((?:tools|docs|src)\/[^`\s:]+)(?::(\d+))?`/g;

// Anchors the handoff cites by line number. They are the only line-coupled
// claims in the document, so they get an explicit guard.
const ANCHORS = [
  {path: 'tools/voxel-tavern/town-blockout/viewer.ts', line: 502, contains: 'createTownViewBatches'},
  {path: 'tools/voxel-tavern/town-blockout/viewer.ts', line: 504, contains: 'viewBatches.group'},
  {path: 'tools/voxel-tavern/town-blockout/viewer.ts', line: 4610, contains: 'viewBatches.warm'},
  {path: 'tools/voxel-tavern/town-blockout/viewer.ts', line: 4613, contains: 'viewBatches.update'},
  {path: 'tools/voxel-tavern/town-blockout/sky-city.ts', line: 92, contains: 'mountSkyCity'},
];

const problems = [];
let evidenceRefs = 0;
let citedPaths = 0;
const commits = new Set();

for (const path of DOCS) {
  if (!existsSync(path)) {
    problems.push(`missing document: ${path}`);
    continue;
  }
  const text = readFileSync(path, 'utf8');
  for (const match of text.matchAll(EVIDENCE)) {
    evidenceRefs += 1;
    const file = `.evidence/engine-perf/${match[1]}`;
    if (!existsSync(file)) {
      problems.push(`${path}: missing evidence ${file}`);
      continue;
    }
    try {
      const json = JSON.parse(readFileSync(file, 'utf8'));
      if (json && !Array.isArray(json) && json.ok === false) problems.push(`${file}: ok:false`);
    } catch (error) {
      problems.push(`${file}: unreadable (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  for (const match of text.matchAll(DOCUMENTED_COMMIT)) commits.add(match[1]);
}

// The progress card records SHAs as the third table column (工作包｜状态｜SHA｜
// 内容), which is a different shape from "提交 `<sha>`".
const CARD = 'docs/交流区/现役/3.3-Friend1-性能引擎进度卡.md';
if (existsSync(CARD)) {
  for (const match of readFileSync(CARD, 'utf8').matchAll(/^\|[^|\n]+\|[^|\n]+\| ([0-9a-f]{8}) \|/gm)) commits.add(match[1]);
}

// 3. Baseline / verifier / README stage agreement.
let browserStages = [];
if (!existsSync(VERIFIER)) {
  problems.push(`missing verifier: ${VERIFIER}`);
} else {
  const source = readFileSync(VERIFIER, 'utf8');
  const start = source.indexOf('browserStages =');
  const end = source.indexOf('const stages', start);
  const browserBlock = source.slice(start, end === -1 ? undefined : end);
  for (const match of browserBlock.matchAll(/name: '([a-z0-9-]+)'/g)) browserStages.push(match[1]);
}

let baselineStages = [];
let baselineProfileFingerprint = null;
if (!existsSync(BASELINE)) {
  problems.push(`missing baseline: ${BASELINE}`);
} else {
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
  baselineStages = Object.keys(baseline.stages ?? {});
  baselineProfileFingerprint =
    typeof baseline.candidateProfileFingerprint === 'string' ? baseline.candidateProfileFingerprint : null;
  // The counters in the baseline were recorded under a specific candidate policy.
  // If budgets/LOD/residency change, the old counters describe a different policy.
  const profileFingerprint = candidateProfileFingerprint(createCandidateProfile());
  if (baselineProfileFingerprint === null) {
    problems.push('baseline is missing candidateProfileFingerprint (re-record with --update-baseline)');
  } else if (baselineProfileFingerprint !== profileFingerprint) {
    problems.push(
      `baseline profile fingerprint ${baselineProfileFingerprint} != current ${profileFingerprint} (re-record with --update-baseline)`,
    );
  }
}

if (browserStages.length !== baselineStages.length) {
  problems.push(`baseline has ${baselineStages.length} stages but the verifier defines ${browserStages.length}`);
}
for (const name of browserStages) {
  if (!baselineStages.includes(name)) problems.push(`baseline is missing browser stage ${name}`);
}
for (const name of baselineStages) {
  if (!browserStages.includes(name)) problems.push(`baseline has unknown browser stage ${name}`);
}

const readme = existsSync(DOCS[0]) ? readFileSync(DOCS[0], 'utf8') : '';
const countMatch = readme.match(/(\d+)\s*个真实 WebGL 校验器/);
if (!countMatch) problems.push('README lost the "N 个真实 WebGL 校验器" claim');
else if (Number(countMatch[1]) !== browserStages.length) {
  problems.push(`README claims ${countMatch[1]} WebGL validators but the verifier defines ${browserStages.length}`);
}

// 4. Local paths cited by the handoff.
if (existsSync(HANDOFF)) {
  for (const match of readFileSync(HANDOFF, 'utf8').matchAll(LOCAL_PATH)) {
    const target = match[1];
    if (/[*<>…]/.test(target)) continue;
    citedPaths += 1;
    if (!existsSync(target)) problems.push(`handoff cites missing path ${target}`);
  }
}

for (const anchor of ANCHORS) {
  if (!existsSync(anchor.path)) {
    problems.push(`anchor file missing: ${anchor.path}`);
    continue;
  }
  const lines = readFileSync(anchor.path, 'utf8').split('\n');
  const line = lines[anchor.line - 1];
  if (line === undefined) problems.push(`anchor line out of range: ${anchor.path}:${anchor.line}`);
  else if (!line.includes(anchor.contains)) problems.push(`anchor drifted: ${anchor.path}:${anchor.line} no longer contains "${anchor.contains}"`);
}

// The handoff §1 table cites files relative to the engine directory; resolve
// those bare prefixes so a missing module is caught like a missing document.
const ENGINE_SUBDIR = /^(adapters|assets|rendering|streaming|core|cache|physics|simulation|metrics)\//;

const resolvePackageToken = (token) => {
  if (token.includes('*')) return undefined;
  const first = (token.startsWith('node ') ? token.slice(5) : token).split(' ')[0];
  if (first.startsWith('engine-perf/')) return {kind: 'code', path: `tools/voxel-tavern/town-blockout/${first}`};
  if (ENGINE_SUBDIR.test(first)) return {kind: 'code', path: `${ENGINE}/${first}`};
  if (first.startsWith('tests/') || first.startsWith('tools/')) return {kind: 'code', path: first};
  if (first.startsWith('.evidence/')) return {kind: 'evidence', path: first};
  if (/^[A-Za-z0-9._-]+\.(json|png)$/.test(first)) return {kind: 'evidence', path: `.evidence/engine-perf/${first}`};
  return undefined;
};

const isTracked = (path) => {
  try {
    execSync(`git ls-files --error-unmatch "${path}"`, {stdio: 'ignore'});
    return true;
  } catch {
    return false;
  }
};

// 5. The handoff §1 package table must point at real files/tests/evidence and
//    every package row must carry at least one machine-checkable reference.
let packageRows = 0;
let packageTargets = 0;
if (existsSync(HANDOFF)) {
  const handoffLines = readFileSync(HANDOFF, 'utf8').split('\n');
  const start = handoffLines.findIndex((line) => line.startsWith('## 1.'));
  const end = handoffLines.findIndex((line, index) => index > start && line.startsWith('## 2.'));
  for (const line of handoffLines.slice(start < 0 ? 0 : start, end < 0 ? handoffLines.length : end)) {
    if (!line.startsWith('| PF')) continue;
    packageRows += 1;
    let rowTargets = 0;
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const resolvedTarget = resolvePackageToken(match[1]);
      if (!resolvedTarget) continue;
      rowTargets += 1;
      packageTargets += 1;
      const present =
        resolvedTarget.kind === 'evidence'
          ? existsSync(resolvedTarget.path)
          : existsSync(resolvedTarget.path) && isTracked(resolvedTarget.path);
      if (!present) problems.push(`handoff §1 ${resolvedTarget.kind} missing: ${resolvedTarget.path} (from "${match[1]}")`);
    }
    if (rowTargets === 0) problems.push(`handoff §1 row has no machine-checkable path: ${line.slice(0, 48)}…`);
  }
}

// 6. Every completed row of the progress card must cite something checkable
//    (evidence file, test, tool or engine module) that resolves right now.
let completedRows = 0;
let completedRowRefs = 0;
if (existsSync(CARD)) {
  for (const line of readFileSync(CARD, 'utf8').split('\n')) {
    if (!line.startsWith('| ')) continue;
    const cells = line.split('|').map((cell) => cell.trim());
    if (cells.length < 4 || !cells[2].includes('完成')) continue;
    completedRows += 1;
    let rowRefs = 0;
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const resolvedTarget = resolvePackageToken(match[1]);
      if (!resolvedTarget) continue;
      rowRefs += 1;
      completedRowRefs += 1;
      const present =
        resolvedTarget.kind === 'evidence'
          ? existsSync(resolvedTarget.path)
          : existsSync(resolvedTarget.path) && isTracked(resolvedTarget.path);
      if (!present) problems.push(`card ${resolvedTarget.kind} missing: ${resolvedTarget.path} (from "${match[1]}")`);
    }
    if (rowRefs === 0) problems.push(`card completed row has no checkable reference: ${cells[1].slice(0, 40)}`);
  }
}

// 7. The engine-defaults table in the README must spell the values that
//    `assets/option-defaults.ts` declares. The unit test pins the module to the
//    real consumers; this check pins the prose to the module, so a doc edit
//    cannot silently advertise a different budget than the code ships.
const defaults = PERF_OPTION_DEFAULTS;
const DEFAULTS_TABLE = [
  ['cellSize', `| \`cellSize\` | ${defaults.cellSize}m |`],
  [
    'residency',
    `| \`residency\` | near ${defaults.residency.near} / middle ${defaults.residency.middle} / far ${defaults.residency.far} / hysteresis ${defaults.residency.hysteresis} / simulation ${defaults.residency.simulation} |`,
  ],
  [
    'compile',
    `| \`compile\` | minMergeMembers ${defaults.compile.minMergeMembers} / maxTriangles ${defaults.compile.maxTrianglesPerBatch} / maxMembers ${defaults.compile.maxMembersPerBatch} / maxInstances ${defaults.compile.maxInstancesPerBatch} |`,
  ],
  [
    'impostor',
    `| \`impostor\` | full ${defaults.impostor.fullDetailPx}px / impostor ${defaults.impostor.impostorPx}px / hysteresis ${defaults.impostor.hysteresis} |`,
  ],
];
let defaultsRows = 0;
const readmeText = existsSync(`${ENGINE}/README.md`) ? readFileSync(`${ENGINE}/README.md`, 'utf8') : '';
for (const [group, expected] of DEFAULTS_TABLE) {
  if (readmeText.includes(expected)) {
    defaultsRows += 1;
  } else {
    problems.push(`README engine defaults drifted for ${group}: expected ${expected.slice(0, 120)}`);
  }
}

let resolved = 0;
for (const sha of [...commits].sort()) {
  try {
    // Windows shells treat `^` in `^{commit}` as an escape character, so the
    // plain object check is used; a tree/blob SHA would still resolve, which is
    // acceptable for "this token names an object the repo knows".
    execSync(`git cat-file -e ${sha}`, {stdio: 'ignore'});
    resolved += 1;
  } catch {
    problems.push(`documented commit does not exist: ${sha}`);
  }
}

const result = {
  schema: 'town-engine-perf/docs-audit@1',
  ok: problems.length === 0,
  documents: DOCS.length,
  evidenceRefs,
  citedPaths,
  anchors: ANCHORS.length,
  documentedCommits: commits.size,
  resolvedCommits: resolved,
  browserStages: browserStages.length,
  baselineStages: baselineStages.length,
  baselineProfileFingerprint,
  packageRows,
  packageTargets,
  completedRows,
  completedRowRefs,
  defaultsRows,
  problems,
};
console.log(JSON.stringify(result, null, 2));
if (problems.length > 0) process.exitCode = 1;
