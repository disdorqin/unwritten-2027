#!/usr/bin/env node
/**
 * B/M03 batch runner: real legacy builders -> GLB + world-v4 schema v1 chunks.
 *
 * Usage:
 *   node --import tsx tools/asset-pipeline/export-legacy/b-legacy-batch.mjs \
 *     [--spec tools/asset-pipeline/export-legacy/b-batch-assets.json] [--dry-run]
 *
 * Output is placed where A's CLI already looks:
 *   assets-source/world-v4/legacy/<chunkId>.chunk.json
 *   assets-source/world-v4/legacy/glb/<uw.*>.glb
 *   assets-source/world-v4/legacy/collision/<uw.*>.collision.json (explicit only)
 *   assets-source/world-v4/legacy/b-export-report.json
 *
 * Nothing is mounted into the live 3.x world. No claim of migration completion.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { exportOne, writeChunks, ROOT } from './b-legacy-common.mjs';

const argv = process.argv.slice(2);
const value = (flag, fallback) => {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const dryRun = argv.includes('--dry-run');
const specPath = resolve(ROOT, value('--spec', 'tools/asset-pipeline/export-legacy/b-batch-assets.json'));
if (!existsSync(specPath)) throw new Error(`spec not found: ${specPath}`);
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const outDir = resolve(ROOT, spec.outDir ?? 'assets-source/world-v4/legacy');

if (dryRun) {
  process.stdout.write(JSON.stringify({
    mode: 'dry-run',
    entries: spec.entries.length,
    blocked: spec.blocked.length,
    outDir: relative(ROOT, outDir),
    ids: spec.entries.map((e) => `${e.domainId}/${e.chunkId}/${e.semantic}`),
  }, null, 2) + '\n');
  process.exit(0);
}

const results = [];
const failures = [];
for (const entry of spec.entries) {
  try {
    const r = await exportOne(entry, outDir);
    results.push(r);
    const d = r.diagnostics;
    process.stdout.write(
      `OK   ${d.assetId}  ${String(d.glbBytes).padStart(9)}B  ` +
      `mesh=${d.nodes.meshes} inst=${d.nodes.instanced} coll=${d.collisionSource} ` +
      `anchors=${d.anchors} warn=${d.warnings.length}\n`,
    );
    for (const w of d.warnings) process.stdout.write(`       warn: ${w}\n`);
    if (entry.note) process.stdout.write(`       note: ${entry.note}\n`);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    failures.push({ entry, reason });
    process.stdout.write(`FAIL ${entry.module}#${entry.export}: ${reason}\n`);
  }
}

const chunks = results.length ? writeChunks(results, outDir) : [];
const report = {
  schemaVersion: 1,
  tool: 'B/legacy-migration b-legacy-batch',
  contract: 'world-v4 schema v1 (A origin/v4-engine@48394dc6)',
  baseSHA: '53992122f72afcbb0922f275f969bb5f4e229fbf',
  status: 'exported-not-integrated',
  live: 'UNVERIFIED',
  honestyNote: 'GLB = visual mesh only. Collision/anchors only when explicitly supplied by the real builder. No mount, no authority, no live-world claim.',
  counts: { attempted: spec.entries.length, exported: results.length, failed: failures.length, blocked: spec.blocked.length },
  chunks,
  diagnostics: results.map((r) => r.diagnostics),
  failures: failures.map((f) => ({ module: f.entry.module, export: f.entry.export, reason: f.reason })),
  blocked: spec.blocked,
};
const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'b-export-report.json'), JSON.stringify(report, null, 2) + '\n');
process.stdout.write(`\nsummary exported=${results.length}/${spec.entries.length} chunks=${chunks.length} failures=${failures.length}\n`);
if (failures.length) process.exitCode = 1;
