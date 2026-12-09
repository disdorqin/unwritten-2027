/** Q1 forest-house legal-site evidence (F-W1 item 8).
 *
 * The canonical 4.0 terrain rejects old-town:70:229 under the 5.3 m slope gate
 * (measured 11.313 m edge range). The gate stays unchanged. This probe asks the
 * ORIGINAL district builder, through its opt-in extraRelocations argument, to
 * place that same house id on a real flat lot elsewhere in the forest strip,
 * and then proves that no other accepted house changed.
 *
 * It creates no terrain edit, raises no slope threshold and opens no authority.
 * Q2 still owns the canonical S/compiled town; activation is a relocation map
 * entry consumed at compile time.
 *
 * Usage:
 *   node --import tsx tools/asset-pipeline/export-legacy/q1/q1-forest-house-sites.mjs [--write]
 *   node --import tsx tools/asset-pipeline/export-legacy/q1/q1-forest-house-sites.mjs --scan
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Group } from 'three';
import { createTerrainGrid } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { addDistrictHousing, forestSlopeHouseRelocations } from '../../../voxel-tavern/town-blockout/district-layout.ts';

const ROOT = new URL('../../../../', import.meta.url);
const OUT = 'assets-source/world-v4/legacy/q1/q1-forest-house-sites.json';
const ADDRESS = '70:229', ID = 'old-town:' + ADDRESS;
const GATE = 5.3;
const W = 9.2, D = 8.1; // builder defaults for forest index 12 (alpine, i*7%6===0)
const grid = createTerrainGrid();

function rangeAt(east, north, w = W, d = D) {
  const heights = [];
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) heights.push(grid.heightAt(east + i * (w / 2 + 1), north + j * (d / 2 + 1)));
  return { heights: heights.map((h) => Math.round(h * 1e6) / 1e6), min: Math.min(...heights), max: Math.max(...heights), range: Math.max(...heights) - Math.min(...heights) };
}

function build(extraRelocations) {
  const group = new Group();
  const result = addDistrictHousing(group, grid, () => false, () => false, undefined, extraRelocations);
  return { ...result, group };
}

function scan() {
  const rows = [];
  for (let east = 40; east <= 120; east += 2) for (let north = 185; north <= 275; north += 2) {
    const a = rangeAt(east, north, W, D), b = rangeAt(east, north, D, W);
    const best = a.range <= b.range ? { ...a, w: W, d: D } : { ...b, w: D, d: W };
    if (best.range <= 5.0) rows.push({ east, north, range: Math.round(best.range * 1e3) / 1e3, distance: Math.round(Math.hypot(east - 70, north - 229) * 10) / 10 });
  }
  rows.sort((p, q) => p.range - q.range || p.distance - q.distance);
  console.log(JSON.stringify(rows.slice(0, 40), null, 1));
}

const scanMode = process.argv.includes('--scan');
if (scanMode) {
  scan();
} else {
  const read = (path) => readFileSync(new URL(path, ROOT));
  const text = (path) => read(path).toString('utf8').replaceAll('\r\n', '\n');
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const textSha = (path) => sha(Buffer.from(text(path)));

  const planned = forestSlopeHouseRelocations.get(ADDRESS);
  if (!planned) throw Error('forestSlopeHouseRelocations lost ' + ADDRESS);
  // Counterfactual: pin the lot back to its original address so the real slope
  // rejection is measured. The production call below uses the built-in map.
  const baseline = build(new Map([[ADDRESS, [70, 229]]]));
  const site = [Number(process.env.Q1_FOREST_SITE_EAST ?? planned[0]), Number(process.env.Q1_FOREST_SITE_NORTH ?? planned[1])];
  const fixed = build(new Map([[ADDRESS, site]]));
  // The builder's Site records carry no id (the door portal does), so match the
  // relocated lot by its exact authored position and compare the whole set.
  const chosen = fixed.sites.find((s) => s.x === site[0] && s.n === site[1]);
  const rejection = fixed.rejectedHomes.find((r) => r.id === ID);
  if (!chosen) throw Error('relocation did not build ' + ID + ': ' + (rejection?.reason ?? 'unknown'));
  if (rejection) throw Error('relocation still rejected: ' + rejection.reason);
  const at = (s) => `${s.x}:${s.n}`;
  const baselinePositions = new Set(baseline.sites.map(at));
  const fixedPositions = new Set(fixed.sites.map(at));
  for (const position of baselinePositions) if (!fixedPositions.has(position)) throw Error('relocation regressed accepted house at ' + position);
  const newSites = fixed.sites.filter((s) => !baselinePositions.has(at(s)));
  if (newSites.length !== 1 || at(newSites[0]) !== at(chosen)) throw Error('unexpected new sites: ' + newSites.map(at).join(','));
  const swapped = Math.abs(Math.sin(chosen.angle)) > .5;
  const worldW = swapped ? chosen.d : chosen.w, worldD = swapped ? chosen.w : chosen.d;
  const measured = rangeAt(chosen.x, chosen.n, worldW, worldD);
  if (measured.range > GATE) throw Error('chosen lot fails the unchanged slope gate: ' + measured.range);
  const portal = fixed.housePortals.find((p) => p.id === ID);
  if (!portal) throw Error('relocated house has no door portal');

  const document = {
    schemaVersion: 1, candidateOnly: true, mountAllowed: false, authority: 'none',
    scope: 'One forest lot relocation proposal for the unchanged 5.3 m slope gate. No terrain edit, no compiled-asset change, no permission.',
    subject: { id: ID, originalLocation: [70, 229], zone: 'forest', style: chosen.style, footprint: [worldW, worldD] },
    gate: { rule: 'max(edge heights)-min(edge heights) > 5.3 => reject slope', thresholdMetres: GATE, changed: false },
    originalRejection: {
      measured: rangeAt(70, 229), reason: baseline.rejectedHomes.find((r) => r.id === ID)?.reason ?? null,
      builderRejected: !!baseline.rejectedHomes.find((r) => r.id === ID),
    },
    relocation: {
      location: [chosen.x, chosen.n], altitudeSamples: measured, portal: { east: portal.x, north: portal.n, ground: portal.ground, exitYaw: portal.exitYaw },
      angle: chosen.angle, distanceFromOriginal: Math.round(Math.hypot(chosen.x - 70, chosen.n - 229) * 100) / 100,
      activation: 'Built into addDistrictHousing via forestSlopeHouseRelocations; Q2 verifies the lot against canonical S and recompiles the town scope so the runtime assets carry it.',
    },
    districtDelta: {
      baselineBuilt: baseline.sites.length, fixedBuilt: fixed.sites.length,
      baselineRejected: baseline.rejectedHomes.length, fixedRejected: fixed.rejectedHomes.length,
      addedSites: newSites.map((s) => ({ id: ID, location: [s.x, s.n] })),
      acceptedSitesUnchanged: baselinePositions.size,
      fixedForestRejected: fixed.rejectedHomes.filter((r) => r.zone === 'forest').map((r) => ({ id: r.id, reason: r.reason, location: r.location })),
    },
    sources: ['tools/voxel-tavern/town-blockout/terrain.ts', 'tools/voxel-tavern/town-blockout/district-layout.ts']
      .map((path) => ({ path, sha256LF: textSha(path) })),
    note: 'The forest strip stays hilly; this is a legal relocation of the same lot/portal id, not a terrain deck or a lowered gate. Q2 verifies it against canonical S and the compiled town scope.',
  };
  const bytes = Buffer.from(JSON.stringify(document) + '\n');
  if (process.argv.includes('--write')) {
    mkdirSync(new URL('.', new URL(OUT, ROOT)), { recursive: true });
    writeFileSync(new URL(OUT, ROOT), bytes);
  } else {
    const previous = read(OUT);
    if (!previous.equals(bytes)) throw Error('forest-house site evidence changed: ' + OUT);
  }
  console.log(JSON.stringify({ originalRange: +document.originalRejection.measured.range.toFixed(3), site: site, range: +measured.range.toFixed(3), built: fixed.sites.length, rejected: fixed.rejectedHomes.length, bytes: bytes.length }));
}
