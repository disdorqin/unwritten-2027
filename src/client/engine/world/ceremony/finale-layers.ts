import {
  burstEchoes, burstEnd, burstLifetime, burstSparks, ceremonyCueOffsets, showFlightSeconds, showPointLimit,
  type CelebrationBurst, type CelebrationScore, type CeremonyFireworksCue,
} from '../../../../../tools/voxel-tavern/town-blockout/celebration-fireworks-score';

export type FinaleLayer = 'fountain' | 'roof-fan' | 'sky-flower' | 'mountain-willow';
export type FinaleBurst = CelebrationBurst & {
  layer: FinaleLayer;
  sparks: number;
  echoes: number;
  lifetime: number;
  echoSpacing: number;
  facing: number;
  spread: number;
  seed: number;
};

type Site = { id: string; x: number; z: number; y: number; launchY: number; ring: number };
type FinaleScore = CelebrationScore & { bursts: readonly (CelebrationBurst | FinaleBurst)[] };
export type CeremonyScores = Record<CeremonyFireworksCue, FinaleScore>;

const center = { x: 224, z: -188 };
// Warm gold and vermilion carry the celebration's visual mass; the cool hues
// are deliberate accents rather than half of the canopy reading icy-white.
const outerColors = ['#ff354b', '#ffb52e', '#ff6a32', '#ffd15b', '#12d9ae', '#f0409d', '#e89135', '#7965ff'];
const coreColors = ['#ffd76b', '#fff0bd', '#ffc24b', '#ffe39a'];
const rad = (degrees: number) => degrees * Math.PI / 180;
const polar = (angle: number, distance: number) => ({
  x: center.x + Math.sin(angle) * distance,
  z: center.z - Math.cos(angle) * distance,
});

function sites(groundHeightAt: (east: number, north: number) => number) {
  const make = (prefix: string, ring: number, angles: readonly number[], radius: number,
    height: number, launchHeight: number): Site[] =>
    angles.map((degrees, index) => {
      const p = polar(rad(degrees), radius + (index % 2) * 6);
      const y = groundHeightAt(p.x, -p.z);
      const ground = Math.max(0, Number.isFinite(y) ? y : 15);
      return { id: `${prefix}-${index}`, ...p, y: ground + height, launchY: ground + launchHeight, ring };
    });
  return {
    fountain: make('luna-fountain', 0, [45, 135, 225, 315], 39, 5, 1.2),
    roof: make('luna-roof', 1, [20, 70, 110, 160, 200, 250, 290, 340], 33, 10, 6),
    // Keep large colored flowers close to the tower's two wings and within the
    // ordinary 58° vertical FOV (~25–29° above the plaza horizon), not hidden
    // behind the alpine skyline or so high that players must crane up.
    // Pull the flower ring beyond the tower wings: the nearer 42 m ring left
    // too many hero shells hidden behind the clocktower from plaza eye-level.
    sky: make('luna-sky', 2, Array.from({ length: 16 }, (_, i) => i * 22.5 + 11.25), 58, 28, 8),
    // Gold willow crowns sit beyond the roofs but remain below 35° elevation.
    mountain: make('luna-mountain', 3, Array.from({ length: 12 }, (_, i) => i * 30 + 7.5), 132, 78, 5),
  };
}

/** Deterministic 4.0-only accompaniment. All positions are world-space around the
 * surveyed clocktower plaza; no camera-facing billboards or per-client randomness. */
export function makeFinaleLayerBursts(groundHeightAt: (east: number, north: number) => number) {
  const s = sites(groundHeightAt);
  const sitesByLayer = [...s.fountain, ...s.roof, ...s.sky, ...s.mountain];
  const launchPoints = sitesByLayer.map(({ id, x, launchY, z }) => ({ id, x, y: launchY, z }));
  const byId = new Map(sitesByLayer.map(site => [site.id, site]));
  const bursts: FinaleBurst[] = [];
  const add = (layer: FinaleLayer, site: Site, timeFromMidnight: number, n: number, facing: number,
    spread: number, sparks: number, echoes: number, lifetime: number, echoSpacing: number,
    grade: CelebrationBurst['grade'], shape: CelebrationBurst['shape'], radius: number) => {
    const launch = byId.get(site.id)!;
    bursts.push({
      time: timeFromMidnight - ceremonyCueOffsets['fireworks-main'], x: launch.x, y: launch.y, z: launch.z,
      radius, shape, outer: outerColors[n % outerColors.length]!, inner: coreColors[n % coreColors.length]!,
      launchId: site.id, grade, layer, sparks, echoes, lifetime, echoSpacing, facing, spread,
      seed: ((n + 1) * 0x45d9f3b + Math.round(timeFromMidnight * 997)) >>> 0,
    });
  };

  // Low perimeter fountains trade opposite sides in red/gold and jade; they never
  // occupy the player path through the clocktower doors.
  for (let i = 0, t = 1.18; t < 28.2; i++, t += 1.12) {
    const left = s.fountain[i % s.fountain.length]!;
    const right = s.fountain[(i + 2) % s.fountain.length]!;
    add('fountain', left, t, i, rad(i % 2 ? 250 : 110), rad(104), 64, 4, 3.35, .065, 'S', 'willow', 14);
    add('fountain', right, t + .16, i + 1, rad(i % 2 ? 70 : 290), rad(104), 64, 4, 3.35, .065, 'S', 'willow', 14);
  }

  // Roofline fans sweep in opposing directions, a middle-distance bridge between
  // the plaza and the large high shells rather than another identical sphere.
  for (let i = 0, t = 1.42; t < 29.3; i++, t += 1.62) {
    const a = s.roof[i % s.roof.length]!, b = s.roof[(i + 4) % s.roof.length]!;
    const angle = rad(i * 47 + 18);
    add('roof-fan', a, t, i + 31, angle, rad(74), 84, 3, 2.8, .05, 'M', 'chrysanthemum', 21);
    add('roof-fan', b, t + .14, i + 47, angle + Math.PI, rad(74), 84, 3, 2.8, .05, 'M', 'ring', 21);
  }

  // High shells form the readable colored canopy. The stagger leaves dark gaps
  // between flowers so the tower silhouette and architecture remain legible.
  // A dome reads as a continuous canopy only when several shells coexist.
  // Keep each individual flower legible, but tighten the broad-shell cadence
  // so the audience sees a 4–5 bloom arc instead of isolated punctuation.
  const highTimes = Array.from({ length: 40 }, (_, i) => 1.42 + i * .72);
  highTimes.forEach((t, i) => {
    const shape = i % 4 === 0 ? 'double-ring' : i % 3 === 0 ? 'chrysanthemum' : 'peony';
    // Four-site quad volleys span the compass every beat; rotating the sector
    // by 22.5° per beat keeps normal eye-level views from being left between
    // isolated pairs. This is a world-space score, never camera-targeted.
    for (let spoke = 0; spoke < 4; spoke++) {
      const site = s.sky[(i + 1 + spoke * 4) % s.sky.length]!;
      const spokeShape = spoke === 0 ? shape : spoke === 1 ? 'chrysanthemum' : spoke === 2 ? 'double-ring' : 'ring';
      add('sky-flower', site, t + spoke * .10, i + 79 + spoke * 31, rad(i * 31 + spoke * 17), Math.PI * 2,
        120, 4, 3.45, .06, i > 11 && i % 2 ? 'XL' : 'L', spokeShape,
        (i + spoke) % 3 === 0 ? 42 : 35 + spoke * 2);
    }
    // Timed opposed micro-shells crack from the large-flower cores about a
    // second later: a distinct second-stage fracture, not a static petal count.
    if (i % 2 === 0) {
      const site = s.sky[(i + 1) % s.sky.length]!;
      const opposite = s.sky[(i + 9) % s.sky.length]!;
      add('sky-flower', site, t + 1.08, i + 157, rad(i * 31 + 11), Math.PI * 2,
        48, 2, 1.65, .045, 'S', 'double-ring', 12);
      add('sky-flower', opposite, t + 1.20, i + 257, rad(i * 31 + 19), Math.PI * 2,
        48, 2, 1.65, .045, 'S', 'double-ring', 12);
    }
  });

  // Delayed mountain-side willow begins at +8 and reaches behind the audience by
  // +14; slow gravity and a longer echo chain create the gold rain finale.
  for (let i = 0, t = 8.25; t < 29.1; i++, t += 2.05) {
    const site = s.mountain[(i * 5 + 1) % s.mountain.length]!;
    add('mountain-willow', site, t, i + 113, rad(i * 71), Math.PI * 2, 96, 5, 4.15, .095,
      i % 3 === 0 ? 'L' : 'M', i % 2 ? 'willow' : 'brocade', 34 + (i % 3) * 3);
  }

  return { launchPoints, bursts };
}

export function finaleBurstLifetime(burst: CelebrationBurst | FinaleBurst) {
  return 'layer' in burst ? burst.lifetime : burstLifetime(burst);
}

export function finaleBurstSparks(burst: CelebrationBurst | FinaleBurst) {
  return 'layer' in burst ? burst.sparks : burstSparks(burst);
}

export function finaleBurstEchoes(burst: CelebrationBurst | FinaleBurst) {
  return 'layer' in burst ? burst.echoes : burstEchoes(burst);
}

export function estimateFinalePeak(scores: CeremonyScores) {
  const all = Object.entries(scores).flatMap(([cue, score]) => score.bursts.map(burst => ({
    burst, time: burst.time + ceremonyCueOffsets[cue as CeremonyFireworksCue],
  })));
  const candidateTimes = all.flatMap(({ time }) => [time, time - showFlightSeconds]);
  let points = 0;
  let blooms = 0;
  for (const t of candidateTimes) {
    let activePoints = 0, activeBlooms = 0;
    for (const item of all) {
      const { burst, time } = item;
      if (t >= time && t < time + finaleBurstLifetime(burst) + .22) {
        activePoints += finaleBurstSparks(burst) * finaleBurstEchoes(burst); activeBlooms++;
      } else if (t < time && t >= time - showFlightSeconds) activePoints += 6;
    }
    points = Math.max(points, activePoints); blooms = Math.max(blooms, activeBlooms);
  }
  if (points > showPointLimit) throw new Error(`Four-layer ceremony peak ${points} exceeds ${showPointLimit}`);
  return { points, blooms, bursts: all.length };
}
