import type { DomainCollider } from './goal-a-region';

/** Test a grounded player cylinder against the region's real static blocker boxes.
 * Supports are deliberately ignored: the terrain sampler owns ground support. */
export function isBodyBlocked(
  colliders: readonly DomainCollider[],
  east: number,
  footY: number,
  worldZ: number,
  radius = 0.32,
  height = 1.7,
): boolean {
  if (![east, footY, worldZ, radius, height].every(Number.isFinite) || radius < 0 || height <= 0) {
    throw new RangeError('body coordinates must be finite and dimensions positive');
  }
  const top = footY + height;
  for (const box of colliders) {
    if (box.role !== 'blocker') continue;
    const [cx, cy, cz] = box.center;
    const [hx, hy, hz] = box.halfExtents;
    if (top <= cy - hy || footY >= cy + hy) continue;
    const angle = -(box.yaw ?? 0), cos = Math.cos(angle), sin = Math.sin(angle);
    const deltaEast = east - cx, deltaZ = worldZ - cz;
    const localEast = cos * deltaEast - sin * deltaZ;
    const localZ = sin * deltaEast + cos * deltaZ;
    const nearestEast = Math.max(-hx, Math.min(localEast, hx));
    const nearestZ = Math.max(-hz, Math.min(localZ, hz));
    const dx = localEast - nearestEast, dz = localZ - nearestZ;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}
