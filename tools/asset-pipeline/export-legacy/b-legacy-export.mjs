#!/usr/bin/env node
/**
 * B-owned legacy single-asset exporter (M03) — now uses the SAME schema-v1 core
 * as the batch runner. Kept for one-off builder probes and regression checks.
 *
 * Usage:
 *   node --import tsx tools/asset-pipeline/export-legacy/b-legacy-export.mjs \
 *     --module tools/voxel-tavern/town-blockout/town-fill-north.ts \
 *     --export mountTownFillNorth --semantic town-fill-north \
 *     --domainId town --chunkId town-core \
 *     --out assets-source/world-v4/legacy [--call mount|factory|install-height]
 *
 * Output: one <chunkId>.chunk.json + GLB (+ explicit collision when supplied).
 * No live-world mount, no authority claim. See b-legacy-common.mjs for rules.
 */
import { resolve } from 'node:path';
import { exportOne, writeChunks, ROOT, SCHEMA_VERSION } from './b-legacy-common.mjs';

const argv = process.argv.slice(2);
const value = (flag, fallback) => {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const required = ['--module', '--export', '--semantic', '--domainId', '--chunkId'];
for (const flag of required) {
  if (!value(flag, '')) {
    console.error(`missing ${flag}`);
    process.exit(2);
  }
}

const spec = {
  module: value('--module', ''),
  export: value('--export', ''),
  semantic: value('--semantic', ''),
  domainId: value('--domainId', ''),
  chunkId: value('--chunkId', ''),
  call: value('--call', 'mount'),
  heightAt: value('--heightAt', 'real'),
  licenseId: value('--licenseId', 'MIT'),
  ordinal: Number(value('--ordinal', '1')),
};
const outDir = resolve(ROOT, value('--out', 'assets-source/world-v4/legacy'));

try {
  const result = await exportOne(spec, outDir);
  const chunks = writeChunks([result], outDir);
  console.log(JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    assetId: result.asset.assetId,
    chunk: chunks[0],
    diagnostics: result.diagnostics,
    status: 'exported-not-integrated',
    live: 'UNVERIFIED',
  }, null, 2));
} catch (e) {
  console.error('export failed:', e instanceof Error ? e.message : String(e));
  process.exit(3);
}
