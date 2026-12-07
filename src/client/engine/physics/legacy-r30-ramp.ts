import { r30LinkFloor, type R30DepthLink } from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import type { SupportSurfaceProvider } from './support';

/**
 * Exact, bounded S provider for the canonical legacy R30 connectors. It calls
 * the original analytic corridor floor function; it never fits or expands a
 * GLB/AABB and returns null outside the authored link interval and width.
 * Domain/room/layer are mandatory because this surface alone grants no seam or
 * server transfer authority.
 */
export function createLegacyR30RampSupport(link: R30DepthLink, scope: {
  domainId: string; roomId: string; layerId: string;
}): SupportSurfaceProvider {
  if (!scope.domainId || !scope.roomId || !scope.layerId) throw new Error('R30 support requires explicit domain/room/layer scope');
  const dx = link.end.east - link.start.east;
  const dn = link.end.north - link.start.north;
  const eastAxis = dx / link.length;
  const northAxis = dn / link.length;
  const halfWidth = link.width / 2;
  // Only compensate for projection round-off at authored boundaries; this is
  // an ULP-scale clamp, not geometric tolerance, AABB inflation, or extrapolation.
  const projectionEpsilon = Math.max(Math.abs(link.start.east), Math.abs(link.start.north),
    Math.abs(link.end.east), Math.abs(link.end.north), link.length, 1) * Number.EPSILON * 64;
  const ends = [0, link.length].flatMap((along) => {
    const centerE = link.start.east + eastAxis * along;
    const centerN = link.start.north + northAxis * along;
    return [-halfWidth, halfWidth].map((lateral) => [
      centerE - northAxis * lateral,
      centerN + eastAxis * lateral,
    ] as const);
  });
  const floorEnds = [link.start.height, link.end.height];
  const bounds = {
    west: Math.min(...ends.map((p) => p[0])), east: Math.max(...ends.map((p) => p[0])),
    south: Math.min(...ends.map((p) => p[1])), north: Math.max(...ends.map((p) => p[1])),
    bottomH: Math.min(...floorEnds), topH: Math.max(...floorEnds),
  };
  return {
    id: `legacy-r30-ramp:${link.id}`,
    domainId: scope.domainId,
    roomId: scope.roomId,
    layerId: scope.layerId,
    bounds,
    sample(east, north) {
      if (!Number.isFinite(east) || !Number.isFinite(north)) return null;
      const de = east - link.start.east;
      const dn0 = north - link.start.north;
      const alongRaw = de * eastAxis + dn0 * northAxis;
      const lateralRaw = -de * northAxis + dn0 * eastAxis;
      if (alongRaw < -projectionEpsilon || alongRaw > link.length + projectionEpsilon
        || Math.abs(lateralRaw) > halfWidth + projectionEpsilon) return null;
      const along = Math.max(0, Math.min(link.length, alongRaw));
      const heightH = r30LinkFloor(link, along);
      if (heightH === undefined) return null;
      const slope = along < link.landingRun || along > link.length - link.landingRun
        ? 0 : (link.end.height - link.start.height) / (link.length - 2 * link.landingRun);
      const length = Math.hypot(slope * eastAxis, slope * northAxis, 1);
      return {
        heightH,
        normal: [-slope * eastAxis / length, -slope * northAxis / length, 1 / length] as const,
      };
    },
  };
}
