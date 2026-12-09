// Real original flight and terrain replay, without a new flight authority.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { Scene, Group } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit.ts';
import { createSnowWingFlight } from '../../../../src/shared/snow-wing.ts';
import { sampleTownD2R30Height } from '../../../voxel-tavern/town-blockout/town-d2-r30-domain.ts';
import { summitGlideTargetTerrainIsSafe, createSummitGlideTargetRun } from '../../../voxel-tavern/town-blockout/main-summit-glide-target.ts';

const root = new URL('../../../../', import.meta.url);
const output = new URL('assets-source/world-v4/legacy/q1/q1-practice-glide.json', root);
// sample's third parameter is arrival datum, whereas Flight's third callback
// argument is previousHeight. Never pass sampleTownD2R30Height directly.
export const q1PracticeGround = (east, north) => sampleTownD2R30Height(east, north, 347);
export const q1PracticeLaunch = Object.freeze({ east: 62.5, north: 975, height: 800,
  heading: Math.PI, speed: 7.5, drop: 800 - q1PracticeGround(62.5, 935), claimed: true, pathClear: true });

export function replayQ1PracticeGlide(profile = 'controlled', ground = q1PracticeGround) {
  assert(['controlled', 'neutral', 'early-flare'].includes(profile));
  const flight = createSnowWingFlight(ground);
  assert.equal(flight.launch(q1PracticeLaunch), true);
  const hash = createHash('sha256'), waypoints = [];
  let firstOutside = null, state, frame;
  for (frame = 0; frame < 36000; frame++) {
    const previous = flight.snapshot();
    const input = profile === 'neutral' ? {} : {
      pitch: frame < (profile === 'controlled' ? 1790 : 0) ? 0 : 1,
      aimHeading: Math.atan2(-previous.east, 15 - previous.north),
    };
    state = flight.advance(1 / 60, input);
    const point = { east: state.east, north: state.north, height: state.height };
    hash.update(JSON.stringify([frame + 1, input, point, state.phase]) + '\n');
    if (frame % 60 === 0 || state.phase === 'landed') waypoints.push({ frame: frame + 1, ...point, phase: state.phase });
    if (!firstOutside && ground(state.east, state.north) === undefined) firstOutside = { frame: frame + 1, ...point };
    if (state.phase === 'landed') break;
  }
  const touchdown = state.phase === 'landed' ? { east: state.east, north: state.north, height: state.height, kind: state.touchdown } : null;
  const target = touchdown && { id: 'q1-source-practice-finish', east: touchdown.east, north: touchdown.north, height: touchdown.height };
  const safe = !!target && summitGlideTargetTerrainIsSafe(target, ground);
  let settlement = null;
  if (safe) {
    const run = createSummitGlideTargetRun('q1-offline-replay', target, ground);
    settlement = run.settle({ ...touchdown, touchdown: touchdown.kind, flightId: 'q1-offline-replay', accepted: true, phase: 'landed' });
  }
  return { profile, frames: Math.min(frame + 1, 36000), firstOutside, phase: state.phase,
    touchdown, target: safe ? target : null, originalEightMetreSafety: safe, settlement,
    traceSha256: hash.digest('hex'), waypoints };
}

export function buildQ1PracticeGlide() {
  const sources = ['src/shared/snow-wing.ts', 'tools/voxel-tavern/town-blockout/town-d2-r30-domain.ts',
    'tools/voxel-tavern/town-blockout/main-summit-glide-target.ts', 'tools/voxel-tavern/town-blockout/town-d2-r30-summit-facilities.ts',
    'tools/voxel-tavern/town-blockout/town-a31-public-summit.ts',
    'tools/voxel-tavern/town-blockout/town-d2-r30-production-host.ts',
    'tools/voxel-tavern/town-blockout/town-a32-south-installer.ts',
    'tools/voxel-tavern/town-blockout/town-d2-r30-sector-installers.ts'];
  return { schemaVersion: 1, candidateOnly: true, mountAllowed: false,
    license: 'project-original; LICENSE', frame: 'summit-local ENH; world offset E300/N676 applied once by host',
    sources: sources.map(path => ({ path, sha256LF: createHash('sha256').update(readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n')).digest('hex') })),
    launch: q1PracticeLaunch,
    controls: { timestep: '1/60 second', heading: 'atan2(-current.east,15-current.north)',
      fixtureGuards: 'claimed=true and pathClear=true are explicit offline inputs, not authenticated ownership or permission',
      pitch: '0 for frames 1..1790, then 1 until actual native touchdown', reference: 'original arrival plaza; this is explicit offline flight input, not an injected foot or a player test' },
    controlled: replayQ1PracticeGlide(), neutral: replayQ1PracticeGlide('neutral'), earlyFlare: replayQ1PracticeGlide('early-flare'),
    remaining: ['C must check complete mounted body sweep, props, terrain selection, landing footprint and legal return path',
      'D must register the practice target and same-owner flight input/accepted touchdown; no official ZD08 course target is replaced',
      'Failure keeps scoring closed; only D may restore its last accepted supported checkpoint, never this offline replay position'],
    authority: 'Original source simulation and original target settlement only; accepted=true is local test input, not a Node receipt. Not a real game traversal certificate.' };
}

export async function captureQ1PracticeHost() {
  const town = new Scene(), skyline = new Group(); town.add(skyline);
  const route = createA31PublicSummitRoute({ town, skyline, now: () => 0, yieldFrame: async () => {} });
  try {
    assert.equal(await route.prepare(), true);
    const ground = (east, north) => route.surveyedSupport(east + 300, north + 676);
    let flightBodyBlocks = 0;
    const flight = createSnowWingFlight(ground);
    assert.equal(flight.launch(q1PracticeLaunch), true);
    let state, frames = 0;
    for (; frames < 36000;) {
      const previous = flight.snapshot();
      state = flight.advance(1 / 60, { pitch: frames < 1790 ? 0 : 1, aimHeading: Math.atan2(-previous.east, 15 - previous.north) });
      frames++;
      if (route.surveyedBlocked(state.east + 300, state.north + 676, state.height, .27, 1.8)) flightBodyBlocks++;
      if (state.phase === 'landed') break;
    }
    assert.equal(state.phase, 'landed');
    const target = { id: 'q1-source-practice-finish', east: state.east, north: state.north, height: state.height };
    let footprintSamples = 0, footprintBlocks = 0, footprintMissing = 0;
    for (let east = -8; east <= 8; east += .5) for (let north = -8; north <= 8; north += .5) {
      if (Math.hypot(east, north) > 8) continue;
      footprintSamples++;
      const h = ground(target.east + east, target.north + north);
      if (h === undefined || Math.abs(h - target.height) > 1e-8) footprintMissing++;
      if (route.surveyedBlocked(target.east + east + 300, target.north + north + 676, h ?? target.height, .27, 1.8)) footprintBlocks++;
    }
    const returnPath = [];
    for (let index = 0; index <= 200; index++) {
      const east = target.east * (1 - index / 200), north = target.north + (-7 - target.north) * index / 200;
      const height = ground(east, north);
      assert.ok(height !== undefined && Math.abs(height - 347) < 1e-8);
      assert.equal(route.surveyedBlocked(east + 300, north + 676, height, .27, 1.8), false);
      if (index % 20 === 0) returnPath.push({ east: east + 300, north: north + 676, height });
    }
    assert.equal(flightBodyBlocks + footprintBlocks + footprintMissing, 0);
    return { owner: 'createA31PublicSummitRoute', installed: route.state().installed, frames, target,
      originalEightMetreSafety: summitGlideTargetTerrainIsSafe(target, ground), flightBodyBlocks,
      footprintSamples, footprintBlocks, footprintMissing, returnSamples: 201, returnPath,
      scope: 'Actual four-sector source host support/body predicates at each flight frame and half-metre landing disk; offline control/clock/claim inputs. D registered target/Node acceptance, swept body motion and real browser play remain unverified.' };
  } finally { route.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const expected = JSON.stringify({ ...buildQ1PracticeGlide(), installedHost: await captureQ1PracticeHost() }, null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(output, expected);
  else assert.equal(readFileSync(output, 'utf8').replaceAll('\r\n', '\n'), expected);
  console.log('Q1 practice glide: controlled native touchdown and original 8m target safety; production remains HOLD.');
}

