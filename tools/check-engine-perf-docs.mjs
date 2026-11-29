/** Checks that the candidate documents only reference evidence that exists.
 *
 * The lane keeps a single progress card plus the engine README and the handoff
 * document. Drift between "we claim X" and "the file exists" is the cheapest
 * kind of false claim to catch, so it is a gate: every `.evidence/...` path
 * mentioned in those documents must exist and must not carry `ok:false`, and
 * every token written as a commit (提交 `<sha>` / 代码提交 `<sha>`) must resolve
 * in this repository.
 */
import {execSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';

const DOCS = [
  'tools/voxel-tavern/town-blockout/engine-perf/README.md',
  'docs/交流区/现役/3.3-Friend1-性能引擎候选交接.md',
  'docs/交流区/现役/3.3-Friend1-性能引擎进度卡.md',
];

const EVIDENCE = /\.evidence\/engine-perf\/([A-Za-z0-9._-]+\.json)/g;
const DOCUMENTED_COMMIT = /(?:代码)?提交\s*`([0-9a-f]{7,40})`/g;

const problems = [];
let evidenceRefs = 0;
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

let resolved = 0;
for (const sha of [...commits].sort()) {
  try {
    execSync(`git cat-file -e ${sha}^{commit}`, {stdio: 'ignore'});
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
  documentedCommits: commits.size,
  resolvedCommits: resolved,
  problems,
};
console.log(JSON.stringify(result, null, 2));
if (problems.length > 0) process.exitCode = 1;
