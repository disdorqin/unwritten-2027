/**
 * Conservative box occlusion. A chunk is only reported occluded when a single
 * occluder provably covers its whole projected rectangle and lies entirely in
 * front of it. Anything ambiguous - behind the camera, crossing the near plane,
 * degenerate basis, missing proof revision - fails open and keeps drawing.
 *
 * The engine uses this as a *suggestion*: `shouldDraw` in visibility.ts still
 * requires a matching proof revision, so a stale occluder can never delete a
 * visible chunk.
 */
export type Vec3 = readonly [number, number, number];

export type Aabb = Readonly<{center: Vec3; half: Vec3}>;

export type OcclusionCamera = Readonly<{
  position: Vec3;
  forward: Vec3;
  up?: Vec3;
  /** Vertical field of view in radians. */
  fovYRadians: number;
  aspect: number;
  near?: number;
}>;

export type ScreenRect = Readonly<{minX: number; minY: number; maxX: number; maxY: number}>;

export type DepthRange = Readonly<{near: number; far: number}>;

export type OcclusionOptions = Readonly<{
  /** Screen-space padding an occluder must cover beyond the target (0..1). */
  screenMargin?: number;
  /** World-space depth padding; keeps coplanar boxes from self-culling. */
  depthMargin?: number;
}>;

const EPSILON = 1e-6;

function subtract(left: Vec3, right: Vec3): Vec3 {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}

function dot(left: Vec3, right: Vec3): number {
  return left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
}

function cross(left: Vec3, right: Vec3): Vec3 {
  return [left[1] * right[2] - left[2] * right[1], left[2] * right[0] - left[0] * right[2], left[0] * right[1] - left[1] * right[0]];
}

function length(value: Vec3): number {
  return Math.hypot(value[0], value[1], value[2]);
}

function normalize(value: Vec3): Vec3 | undefined {
  const size = length(value);
  if (!Number.isFinite(size) || size < EPSILON) return undefined;
  return [value[0] / size, value[1] / size, value[2] / size];
}

function corners(box: Aabb): Vec3[] {
  const [cx, cy, cz] = box.center;
  const [hx, hy, hz] = box.half;
  const points: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) points.push([cx + sx * hx, cy + sy * hy, cz + sz * hz]);
    }
  }
  return points;
}

type Basis = {forward: Vec3; right: Vec3; up: Vec3; tan: number};

function basisOf(camera: OcclusionCamera): Basis | undefined {
  if (!(camera.fovYRadians > EPSILON) || camera.fovYRadians >= Math.PI - EPSILON) return undefined;
  if (!(camera.aspect > EPSILON)) return undefined;
  const forward = normalize(camera.forward);
  const up = normalize(camera.up ?? [0, 1, 0]);
  if (!forward || !up) return undefined;
  const right = normalize(cross(forward, up));
  if (!right) return undefined;
  const realUp = normalize(cross(right, forward));
  if (!realUp) return undefined;
  return {forward, right, up: realUp, tan: Math.tan(camera.fovYRadians / 2)};
}

function projectPoint(point: Vec3, camera: OcclusionCamera, basis: Basis): {x: number; y: number; depth: number} | undefined {
  const relative = subtract(point, camera.position);
  const depth = dot(relative, basis.forward);
  if (!Number.isFinite(depth) || depth <= (camera.near ?? EPSILON)) return undefined;
  const x = dot(relative, basis.right);
  const y = dot(relative, basis.up);
  const ndcX = x / (depth * basis.tan * camera.aspect);
  const ndcY = y / (depth * basis.tan);
  return {x: (ndcX + 1) / 2, y: (ndcY + 1) / 2, depth};
}

/** Projected rectangle and depth range, or `undefined` when any corner is not
 * strictly in front of the camera (which always fails open). */
export function projectAabb(box: Aabb, camera: OcclusionCamera): ScreenRect | undefined {
  const basis = basisOf(camera);
  if (!basis) return undefined;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const corner of corners(box)) {
    const projected = projectPoint(corner, camera, basis);
    if (!projected) return undefined;
    if (projected.x < minX) minX = projected.x;
    if (projected.x > maxX) maxX = projected.x;
    if (projected.y < minY) minY = projected.y;
    if (projected.y > maxY) maxY = projected.y;
  }
  return {minX, minY, maxX, maxY};
}

export function depthRange(box: Aabb, camera: OcclusionCamera): DepthRange | undefined {
  const basis = basisOf(camera);
  if (!basis) return undefined;
  let near = Number.POSITIVE_INFINITY;
  let far = Number.NEGATIVE_INFINITY;
  for (const corner of corners(box)) {
    const depth = dot(subtract(corner, camera.position), basis.forward);
    if (!Number.isFinite(depth) || depth <= (camera.near ?? 0)) return undefined;
    if (depth < near) near = depth;
    if (depth > far) far = depth;
  }
  return {near, far};
}

/** True only when `inner` lies fully inside `outer` with the given margin. */
export function rectCovers(outer: ScreenRect, inner: ScreenRect, margin = 0): boolean {
  const pad = Math.max(0, margin);
  return outer.minX <= inner.minX - pad && outer.maxX >= inner.maxX + pad && outer.minY <= inner.minY - pad && outer.maxY >= inner.maxY + pad;
}

/**
 * Reports the first occluder that provably hides `target`, or `undefined`.
 * Returns the occluder so callers can attach it as an occlusion proof.
 */
export function findOccluder(
  target: Aabb,
  occluders: readonly Aabb[],
  camera: OcclusionCamera,
  options: OcclusionOptions = {},
): Aabb | undefined {
  const screenMargin = Math.max(0, options.screenMargin ?? 0.002);
  const depthMargin = Math.max(0, options.depthMargin ?? 0.05);
  const targetRect = projectAabb(target, camera);
  const targetDepth = depthRange(target, camera);
  if (!targetRect || !targetDepth) return undefined;
  for (const occluder of occluders) {
    const occluderRect = projectAabb(occluder, camera);
    const occluderDepth = depthRange(occluder, camera);
    if (!occluderRect || !occluderDepth) continue;
    if (occluderDepth.far >= targetDepth.near - depthMargin) continue;
    if (!rectCovers(occluderRect, targetRect, screenMargin)) continue;
    return occluder;
  }
  return undefined;
}

/** Convenience boolean form of `findOccluder`. */
export function isAabbOccluded(target: Aabb, occluders: readonly Aabb[], camera: OcclusionCamera, options: OcclusionOptions = {}): boolean {
  return findOccluder(target, occluders, camera, options) !== undefined;
}
