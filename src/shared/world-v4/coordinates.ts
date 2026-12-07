import type { Bounds, Quat, Transform, Vec3 } from './schema.js';

/** E/N/H metres is authoritative. PlayCanvas render space: X=E, Y=H, Z=-N (right-handed). */
export function enToRender(point: Vec3): Vec3 {
  const [e, n, h] = point;
  return [e, h, -n];
}

export function renderToEn(point: Vec3): Vec3 {
  const [x, y, z] = point;
  return [x, -z, y];
}

/**
 * A-R01: legacy builder sidecars store raw THREE [x, y, z] world metres, while
 * schema v1 chunk/asset/instance arrays store authoritative E/N/H [x, -z, y].
 * This is a REAL mismatch found on B's 140d6a3a export — normalise exactly once
 * here so support colliders and visuals land in the same coordinates.
 */
export function threeToEn(point: Vec3): Vec3 {
  const [x, y, z] = point;
  return [x, -z, y];
}

/** Convert a raw THREE AABB ([x,y,z] min/max) to authoritative E/N/H Bounds. */
export function threeBoundsToEn(box: Bounds): Bounds {
  const [x0, y0, z0] = box.min;
  const [x1, y1, z1] = box.max;
  return {
    min: [x0, -z1, y0],
    max: [x1, -z0, y1],
  };
}

/**
 * ENH footprint (east/north extent) of a collider, used by the client support
 * index. Height is kept separately as topH so streaming and physics agree.
 */
export function enBoundsToFootprint(box: Bounds): { west: number; east: number; south: number; north: number } {
  return { west: box.min[0], east: box.max[0], south: box.min[1], north: box.max[1] };
}

/** Chunk bounds -> residency descriptor footprint. A-R01: indices 0=E, 1=N, 2=H. */
export function chunkBoundsToFootprint(bounds: Bounds): { west: number; east: number; south: number; north: number } {
  if (bounds.min.length !== 3 || bounds.max.length !== 3) throw new RangeError('ENH bounds must be 3-vectors');
  if (![...bounds.min, ...bounds.max].every(Number.isFinite)) throw new RangeError('non-finite ENH bounds');
  if (bounds.min.some((v, i) => v > bounds.max[i])) throw new RangeError('min exceeds max in ENH bounds');
  return enBoundsToFootprint(bounds);
}

/**
 * A yaw about the world up axis (north-referenced, degrees) to a quaternion.
 * Render axes are right-handed with -Z forward, so a positive world yaw about +Y
 * must be negated in render space. Degrees kept as app state (Engine convention).
 */
export function yawDegToQuat(yawDeg: number): Quat {
  const rad = (-yawDeg * Math.PI) / 180 / 2;
  return [0, Math.sin(rad), 0, Math.cos(rad)];
}

/**
 * ENH -> render is the pure rotation R_x(-90deg): (e,n,h) -> (e,h,-n).
 * A quaternion in the ENH frame therefore transforms by conjugation with
 * qAxis = R_x(-90deg) = [-sin45, 0, 0, cos45]. Without this, yaw-encoded legacy
 * instances would face the wrong way even though their positions are correct.
 */
const ROT_X_NEG90: Quat = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];

function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatToRender(q: Quat): Quat {
  const r = quatMul(quatMul(ROT_X_NEG90, q), [ROT_X_NEG90[0] * -1, 0, 0, ROT_X_NEG90[3]]);
  // The result may be -q; keep w >= 0 for a stable canonical form.
  return r[3] < 0 ? [-r[0], -r[1], -r[2], -r[3]] : r;
}

export function quatLength(q: Quat): number {
  return Math.hypot(q[0], q[1], q[2], q[3]);
}

export function isNormalized(q: Quat, eps = 1e-3): boolean {
  return Math.abs(quatLength(q) - 1) <= eps;
}

export function transformToRender(t: Transform): Transform {
  return {
    position: enToRender(t.position),
    rotation: t.rotation,
    scale: [...t.scale] as Vec3,
  };
}

/** Stable semantic ID: uw.<domain>.<chunk>.<semantic>.<nn>. Example IDs are never network domains. */
export function makeAssetId(domain: string, chunk: string, semantic: string, ordinal: number): string {
  const clean = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  const n = String(ordinal).padStart(2, '0');
  return `uw.${clean(domain)}.${clean(chunk)}.${clean(semantic)}.${n}`;
}
