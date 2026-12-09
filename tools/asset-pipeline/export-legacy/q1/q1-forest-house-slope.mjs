/** Q1 forest-house slope evidence (F1B).
 *
 * The 3.x JX6 receipt records old-town:70:229 as built, while the 4.0 D status
 * says the forest residence is still excluded by the slope gate. This probe
 * mounts the current canonical terrain grid, runs the real district builder and
 * measures the exact 3x3 edge heights the gate uses. It creates no house asset
 * and does not lower the gate.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Group } from 'three';
import { createTerrainGrid } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { addDistrictHousing } from '../../../voxel-tavern/town-blockout/district-layout.ts';

const ROOT = new URL('../../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT));
const text = (path) => read(path).toString('utf8').replaceAll('\r\n', '\n');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const textSha = (path) => sha(Buffer.from(text(path)));
const address = '70:229', id = 'old-town:' + address;
const grid = createTerrainGrid();
const group = new Group();
// Pin the lot back to its original address to measure the raw slope rejection;
// the production builder relocates it via forestSlopeHouseRelocations.
const result = addDistrictHousing(group, grid, () => false, () => false, undefined, new Map([[address, [70, 229]]]));
const site = result.sites.find((s) => s.id === id);
const rejection = result.rejectedHomes.find((r) => r.id === id);
const x = 70, n = 229, w = 9.2, d = 8.1;
const orientation = (label, width, depth) => {
  const heights = [];
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) heights.push(grid.heightAt(x + i * (width / 2 + 1), n + j * (depth / 2 + 1)));
  return { label, footprint: [width, depth], heights: heights.map((h) => Math.round(h * 1e6) / 1e6), min: Math.min(...heights), max: Math.max(...heights), range: Math.max(...heights) - Math.min(...heights) };
};
const orientations = [orientation('builder-default', w, d), orientation('rotated', d, w)];
// The neighborhood source list (district-layout.ts forest theme). Site records
// do not carry the theme, so map each authored point to its built/rejected id.
const forestPoints = [[110,277],[133,266],[149,281],[172,282],[191,282],[216,280],[128,247],[131,218],[117,202],[101,184],[105,152],[96,239],[70,229],[63,194],[85,287],[111,307],[147,320],[172,323],[191,325]];
const builtAt = new Set(result.sites.map((s) => `${s.x}:${s.n}`));
const rejectedById = new Map(result.rejectedHomes.map((r) => [r.id, r]));
const forestZonePoints = forestPoints.map(([e, n]) => {
  const pointId = `old-town:${e}:${n}`, rejection = rejectedById.get(pointId);
  const status = rejection ? 'rejected' : builtAt.has(`${e}:${n}`) ? 'built' : 'relocated';
  return { id: pointId, location: [e, n], status, reason: rejection?.reason ?? null };
});
const jx6 = 'docs/交流区/GPT/分区一冲刺候选/JX6现役逐户复验/jx6-75859a0-52-home-lanterns.json';
const dStatus = 'docs/交流区/现役/D-长期施工状态.md';
const document = {
  schemaVersion: 1, candidateOnly: true, authority: 'none',
  scope: 'Current canonical terrain slope evidence for one forest-zone house. No asset, terrain edit or lowered gate.',
  subject: { id, address, zone: 'forest', location: [x, n] },
  currentTerrain: { source: 'tools/voxel-tavern/town-blockout/terrain.ts createTerrainGrid', sampler: 'grid.heightAt', gate: { rule: 'max(edge heights)-min(edge heights) > 5.3 => reject slope', thresholdMetres: 5.3 } },
  orientations,
  builderResult: { built: !!site, site: site ?? null, rejection: rejection ?? null, totalSites: result.sites.length, totalRejected: result.rejectedHomes.length },
  forestZone: {
    points: forestZonePoints,
    built: forestZonePoints.filter((p) => p.status === 'built').length,
    rejected: forestZonePoints.filter((p) => p.status === 'rejected').length,
    portals: (result.housePortals ?? []).filter((p) => String(p.id ?? p.houseId ?? '').includes('70:229')),
  },
  conflict: {
    jx6Receipt: { path: jx6, sha256: textSha(jx6), role: '3.x built-house receipt; different terrain generation' },
    dStatus: { path: dStatus, line: 356, statement: '旧 Three 宿主森林住宅 E70/N229 仍由坡度门排除' },
    resolution: 'The current 4.0 grid rejects the house by a measured edge range of ' + orientations[0].range.toFixed(3) + 'm (limit 5.3m). The JX6 receipt cannot be used as current 4.0 build evidence; the slope gate stays unchanged.',
  },
  legalAlternative: {
    kind: 'lot-relocation', gateChanged: false,
    evidence: 'assets-source/world-v4/legacy/q1/q1-forest-house-sites.json',
    export: 'forestSlopeHouseRelocations (tools/voxel-tavern/town-blockout/district-layout.ts)',
    activation: 'Built into addDistrictHousing via forestSlopeHouseRelocations; Q2 verifies canonical S and recompiles the town scope.',
  },
  sources: ['tools/voxel-tavern/town-blockout/terrain.ts', 'tools/voxel-tavern/town-blockout/district-layout.ts'].map((path) => ({ path, sha256LF: textSha(path) })),
  note: 'The canonical terrain does not admit a foundation at 70:229 itself, so no V/S is emitted there. The gate stays 5.3 m; a separate verified lot relocation (q1-forest-house-sites.json) keeps the same door id on a real flat lot.',
};
const bytes = Buffer.from(JSON.stringify(document) + '\n');
const out = 'assets-source/world-v4/legacy/q1/q1-forest-house-slope.json';
if (process.argv.includes('--write')) { mkdirSync(new URL('.', new URL(out, ROOT)), { recursive: true }); writeFileSync(new URL(out, ROOT), bytes); }
else { const previous = read(out); if (!previous.equals(bytes)) throw Error('forest-house slope evidence changed: ' + out); }
console.log(JSON.stringify({ built: document.builderResult.built, reason: rejection?.reason ?? null, range: +orientations[0].range.toFixed(3), threshold: 5.3, forestBuilt: document.forestZone.built, forestRejected: document.forestZone.rejected, bytes: bytes.length }));
