/**
 * F-F04: URL switch for the front-ridge vegetation far-view candidate.
 *
 * The candidate stays off unless asked for, so the shipped viewer keeps the
 * real 3D vegetation path by default. It is a single parameter so a reviewer can
 * A/B the same scene in one tab:
 *
 * - `?vegImpostor=1` (or `on`, `impostor`, `lod`, or a bare `?vegImpostor`)
 *   mounts the real 3D vegetation and switches near/mid/far trees to the baked
 *   atlas billboards;
 * - `?vegImpostor=3d` mounts the same real 3D vegetation with the switch hard
 *   off (baseline frame);
 * - absent, `off`, `0`, `false`, `none` keeps the current shipped behaviour
 *   (nothing mounted, no atlas downloaded).
 *
 * The parameter name was checked against `tools/` and `src/` for collisions
 * before it was added.
 */

export type FrontRidgeVegetationImpostorMode = 'off' | '3d' | 'impostor';

export const FRONT_RIDGE_VEGETATION_IMPOSTOR_PARAM = 'vegImpostor';

/** Parses the raw `vegImpostor` search value (null = parameter absent). */
export function parseFrontRidgeVegetationImpostorMode(
  raw: string | null | undefined,
): FrontRidgeVegetationImpostorMode {
  if (raw === null || raw === undefined) return 'off';
  const value = raw.trim().toLowerCase();
  // A bare `?vegImpostor` reads as an empty string; presence opts in, matching
  // the existing `?perfAerial` convention in the viewer.
  if (value === '') return 'impostor';
  if (value === 'off' || value === '0' || value === 'false' || value === 'none' || value === 'no') return 'off';
  if (value === '3d' || value === 'baseline' || value === 'base' || value === 'mesh') return '3d';
  // Unknown truthy values opt in: never silently fall back to off when the URL
  // asked for a candidate.
  return 'impostor';
}
