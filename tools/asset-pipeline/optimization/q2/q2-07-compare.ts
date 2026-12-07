import { readFileSync, writeFileSync } from 'node:fs';
import { buildDeviceComparison, formatDeviceComparisonReport, type DeviceRunInput } from '../../../../src/client/engine/diagnostics/q2/device-comparison';

function fail(message: string): never {
  throw new Error(message);
}

const paths = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const outIndex = process.argv.indexOf('--out');
const outputPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
if (paths.length === 0) fail('usage: q2-07-compare.ts <run.json> [more.json] [--out <file>]');

const runs: DeviceRunInput[] = [];
for (const path of paths) {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as DeviceRunInput;
  if (!Array.isArray(parsed.samples) || typeof parsed.runId !== 'string' || typeof parsed.phase !== 'string') {
    fail(`invalid device run: ${path}`);
  }
  runs.push(parsed);
}
const report = formatDeviceComparisonReport(buildDeviceComparison(runs));
if (outputPath) writeFileSync(outputPath, `${report}\n`, 'utf8');
else process.stdout.write(`${report}\n`);
