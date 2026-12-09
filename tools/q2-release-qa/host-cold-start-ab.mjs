// Q2 cold-start A/B on the one formal 4.0 entry (v4-slice.html).
//
// Runs host-perf.mjs 3 times per arm, alternating default covered startup with
// ?prewarm=off so server/browser drift does not favour one arm. Each run is a
// fresh browser process and HTTP cache; OS/driver shader caches are NOT cleared
// (stated in the summary, because that is what a returning player has).
//
// Usage: node tools/q2-release-qa/host-cold-start-ab.mjs --url http://127.0.0.1:8090/ [--steady-ms 60000] [--out dir]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const url = arg('url', 'http://127.0.0.1:8090/');
const steadyMs = arg('steady-ms', '60000');
const runs = Number(arg('runs', '3'));
const out = resolve(arg('out', resolve('artifacts/q2-cold-start-ab', new Date().toISOString().replace(/:/g, '-'))));
mkdirSync(out, { recursive: true });
const order = [];
for (let i = 1; i <= runs; i++) { order.push({ arm: 'default', i }); order.push({ arm: 'off', i }); }
const results = [];
for (const run of order) {
  const dir = resolve(out, `${run.arm}-${run.i}`);
  const cli = ['tools/q2-release-qa/host-perf.mjs', '--url', url, '--label', `${run.arm}-${run.i}`, '--steady-ms', steadyMs, '--out', dir];
  if (run.arm === 'off') cli.push('--prewarm', 'off');
  const started = Date.now();
  const proc = spawnSync(process.execPath, cli, { cwd: resolve('.'), encoding: 'utf8', timeout: 600000 });
  let report = null;
  try { report = JSON.parse(readFileSync(resolve(dir, 'host-perf.json'), 'utf8')); } catch { /* recorded below */ }
  const steady = report?.phases?.find((p) => p.phase === 'steady-60s');
  const turn = report?.phases?.find((p) => p.phase === 'first-360');
  results.push({
    arm: run.arm, run: run.i, exit: proc.status, elapsedMs: Date.now() - started,
    startupMs: report?.startupMs ?? null, coverClearedMs: report?.coverClearedMs ?? null,
    firstMountedMs: report?.firstMountedMs ?? null, contentSettledMs: report?.contentSettledMs ?? null,
    firstPlayableMs: report?.firstPlayableMs ?? null, coverToContentMs: report?.coverToContentMs ?? null,
    prewarm: report?.startupPrewarm ?? null,
    draws: report?.samplerAfterStartup?.draws ?? null, triangles: report?.samplerAfterStartup?.triangles ?? null,
    backend: report?.samplerAfterStartup?.backend ?? null,
    steady, turn: report?.turn ?? null, turnPhase: turn ?? null,
    httpErrors: report?.httpErrors ?? [], errors: report?.errors ?? [], fatal: report?.fatal ?? null,
    stderr: proc.status === 0 ? null : String(proc.stderr ?? '').slice(-600),
  });
  process.stdout.write(`${run.arm}-${run.i}: startup ${results.at(-1).startupMs}ms cover ${results.at(-1).coverClearedMs}ms playable ${results.at(-1).firstPlayableMs}ms prewarm ${JSON.stringify(results.at(-1).prewarm)} turn max ${turn?.max ?? null}ms\n`);
}
const armSummary = (arm) => {
  const rows = results.filter((r) => r.arm === arm);
  const nums = (key) => rows.map((r) => r[key]).filter((v) => typeof v === 'number');
  const med = (arr) => arr.length ? [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)] : null;
  return {
    runs: rows.length,
    prewarmTerminal: rows.map((r) => r.prewarm),
    startupMs: nums('startupMs'), coverClearedMs: nums('coverClearedMs'), firstPlayableMs: nums('firstPlayableMs'),
    coverToContentMs: nums('coverToContentMs'),
    steadyP95: rows.map((r) => r.steady?.p95).filter((v) => typeof v === 'number'),
    steadyP99: rows.map((r) => r.steady?.p99).filter((v) => typeof v === 'number'),
    steadyMax: rows.map((r) => r.steady?.max).filter((v) => typeof v === 'number'),
    turnMax: rows.map((r) => r.turnPhase?.max).filter((v) => typeof v === 'number'),
    turnCoveredDegrees: rows.map((r) => r.turn?.coveredDegrees ?? null),
    medianStartupMs: med(nums('startupMs')), medianCoverMs: med(nums('coverClearedMs')),
    medianPlayableMs: med(nums('firstPlayableMs')), medianCoverToContentMs: med(nums('coverToContentMs')),
    medianSteadyP95: med(rows.map((r) => r.steady?.p95).filter((v) => typeof v === 'number')),
    medianTurnMax: med(rows.map((r) => r.turnPhase?.max).filter((v) => typeof v === 'number')),
    zeroStepFailures: rows.filter((r) => r.prewarm?.status === 'failed' && (r.prewarm?.steps ?? 0) === 0).length,
  };
};
const summary = {
  scope: 'v4-slice formal entry, 1280x720, headless Chrome, same host process; fresh browser + HTTP cache per run; OS/driver shader caches retained',
  url, steadyMs, hostCodeSha: process.env.Q2_HOST_SHA ?? null, dCandidateSha: process.env.Q2_D_SHA ?? null,
  cacheState: 'browser cold, HTTP cache cold, OS/driver shader cache warm (not cleared)',
  arms: { default: armSummary('default'), off: armSummary('off') }, results,
};
writeFileSync(resolve(out, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ out, default: summary.arms.default, off: summary.arms.off }, null, 1));
