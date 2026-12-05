/* Deterministic registry for all currently manifested captured legacy domains.
 * Every chunk/URI is validated before becoming visible to the candidate host.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { validateChunk } from '../../../src/shared/world-v4/validate.ts';

const root = resolve('assets-source/world-v4/legacy');
const output = resolve(root, 'legacy-world.registry.json');
const chunks = readdirSync(root).filter((file) => file.endsWith('.chunk.json')).sort().map((file) => {
  const chunk = JSON.parse(readFileSync(resolve(root, file), 'utf8'));
  const report = validateChunk(chunk);
  if (!report.ok) throw new Error(`invalid chunk ${chunk.chunkId}: ${JSON.stringify(report.errors)}`);
  for (const asset of chunk.assets) {
    for (const lod of asset.visual.lods) assertLocalFile(lod.uri, `${chunk.chunkId}/${asset.assetId} LOD${lod.level}`);
    if (!asset.collision.uri.startsWith('unresolved://')) assertLocalFile(asset.collision.uri, `${chunk.chunkId}/${asset.assetId} collision`);
  }
  return {
    chunkId: chunk.chunkId,
    domainId: chunk.domainId,
    bounds: chunk.bounds,
    assets: chunk.assets.map(({ assetId, kind, revision, visual, collision, anchors }) => ({
      assetId, kind, revision, visual, collision, anchors,
    })),
    instances: chunk.instances,
  };
});

function assertLocalFile(uri, label) {
  if (uri.startsWith('/') || uri.includes('..') || uri.includes('\\')) throw new Error(`${label}: unsafe/non-relative URI ${uri}`);
  const path = resolve(root, uri);
  if (!path.startsWith(root + sep) || !existsSync(path)) throw new Error(`${label}: missing file ${uri}`);
}

const chunkIds = new Set();
const assetIds = new Set();
for (const chunk of chunks) {
  if (chunkIds.has(chunk.chunkId)) throw new Error(`duplicate chunk id ${chunk.chunkId}`);
  chunkIds.add(chunk.chunkId);
  for (const asset of chunk.assets) {
    if (assetIds.has(asset.assetId)) throw new Error(`duplicate asset id ${asset.assetId}`);
    assetIds.add(asset.assetId);
  }
}

const registry = { schemaVersion: 1, domainId: 'legacy-world', chunks };
writeFileSync(output, JSON.stringify(registry, null, 2) + '\n');
console.log(JSON.stringify({ output, chunks: chunks.length, assets: assetIds.size,
  instances: chunks.reduce((n, chunk) => n + chunk.instances.length, 0), domains: [...new Set(chunks.map((c) => c.domainId))].sort() }));
