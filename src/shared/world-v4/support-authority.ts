/**
 * Server-side support authority over the same canonical collider data the client walks on.
 *
 * Why this exists: the server has to answer "is the foot this client just reported actually
 * standing on something legal?" without trusting the client. Answering it with a different
 * approximation than the client's would produce two truths — a player standing on real ground
 * could be refused, or a player inside a wall could be accepted. So this takes the *same*
 * footprints the client's SupportIndex indexes, uses the same `CollisionSpatialIndex` from
 * `./collision-index`, and applies the same two rules:
 *
 *   1. a walkable surface must exist whose top is at or below the stand height within maxDrop
 *   2. no collider may intersect the body capsule at that stand height
 *
 * It deliberately does not implement the client's continuous-S provider (analytic triangle
 * sampling), room/layer scoping or replacement policies. Those are client-render concerns; a
 * caller that needs them must pass the resolved footprints and surfaces, not assume them here.
 *
 * The server owns whether to trust a foot. This module only reports what the data says, and is
 * pure: no I/O, no clock, no authority.
 */

import { CollisionSpatialIndex, type Footprint } from './collision-index.js';

/** One canonically-reviewed walkable surface, as the client indexes it. */
export interface SupportFixture {
  id: string;
  /** Stable identity of the source surface (assets/sidecar key), not the runtime object. */
  canonicalId: string;
  footprint: Footprint;
  /** Top of the walkable surface in canonical ENH height. */
  topH: number;
  /** Bottom of the supporting volume; used to reject a top that is not a real floor. */
  bottomH: number;
  walkable: boolean;
  /** Optional footprint polygon in ENH (east, north); an AABB alone over-accepts L shapes. */
  polygon?: readonly (readonly [number, number])[];
  domainId?: string;
  chunkId?: string;
  roomId?: string;
  layerId?: string;
}

/** One body blocker the client's capsule test uses. Not walkable; only refuses. */
export interface BlockerFixture {
  id: string;
  footprint: Footprint;
  /** Height range the blocker occupies. */
  bottomH: number;
  topH: number;
  domainId?: string;
}

export interface SupportAuthorityOptions {
  /** Same cell size the client uses; keep them equal so both index the same neighbourhoods. */
  cellSize?: number;
}

export interface FootRequest {
  south?: never;
  east: number;
  north: number;
  /** Where the body currently stands. A surface above this cannot support it. */
  standH: number;
  /** How far below the stand height a surface may still count. */
  maxDrop: number;
  domainId?: string;
}

export interface FootResolution {
  /** Height of the surface the foot is standing on. */
  topH: number;
  /** Height above that surface (0 when exactly on it). */
  drop: number;
  id: string;
  canonicalId: string;
  domainId?: string;
  chunkId?: string;
  roomId?: string;
  layerId?: string;
}

export interface BodyRequest {
  east: number;
  north: number;
  radius: number;
  /** Height of the body's feet. The capsule spans standH..standH+bodyHeight. */
  standH: number;
  bodyHeight?: number;
  domainId?: string;
}

export interface SupportAuthority {
  readonly fixtureCount: number;
  readonly blockerCount: number;
  resolveFoot(q: FootRequest): FootResolution | null;
  bodyBlocked(q: BodyRequest): boolean;
}

const DEFAULT_CELL = 16;
const EPSILON = 1e-6;
const DEFAULT_BODY_HEIGHT = 1.8;

function pointInPolygon(east: number, north: number, polygon: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ei, ni] = polygon[i]!;
    const [ej, nj] = polygon[j]!;
    if ((ni > north) !== (nj > north) && east < ((ej - ei) * (north - ni)) / (nj - ni) + ei) inside = !inside;
  }
  return inside;
}

function insideFootprint(east: number, north: number, f: Footprint): boolean {
  return east >= f.west - EPSILON && east <= f.east + EPSILON && north >= f.south - EPSILON && north <= f.north + EPSILON;
}

export function createSupportAuthority(
  fixtures: readonly SupportFixture[],
  blockers: readonly BlockerFixture[] = [],
  options: SupportAuthorityOptions = {},
): SupportAuthority {
  const cellSize = options.cellSize ?? DEFAULT_CELL;
  const surfaces = new CollisionSpatialIndex<SupportFixture>({ cellSize });
  for (const fixture of fixtures) {
    if (!Number.isFinite(fixture.topH) || !Number.isFinite(fixture.bottomH) || fixture.topH < fixture.bottomH) {
      throw new RangeError(`invalid fixture heights: ${fixture.id}`);
    }
    // insert() overwrites silently, so duplicates must be caught here.
    if (surfaces.value(fixture.id) !== undefined) throw new RangeError(`duplicate fixture id: ${fixture.id}`);
    surfaces.insert(fixture.id, fixture.footprint, fixture);
  }
  const bodies = new CollisionSpatialIndex<BlockerFixture>({ cellSize });
  for (const blocker of blockers) {
    if (!Number.isFinite(blocker.topH) || !Number.isFinite(blocker.bottomH) || blocker.topH < blocker.bottomH) {
      throw new RangeError(`invalid blocker heights: ${blocker.id}`);
    }
    if (bodies.value(blocker.id) !== undefined) throw new RangeError(`duplicate blocker id: ${blocker.id}`);
    bodies.insert(blocker.id, blocker.footprint, blocker);
  }

  return {
    fixtureCount: surfaces.size,
    blockerCount: bodies.size,
    resolveFoot(q) {
      if (![q.east, q.north, q.standH, q.maxDrop].every(Number.isFinite) || q.maxDrop < 0) {
        throw new RangeError('invalid foot request');
      }
      let best: FootResolution | null = null;
      for (const ref of surfaces.queryRadius(q.east, q.north, 0)) {
        const f = surfaces.value(ref.id);
        if (!f || !f.walkable) continue;
        if (q.domainId && f.domainId && q.domainId !== f.domainId) continue;
        if (!insideFootprint(q.east, q.north, f.footprint)) continue;
        if (f.polygon && !pointInPolygon(q.east, q.north, f.polygon)) continue;
        const drop = q.standH - f.topH;
        // Standing below the surface (drop < 0) is inside it, not on it.
        if (drop < -EPSILON || drop > q.maxDrop + EPSILON) continue;
        if (!best || f.topH > best.topH) {
          best = { topH: f.topH, drop: Math.max(0, drop), id: f.id, canonicalId: f.canonicalId,
            ...(f.domainId === undefined ? {} : { domainId: f.domainId }),
            ...(f.chunkId === undefined ? {} : { chunkId: f.chunkId }),
            ...(f.roomId === undefined ? {} : { roomId: f.roomId }),
            ...(f.layerId === undefined ? {} : { layerId: f.layerId }) };
        }
      }
      return best;
    },
    bodyBlocked(q) {
      if (![q.east, q.north, q.radius, q.standH].every(Number.isFinite) || q.radius < 0) {
        throw new RangeError('invalid body request');
      }
      const bodyHeight = q.bodyHeight ?? DEFAULT_BODY_HEIGHT;
      const bodyBottom = q.standH;
      const bodyTop = q.standH + bodyHeight;
      // Query the capsule's horizontal extent, then test overlap exactly.
      for (const ref of bodies.queryRadius(q.east, q.north, q.radius)) {
        const b = bodies.value(ref.id);
        if (!b) continue;
        if (q.domainId && b.domainId && q.domainId !== b.domainId) continue;
        // Vertical overlap: the capsule must actually intersect the blocker's height range.
        if (b.topH <= bodyBottom + EPSILON || b.bottomH >= bodyTop - EPSILON) continue;
        // Horizontal overlap: circle against the expanded box.
        const cx = Math.max(b.footprint.west, Math.min(q.east, b.footprint.east));
        const cn = Math.max(b.footprint.south, Math.min(q.north, b.footprint.north));
        const dx = q.east - cx;
        const dn = q.north - cn;
        if (dx * dx + dn * dn <= q.radius * q.radius + EPSILON) return true;
      }
      return false;
    },
  };
}
