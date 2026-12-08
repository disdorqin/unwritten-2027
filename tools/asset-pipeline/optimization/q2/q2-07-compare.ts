import { readFileSync, writeFileSync } from 'node:fs';
import { buildDeviceComparison, formatDeviceComparisonReport, type DeviceRunInput } from '../../../../src/client/engine/diagnostics/q2/device-comparison';
import { assessScenarioCoverage, summarizeScenario, type ScenarioInput } from '../../../../src/client/engine/diagnostics/q2/scenario-capture';

function fail(message: string): never {
  throw new Error(message);
}

const paths: string[] = [];
let scenarios = false;
let outputPath: string | undefined;
for (let index = 2; index < process.argv.length; index++) {
  const arg = process.argv[index]!;
  if (arg === '--scenarios') scenarios = true;
  else if (arg === '--out') {
    outputPath = process.argv[++index];
    if (!outputPath || outputPath.startsWith('--')) fail('expected a path after --out');
  } else if (arg.startsWith('--')) fail('unknown option ' + arg);
  else paths.push(arg);
}
if (!paths.length) fail('usage: q2-07-compare.ts [--scenarios] <run.json> [more.json] [--out <file>]');

const runs: DeviceRunInput[] = [];
const captures: ScenarioInput[] = [];
for (const path of paths) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (scenarios) {
    for (const capture of Array.isArray(parsed) ? parsed : [parsed]) {
      if (!Array.isArray(capture?.frames) || !Number.isSafeInteger(capture.iteration) || capture.iteration < 1 ||
        typeof capture.sessionId !== 'string' || !capture.sessionId ||
        !['cold-start', 'cold-turn', 'hot-turn', 'steady', 'roundtrip'].includes(capture.phase)) fail(`invalid scenario capture: ${path}`);
      captures.push(capture);
    }
  } else {
    if (!Array.isArray(parsed?.samples) || typeof parsed.runId !== 'string' || typeof parsed.phase !== 'string') fail(`invalid device run: ${path}`);
    runs.push(parsed);
  }
}
const summaries = captures.map(summarizeScenario);
const report = scenarios
  ? JSON.stringify({ runs: summaries, coverage: assessScenarioCoverage(summaries) }, null, 2)
  : formatDeviceComparisonReport(buildDeviceComparison(runs));
if (outputPath) writeFileSync(outputPath, `${report}\n`, 'utf8');
else process.stdout.write(`${report}\n`);
