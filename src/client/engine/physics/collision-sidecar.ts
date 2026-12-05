/**
 * Versioned collision sidecars.
 * v1 is the frozen legacy format: world-space THREE AABBs (never transformed).
 * v2 requires an explicit coordinate frame. Local yaw-only boxes keep an exact
 * polygon footprint; tilted local boxes fail closed instead of becoming an
 * expanded AABB that could certify false ground or clear a wall.
 */
import { enBoundsToFootprint, threeBoundsToEn } from '../../../shared/world-v4/coordinates';
import type { Bounds, Transform } from '../../../shared/world-v4/schema';
import type { SupportCollider, Point2 } from './support';

export type CollisionFrame = Readonly<{
  space: 'world' | 'instance-local';
  axes: 'THREE' | 'ENH';
}>;

export interface CollisionSidecar {
  schemaVersion: 1 | 2;
  assetId: string;
  source: string;
  /** Missing only in v1, whose compatibility frame is explicitly world/THREE. */
  frame: CollisionFrame;
  floors: SupportBounds[];
  colliders: SupportBounds[];
}

/** Optional v2 semantic scope. Older boxes remain valid and unscoped. */
export type SupportBounds = Bounds & Readonly<{ roomId?: string; layerId?: string }>;

export interface ResolvedSupport {
  assetId: string;
  floors: SupportCollider[];
  blockers: SupportCollider[];
  truncated: boolean;
}

const MAX_BLOCKERS = 4096;
const EPS = 1e-6;

function isValidBox(v: unknown): v is Bounds {
  if (!v || typeof v !== 'object') return false;
  const b = v as Bounds & { roomId?: unknown; layerId?: unknown };
  return Array.isArray(b.min) && Array.isArray(b.max) && b.min.length === 3 && b.max.length === 3
    && [...b.min, ...b.max].every((n) => typeof n === 'number' && Number.isFinite(n))
    && b.min.every((x, i) => x <= b.max[i])
    && (!('roomId' in b) || (typeof b.roomId === 'string' && b.roomId.length > 0))
    && (!('layerId' in b) || (typeof b.layerId === 'string' && b.layerId.length > 0));
}

export function parseCollisionSidecar(raw: unknown, expectedAssetId: string): CollisionSidecar {
  if (!raw || typeof raw !== 'object') throw new Error('collision sidecar is not an object');
  const s = raw as Partial<CollisionSidecar>;
  if (s.schemaVersion !== 1 && s.schemaVersion !== 2) throw new Error(`unsupported collision sidecar version ${String(s.schemaVersion)}`);
  if (s.assetId !== expectedAssetId) throw new Error(`collision sidecar assetId mismatch: ${String(s.assetId)} != ${expectedAssetId}`);
  if (!Array.isArray(s.floors) || !Array.isArray(s.colliders)) throw new Error('collision sidecar floors/colliders must be arrays');
  for (const box of s.floors) if (!isValidBox(box)) throw new Error('invalid floor AABB in collision sidecar');
  for (const box of s.colliders) if (!isValidBox(box)) throw new Error('invalid collider AABB in collision sidecar');
  const frame = s.schemaVersion === 1
    ? { space: 'world' as const, axes: 'THREE' as const }
    : s.frame;
  if (!frame || !['world', 'instance-local'].includes(frame.space) || !['THREE', 'ENH'].includes(frame.axes)) {
    throw new Error('v2 collision sidecar requires frame.space and frame.axes');
  }
  return { schemaVersion: s.schemaVersion, assetId: expectedAssetId, source: String(s.source ?? 'unknown'), frame, floors: s.floors, colliders: s.colliders };
}

function enhBox(box: Bounds, axes: CollisionFrame['axes']): Bounds {
  return axes === 'THREE' ? threeBoundsToEn(box) : box;
}

function yawOnly(q: Transform['rotation']): boolean {
  // ENH basis: heading is a rotation around H (z), hence only q.z/q.w may vary.
  return Math.abs(q[0]) < EPS && Math.abs(q[1]) < EPS && Math.abs(Math.hypot(...q) - 1) < 1e-3;
}

function transformedBox(box: Bounds, frame: CollisionFrame, transform?: Transform): { bounds: Bounds; polygon?: Point2[] } {
  const enh = enhBox(box, frame.axes);
  if (frame.space === 'world') return { bounds: enh };
  if (!transform) throw new Error('instance-local collision requires instance transform');
  if (!yawOnly(transform.rotation)) throw new Error('unsupported tilted instance-local collision; use an exact mesh/heightfield sidecar');
  if (![...transform.position, ...transform.scale].every(Number.isFinite) || transform.scale.some((v) => v <= 0)) {
    throw new Error('instance-local collision requires finite positive scale');
  }
  const [e0, n0, h0] = transform.position;
  const [se, sn, sh] = transform.scale;
  const theta = 2 * Math.atan2(transform.rotation[2], transform.rotation[3]);
  const c = Math.cos(theta), s = Math.sin(theta);
  const corners: Point2[] = [
    [enh.min[0], enh.min[1]], [enh.max[0], enh.min[1]],
    [enh.max[0], enh.max[1]], [enh.min[0], enh.max[1]],
  ].map(([e, n]) => {
    const x = e * se, y = n * sn;
    return [e0 + c * x - s * y, n0 + s * x + c * y] as Point2;
  });
  const hs = [enh.min[2] * sh + h0, enh.max[2] * sh + h0];
  const bounds: Bounds = {
    min: [Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.min(...hs)],
    max: [Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1])), Math.max(...hs)],
  };
  return { bounds, polygon: corners };
}

export function toSupportColliders(sidecar: CollisionSidecar, instanceId: string, transform?: Transform,
  scope: Readonly<{ roomId?: string; layerId?: string }> = {}): ResolvedSupport {
  const convert = (box: SupportBounds, kind: 'floor' | 'block', i: number): SupportCollider => {
    const placed = transformedBox(box, sidecar.frame, transform);
    const footprint = enBoundsToFootprint(placed.bounds);
    const placementId = `${instanceId}:${sidecar.assetId}:${kind}:${i}`;
    return {
      id: placementId,
      canonicalId: placementId,
      sourceCanonicalId: `${sidecar.assetId}:${kind}:${i}`,
      ...(placed.polygon ? { polygon: placed.polygon } : {}),
      ...(box.roomId ?? scope.roomId ? { roomId: box.roomId ?? scope.roomId } : {}),
      ...(box.layerId ?? scope.layerId ? { layerId: box.layerId ?? scope.layerId } : {}),
      footprint,
      topH: placed.bounds.max[2],
      bottomH: placed.bounds.min[2],
      walkable: kind === 'floor',
    };
  };
  const floors = sidecar.floors.map((box, i) => convert(box, 'floor', i));
  const blockers: SupportCollider[] = [];
  for (let i = 0; i < sidecar.colliders.length && blockers.length < MAX_BLOCKERS; i++) blockers.push(convert(sidecar.colliders[i], 'block', i));
  return { assetId: sidecar.assetId, floors, blockers, truncated: sidecar.colliders.length > MAX_BLOCKERS };
}

export function isUnresolvedUri(uri: string): boolean {
  return !uri || uri.startsWith('unresolved://');
}
