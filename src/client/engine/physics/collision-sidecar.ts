/**
 * A-R02: real collision sidecar resolution. Legacy builders emit raw THREE
 * [x,y,z] AABBs; schema v1 instances emit authoritative E/N/H. A floor is the
 * ONLY thing that may become walkable support — an `unresolved://` URI or a
 * missing/broken sidecar is reported blocked and never grants footing.
 */
import { threeBoundsToEn, enBoundsToFootprint } from '../../../shared/world-v4/coordinates';
import type { Bounds } from '../../../shared/world-v4/schema';
import type { SupportCollider } from './support';

export interface CollisionSidecar {
  schemaVersion: number;
  assetId: string;
  source: string;
  floors: Bounds[];
  colliders: Bounds[];
}

export interface ResolvedSupport {
  assetId: string;
  /** Walkable floor surfaces (canonical support evidence). */
  floors: SupportCollider[];
  /** Non-walkable blockers — registered for diagnostics, never for footing. */
  blockers: SupportCollider[];
  truncated: boolean;
}

function isValidBox(v: unknown): v is Bounds {
  if (!v || typeof v !== 'object') return false;
  const b = v as Bounds;
  return Array.isArray(b.min) && Array.isArray(b.max) && b.min.length === 3 && b.max.length === 3
    && [...b.min, ...b.max].every((n) => typeof n === 'number' && Number.isFinite(n))
    && b.min.every((x, i) => x <= b.max[i]);
}

/** Parse + validate a sidecar. Throws on structurally invalid data. */
export function parseCollisionSidecar(raw: unknown, expectedAssetId: string): CollisionSidecar {
  if (!raw || typeof raw !== 'object') throw new Error('collision sidecar is not an object');
  const s = raw as Partial<CollisionSidecar>;
  if (s.schemaVersion !== 1) throw new Error(`unsupported collision sidecar version ${String(s.schemaVersion)}`);
  if (s.assetId !== expectedAssetId) throw new Error(`collision sidecar assetId mismatch: ${String(s.assetId)} != ${expectedAssetId}`);
  if (!Array.isArray(s.floors) || !Array.isArray(s.colliders)) throw new Error('collision sidecar floors/colliders must be arrays');
  for (const box of s.floors) if (!isValidBox(box)) throw new Error('invalid floor AABB in collision sidecar');
  for (const box of s.colliders) if (!isValidBox(box)) throw new Error('invalid collider AABB in collision sidecar');
  return { schemaVersion: 1, assetId: expectedAssetId, source: String(s.source ?? 'unknown'), floors: s.floors, colliders: s.colliders };
}

/** Cap raw blockers so a hostile/oversized sidecar cannot blow up the spatial index. */
const MAX_BLOCKERS = 4096;

/**
 * Convert resolved sidecar boxes into canonical support records.
 * `instanceId` scopes ids so repeated instances never collide in the index.
 */
export function toSupportColliders(sidecar: CollisionSidecar, instanceId: string): ResolvedSupport {
  const floors: SupportCollider[] = sidecar.floors.map((box, i) => {
    const enh = threeBoundsToEn(box);
    return {
      id: `${instanceId}:floor:${i}`,
      canonicalId: `${sidecar.assetId}:floor:${i}`,
      footprint: enBoundsToFootprint(enh),
      topH: enh.max[2],
      bottomH: enh.min[2],
      walkable: true,
    };
  });
  const blockers: SupportCollider[] = [];
  for (let i = 0; i < sidecar.colliders.length && blockers.length < MAX_BLOCKERS; i++) {
    const enh = threeBoundsToEn(sidecar.colliders[i]);
    blockers.push({
      id: `${instanceId}:block:${i}`,
      canonicalId: `${sidecar.assetId}:block:${i}`,
      footprint: enBoundsToFootprint(enh),
      topH: enh.max[2],
      bottomH: enh.min[2],
      walkable: false,
    });
  }
  return { assetId: sidecar.assetId, floors, blockers, truncated: sidecar.colliders.length > MAX_BLOCKERS };
}

export function isUnresolvedUri(uri: string): boolean {
  return !uri || uri.startsWith('unresolved://');
}
