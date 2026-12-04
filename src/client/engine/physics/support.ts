/**
 * E05 physics port: real support queries over canonical colliders.
 *
 * CRITICAL BOUNDARY: this module NEVER drives the player. The host/server walk
 * authority (with Muse's rebound fix) stays the single source of truth.
 * This is a read-only spatial index over the *same canonical* collider sidecars
 * the authority uses, so turning the camera cannot make the ground disappear.
 * We deliberately do NOT enable Ammo to move the player — no two physics
 * systems may drive one player.
 */
import { CollisionSpatialIndex, type Footprint } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index';

export interface SupportCollider {
  id: string;
  footprint: Footprint;
  /** Top surface height in H metres. */
  topH: number;
  /** Bottom of the collider AABB in H metres (body-blocking rule). */
  bottomH: number;
  walkable: boolean;
  /** Stable semantic id of the authoritative collider this mirrors. */
  canonicalId: string;
}

export interface SupportQuery {
  east: number;
  north: number;
  /** Current foot height in H metres. */
  heightH: number;
  /** Maximum vertical distance below the query point to accept support. */
  maxDrop: number;
}

export interface SupportHit {
  colliderId: string;
  canonicalId: string;
  topH: number;
  /** How far below the query foot height this surface is (>=0). */
  drop: number;
}

/**
 * Client-side support index. Insert colliders from the asset sidecar (not from
 * the rendered mesh); query returns the highest walkable surface at/below the
 * feet within maxDrop. Pure read — never mutates game state.
 */
export class SupportIndex {
  private readonly index = new CollisionSpatialIndex<SupportCollider>();
  private readonly byCanonical = new Map<string, SupportCollider>();

  insert(collider: SupportCollider): void {
    if (!collider.canonicalId) throw new Error('canonicalId required');
    this.byCanonical.set(collider.canonicalId, collider);
    this.index.insert(collider.id, collider.footprint, collider);
  }

  remove(id: string): boolean {
    const c = this.index.value(id);
    if (c) this.byCanonical.delete(c.canonicalId);
    return this.index.remove(id);
  }
  get size(): number { return this.index.size; }

  /** Highest walkable top surface at/below feet within maxDrop, or null. */
  query(q: SupportQuery): SupportHit | null {
    if (![q.east, q.north, q.heightH, q.maxDrop].every(Number.isFinite) || q.maxDrop < 0) {
      throw new RangeError('invalid support query');
    }
    const refs = this.index.queryRadius(q.east, q.north, 0);
    let best: SupportHit | null = null;
    for (const ref of refs) {
      const c = this.index.value(ref.id);
      if (!c || !c.walkable) continue;
      const drop = q.heightH - c.topH;
      if (drop < -1e-6 || drop > q.maxDrop) continue;
      if (!best || c.topH > best.topH) {
        best = { colliderId: c.id, canonicalId: c.canonicalId, topH: c.topH, drop: Math.max(0, drop) };
      }
    }
    return best;
  }

  /** Named collider lookup by canonical id — used to bind visual to authority. */
  findByCanonical(canonicalId: string): SupportCollider | undefined {
    return this.byCanonical.get(canonicalId);
  }

  /**
   * Formal viewer body-blocking rule: any collider (walkable floor OR
   * non-walkable blocker) whose AABB vertically intersects the body capsule
   * at the candidate stand height blocks horizontal movement. This mirrors
   * the viewer's `h+.025 < b.max[1] && h+body-.025 > b.min[1]` check.
   */
  bodyBlocked(q: { east: number; north: number; radius: number; standH: number; bodyHeight?: number }): boolean {
    const body = q.bodyHeight ?? 1.8;
    const refs = this.index.query({
      west: q.east - q.radius, east: q.east + q.radius,
      south: q.north - q.radius, north: q.north + q.radius,
    });
    for (const ref of refs) {
      const c = this.index.value(ref.id);
      if (!c) continue;
      if (c.topH > q.standH + 0.025 && c.bottomH < q.standH + body - 0.025) return true;
    }
    return false;
  }
}
