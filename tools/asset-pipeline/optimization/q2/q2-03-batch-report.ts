import { readFileSync, writeFileSync } from 'node:fs';
import { buildInstancingPlan, formatInstancingReport, type ChunkDescriptorInput } from '../../../../src/client/engine/rendering/q2/instancing-plan';

function fail(message: string): never {
  throw new Error(message);
}

const paths = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const outIndex = process.argv.indexOf('--out');
const outputPath = outIndex >= 0 ? process.argv[outIndex + 1] : undefined;
if (paths.length === 0) fail('usage: q2-03-batch-report.ts <chunk.json> [more.json] [--out <file>]');

const chunks: ChunkDescriptorInput[] = [];
for (const path of paths) {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as ChunkDescriptorInput;
  if (!Array.isArray(parsed.assets) || !Array.isArray(parsed.instances) || typeof parsed.chunkId !== 'string') {
    fail(`invalid chunk descriptor: ${path}`);
  }
  chunks.push(parsed);
}
const report = formatInstancingReport(buildInstancingPlan(chunks, { cellSize: 32, preserveBoundary: true }), paths);
if (outputPath) writeFileSync(outputPath, report, 'utf8');
else process.stdout.write(`${report}\n`);
