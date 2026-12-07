import type { SupportSurfaceProvider, SurfaceBounds } from './support';
import { northRidgeFrame, northRidgeSummit, sampleNorthRidge350 } from '../../../../tools/voxel-tavern/town-blockout/north-ridge-350-terrain';

/** Exact continuous support adapter for the same canonical height function used
 * by the 3.x mountain terrain builder. It is scoped to a mounted legacy chunk;
 * scenic ridge-shell GLBs never become support and no horizontal tile is made.
 */
export function createNorthRidgeTerrainSupportProvider(chunkId: string, bounds: SurfaceBounds): SupportSurfaceProvider {
  if (!chunkId) throw new Error('north ridge chunk id required');
  const clipped: SurfaceBounds = {
    west: Math.max(0, bounds.west), east: Math.min(northRidgeFrame.width, bounds.east),
    south: Math.max(270, bounds.south), north: Math.min(northRidgeFrame.depth, bounds.north),
    bottomH: 18, topH: northRidgeSummit.height,
  };
  if (clipped.west > clipped.east || clipped.south > clipped.north) throw new RangeError(`north ridge scope outside canonical terrain: ${chunkId}`);
  const insideProfile = (east: number, north: number) => {
    const dn = north - northRidgeSummit.north;
    const d = Math.hypot((east - northRidgeSummit.east) / 330, dn / (dn < 0 ? 380 : 170));
    return east >= clipped.west && east <= clipped.east && north >= clipped.south && north <= clipped.north && d < 1;
  };
  const heightAt = (east: number, north: number) => sampleNorthRidge350(east, north);
  return {
    id: `legacy.north-ridge.canonical-height.v1:${chunkId}`,
    domainId: 'mountain',
    bounds: clipped,
    sample(east, north) {
      if (!insideProfile(east, north)) return null;
      const epsilon = 0.025;
      const dhde = (heightAt(east + epsilon, north) - heightAt(east - epsilon, north)) / (2 * epsilon);
      const dhdn = (heightAt(east, north + epsilon) - heightAt(east, north - epsilon)) / (2 * epsilon);
      const inv = 1 / Math.hypot(dhde, dhdn, 1);
      return { heightH: heightAt(east, north), normal: [-dhde * inv, -dhdn * inv, inv] };
    },
  };
}
