/** Deterministic rear-massif forest-cover field.
 *
 * One pure E/N/H function drives both the decorative placement pass and the
 * visual terrain palette, so every grove floor is painted as forest and no
 * second height field is introduced. Scales are metres in the summit-local
 * ENH frame (world anchor +300/+676). */
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash2 = (x: number, y: number) => {
  const t = Math.sin(x * 127.1 + y * 311.7 + 37.91) * 43758.5453;
  return t - Math.floor(t);
};
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
function fbm(x: number, y: number) {
  return noise(x * .9, y * .9) * .55 + noise(x * 2.3 + 17, y * 2.3 - 9) * .3 + noise(x * 5.7 - 8, y * 5.7 + 13) * .15;
}

export const REAR_BAND_BASE = 150;
export const REAR_BAND_SPAN = 650;
/** Normalized altitude band used by the original rear art planner (0 at 150m). */
export function rearArtBand(height: number) {
  return (height - REAR_BAND_BASE) / REAR_BAND_SPAN;
}

/** 0..1 forest cover. Patch scale ~120-400m: valley floors and both lower
 * flanks are dense, the central bare-rock crown and the summit stay open,
 * and the shared-boundary bands stay continuous across sectors. */
export function rearArtGroveAt(east: number, north: number, height: number) {
  if (![east, north, height].every(Number.isFinite)) throw Error('Finite grove coordinates required');
  const broad = fbm(east * .0042, north * .0042);
  const bands = .5 + .5 * Math.sin((north + east * .35) * .014 + broad * 5.2);
  const fingers = .5 + .5 * Math.sin(north * .0092 - east * .0051 + broad * 3.1);
  let grove = broad * .52 + bands * .28 + fingers * .2;
  // Lower flanks and the south valley hold the closed forest; the central
  // crown is deliberately thinner so bare rock and snow read at distance.
  const south = smooth(650, 120, north);
  const flank = smooth(160, -220, Math.abs(east) - 360);
  grove = grove + south * .1 + flank * .06;
  const band = rearArtBand(height);
  // Treeline: closed forest below ~430m, flag form/clearings to ~520m,
  // shrubs only above; never a hard altitude ring (noise-shifted edge).
  const treeline = 1 - smooth(.44 + (broad - .5) * .1, .62, band);
  return clamp(grove * .92 + .05) * treeline;
}
