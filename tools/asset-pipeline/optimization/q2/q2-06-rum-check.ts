import { readFileSync, writeFileSync } from 'node:fs';
import { createTelemetryReceiver, validateTelemetryBody } from '../../../../src/client/engine/diagnostics/q2/rum-endpoint';

function fail(message: string): never {
  throw new Error(message);
}

const inputPath = process.argv[2];
if (!inputPath) fail('usage: q2-06-rum-check.ts <aggregate.ndjson> [--out <file>]');
const outIndex = process.argv.indexOf('--out');
const outputPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
const lines = readFileSync(inputPath, 'utf8').split(/\r?\n/).filter((line) => line.length > 0);

const byType = new Map<string, number>();
const byRegion = new Map<string, number>();
let valid = 0;
let invalid = 0;
for (const line of lines) {
  const result = validateTelemetryBody(line);
  if (!result.ok || !result.envelope) { invalid++; continue; }
  valid++;
  byType.set(result.envelope.type, (byType.get(result.envelope.type) ?? 0) + 1);
  byRegion.set(result.envelope.regionGroup, (byRegion.get(result.envelope.regionGroup) ?? 0) + 1);
}
const receiver = createTelemetryReceiver({ maxAggregateLines: lines.length + 1 });
let accepted = 0;
let rejected = 0;
for (const line of lines) {
  const result = receiver.handle({ bodyText: line, contentType: 'application/json', nowMs: 1_700_000_000_000 });
  if (result.status === 204) accepted++;
  else rejected++;
}
const sortedTypes = [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]));
const sortedRegions = [...byRegion.entries()].sort((a, b) => a[0].localeCompare(b[0]));
const report = [
  'Q2-06 UW-RUM offline NDJSON check',
  `input=${inputPath} lines=${lines.length} valid=${valid} invalid=${invalid}`,
  `receiver accepted=${accepted} rejected=${rejected} aggregateLines=${receiver.stats().aggregateLines}`,
  `byType=${sortedTypes.map(([key, count]) => `${key}:${count}`).join(',') || 'none'}`,
  `byRegion=${sortedRegions.map(([key, count]) => `${key}:${count}`).join(',') || 'none'}`,
  'No chat, token, exact coordinate, full URL, IP or raw payload is stored in this report.',
].join('\n');
if (outputPath) writeFileSync(outputPath, `${report}\n`, 'utf8');
else process.stdout.write(`${report}\n`);
