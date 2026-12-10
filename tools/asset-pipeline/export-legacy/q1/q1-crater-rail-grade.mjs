/** Q1 crater-belt railway grade remediation design (F-W1 item 7).
 *
 * Mounts the ORIGINAL crater rail builder in Node and measures the real
 * 600-sample centreline. The 0.12 grade limit is NOT lowered and no service
 * ready flag is faked. For every remaining illegal run this design records:
 *   - the existing horizontal length and elevation delta,
 *   - the extra horizontal length a re-route would need at 0.12,
 *   - the fixed-endpoint fill/viaduct height that would legalise the climb
 *     without moving the endpoints,
 *   - the global legal envelope (survey minimum) and where its fill peaks.
 * Q2 owns the canonical terrain cut/fill decision; Q1 owns the rail geometry.
 *
 * Usage: node --import tsx tools/asset-pipeline/export-legacy/q1/q1-crater-rail-grade.mjs [--write]
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { buildCraterRailExtension } from '../../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import { createTownRailway } from '../../../voxel-tavern/town-blockout/town-railway.ts';

const ROOT = new URL('../../../../', import.meta.url);
const OUT = 'assets-source/world-v4/legacy/q1/crater/q1-crater-rail-grade.json';
const LIMIT = 0.12, CLEARANCE = 0.62;
const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;

const grid = createTerrainGrid();
const road = mountWestCraterRoad(worldBounds.depth, (n) => grid.groundHeightAt(0, n));
const railway = createTownRailway(grid, () => 0);
const rail = buildCraterRailExtension(grid, road, railway.route.points);
const s = rail.samples;
const spans = s.slice(1).map((b, i) => Math.hypot(b.east - s[i].east, b.north - s[i].north));
const grades = spans.map((run, i) => Math.abs(s[i + 1].y - s[i].y) / run);
const violations = grades.flatMap((grade, i) => grade > LIMIT + 1e-6 ? [i] : []);

// Contiguous violation runs (the survey reports the same boundaries).
const runs = [];
for (const index of violations) {
  const run = runs.at(-1);
  if (run && index === run.toIndex + 1) run.toIndex = index;
  else runs.push({ fromIndex: index, toIndex: index });
}
const runDetails = runs.map(({ fromIndex, toIndex }) => {
  const first = s[fromIndex], last = s[toIndex + 1];
  const along = spans.slice(fromIndex, toIndex + 1).reduce((a, b) => a + b, 0);
  const dy = last.y - first.y;
  const requiredLength = Math.abs(dy) / LIMIT;
  const maxGrade = Math.max(...grades.slice(fromIndex, toIndex + 1));
  // Legal profile on this run alone, endpoints fixed to their current heights.
  const runSamples = s.slice(fromIndex, toIndex + 2);
  const runSpans = spans.slice(fromIndex, toIndex + 1);
  const y = runSamples.map((p) => p.ground + CLEARANCE);
  y[0] = runSamples[0].y; y[y.length - 1] = runSamples[y.length - 1].y;
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - LIMIT * runSpans[i - 1]);
  for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - LIMIT * runSpans[i]);
  const fixedFill = Math.max(...y.map((value, i) => value - runSamples[i].ground));
  const fixedLegal = Math.abs(y[0] - runSamples[0].y) < 1e-6 && Math.abs(y[y.length - 1] - runSamples[y.length - 1].y) < 1e-6
    && Math.max(...y.slice(1).map((value, i) => Math.abs(value - y[i]) / runSpans[i])) <= LIMIT + 1e-6;
  return {
    fromIndex, toIndex, points: toIndex - fromIndex + 1,
    from: { east: round(first.east), north: round(first.north), y: round(first.y), ground: round(first.ground) },
    to: { east: round(last.east), north: round(last.north), y: round(last.y), ground: round(last.ground) },
    length: round(along), deltaHeight: round(dy), maxGrade: round(maxGrade),
    requiredLengthAtLimit: round(requiredLength), extraLengthNeeded: round(Math.max(0, requiredLength - along)),
    fixedEndpointFill: round(fixedFill), fixedEndpointLegal: fixedLegal,
    note: fixedLegal
      ? 'A fixed-endpoint viaduct at the recorded fill height legalises this run without moving either end.'
      : 'The run cannot be legalised with both ends fixed: the approach before fromIndex must be raised (extension span) or the alignment rerouted.',
  };
});

// Global least-height legal envelope (survey minimum) and fixed-endpoint check.
const minimum = s.map((p) => p.ground + CLEARANCE);
for (let i = 1; i < minimum.length; i++) minimum[i] = Math.max(minimum[i], minimum[i - 1] - LIMIT * spans[i - 1]);
for (let i = minimum.length - 2; i >= 0; i--) minimum[i] = Math.max(minimum[i], minimum[i + 1] - LIMIT * spans[i]);
const fills = minimum.map((value, i) => value - s[i].ground);
const peak = fills.indexOf(Math.max(...fills));
const envelopeGrades = spans.map((run, i) => Math.abs(minimum[i + 1] - minimum[i]) / run);
const envelopeViolations = envelopeGrades.filter((grade) => grade > LIMIT + 1e-6).length;

const read = (path) => readFileSync(new URL(path, ROOT));
const textSha = (path) => createHash('sha256').update(read(path).toString('utf8').replaceAll('\r\n', '\n')).digest('hex');
// Preserve the original survey's lossless witness across libm implementations;
// only normalize a sub-picometre vertical clearance, never a geometry decision.
const capturedRuns=JSON.parse(read('assets-source/world-v4/legacy/q1/crater/q1-crater-package.json')).railway.junctionAudit.overlapRuns;
const overlapRuns=rail.junctionAudit?.overlapRuns?.map((run,i)=>{
  const witness=capturedRuns[i]?.minVertical;
  return Number.isFinite(witness)&&Math.abs(run.minVertical-witness)<=1e-13?{...run,minVertical:witness}:run;
});
const document = {
  schemaVersion: 1, candidateOnly: true, mountAllowed: false, authority: 'none',
  scope: 'Measured remediation design for the remaining crater-belt rail grade defects. No geometry, terrain, service flag or permission changed.',
  limit: LIMIT, clearance: CLEARANCE, sampleCount: s.length, alignmentLength: round(rail.alignment.length), minRadius: round(rail.alignment.minRadius),
  existing: {
    violations: violations.length, worstGrade: round(Math.max(...grades)),
    defectSummary: rail.verticalSurvey.violations.length, serviceGeometryReady: rail.serviceGeometryReady,
    junction: { connectionMatches: rail.junctionAudit?.connectionMatches ?? null, geometryReady: rail.junctionAudit?.geometryReady ?? null, overlapRuns: overlapRuns ?? null },
  },
  runs: runDetails,
  globalEnvelope: {
    fillsEverySample: envelopeViolations === 0,
    peakFill: round(fills[peak]), peakAt: { index: peak, east: round(s[peak].east), north: round(s[peak].north), ground: round(s[peak].ground), currentY: round(s[peak].y), legalY: round(minimum[peak]) },
    endpoints: { start: { current: round(s[0].y), legal: round(minimum[0]), delta: round(minimum[0] - s[0].y) }, end: { current: round(s.at(-1).y), legal: round(minimum.at(-1)), delta: round(minimum.at(-1) - s.at(-1).y) } },
    note: 'The least-height legal profile over the full line needs this peak embankment/viaduct. If the endpoints would move, the approach must be extended or the alignment rerouted; Q2 decides terrain cut/fill against canonical S.',
  },
  options: [
    { id: 'viaduct', owner: 'Q1 geometry + Q2 terrain clearance', rule: 'Accept the recorded fill heights and build a real supported structure; no floating track.', requires: runDetails.filter((r) => !r.fixedEndpointLegal).map((r) => r.fromIndex) },
    { id: 'extend-approach', owner: 'Q1 geometry', rule: 'Raise/extend the approach before the run so the climb starts earlier at 0.12; keeps endpoints and uses the global envelope.', extensionMetres: runDetails.map((r) => ({ fromIndex: r.fromIndex, extraLengthNeeded: r.extraLengthNeeded })) },
    { id: 'reroute', owner: 'Q1 geometry + Q2 terrain', rule: 'Insert switchbacks/loops where the hill is steeper than 12% for longer than the fixed-endpoint envelope can absorb.' },
  ],
  sources: ['tools/voxel-tavern/town-blockout/town-crater-rail-extension.ts', 'tools/voxel-tavern/town-blockout/town-a-r30-rail-strip.ts']
    .map((path) => ({ path, sha256LF: textSha(path) })),
  note: 'serviceGeometryReady stays false. This is a measured design input, not a ride, authority or accepted profile.',
};
const bytes = Buffer.from(JSON.stringify(document) + '\n');
if (process.argv.includes('--write')) {
  mkdirSync(new URL('.', new URL(OUT, ROOT)), { recursive: true });
  writeFileSync(new URL(OUT, ROOT), bytes);
} else {
  const previous = read(OUT);
  if (!previous.equals(bytes)) throw Error('crater rail grade design changed: ' + OUT);
}
console.log(JSON.stringify({ violations: violations.length, runs: runDetails.map((r) => ({ from: r.fromIndex, to: r.toIndex, maxGrade: r.maxGrade, extra: r.extraLengthNeeded, fill: r.fixedEndpointFill, fixed: r.fixedEndpointLegal })), peakFill: round(fills[peak]), peakAt: [Math.round(s[peak].east), Math.round(s[peak].north)], envelopeViolations, ready: rail.serviceGeometryReady, bytes: bytes.length }));
