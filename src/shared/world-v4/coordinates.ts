import type { Quat, Transform, Vec3 } from './schema';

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
 * A yaw about the world up axis (north-referenced, degrees) to a quaternion.
 * Render axes are right-handed with -Z forward, so a positive world yaw about +Y
 * must be negated in render space. Degrees kept as app state (Engine convention).
 */
export function yawDegToQuat(yawDeg: number): Quat {
  const rad = (-yawDeg * Math.PI) / 180 / 2;
  return [0, Math.sin(rad), 0, Math.cos(rad)];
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
