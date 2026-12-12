/** C2. The original grid already draws the two ice caps outside the west
 * approach corridor. Lease only their missing centre-foot samples to the
 * existing island. No ice plane, portal, authority change or floor override. */
import { isMirrorLakeIce, mirrorLake } from '../../../shared/mirror-lake';
import { isWater } from '../../../../tools/voxel-tavern/town-blockout/terrain';
import type { SurfaceBounds, SupportSurfaceProvider } from '../physics/support';
import type { LegacyTownTerrainChunkScope } from '../physics/legacy-town-terrain';
import type { CompiledRegistry } from './domain-loader';
import island from '../../../../assets-source/world-v4/legacy/runtime/c-mirror-lake-frame-r2.review.json';

export const mirrorEdgeOwner = island.chunk.chunkId;
const [e, n] = mirrorLake.center, [re, rn] = mirrorLake.radius;
// The old 4 m floor boxes extend 2 m beyond the street chunk's visible
// bounds. Floors 17..19 and 39..42 intersect these caps. Beyond 42 there
// is a missing row (E59/N235), so exclude their footprint only up to its
// actual northern face, not an infinite east/west strip.
const streetFloorWest = 58.885, lastFloorNorth = 234.853;
const bounds = {
  west: e - re, east: streetFloorWest + 2, south: n - rn, north: n + rn,
  bottomH: mirrorLake.height, topH: mirrorLake.height,
};

/** Include the actual terrain scope in spatial lookup before indexing,
 * otherwise a legitimate checkpoint in a cap cannot find its mounted owner.
 * The AABB itself grants no support. Keep all original V/S pins and poses. */
export function includeMirrorIceEdge(registry: CompiledRegistry): CompiledRegistry {
  const owner = registry.chunks.find(c => c.chunkId === mirrorEdgeOwner);
  if (owner?.domainId !== 'town' || owner.instances.length !== 1 ||
      owner.instances[0].instanceId !== island.chunk.instances[0].instanceId ||
      registry.sharedAssets?.[owner.instances[0].assetId]?.visual.lods[0].sha256 !== island.vHash)
    throw Error('expected original R2 mirror island in town');
  return { ...registry, chunks: registry.chunks.map(c => c !== owner ? c : {
    ...c, bounds: {
      min: [bounds.west, bounds.south, c.bounds.min[2]],
      max: [bounds.east, bounds.north, c.bounds.max[2]],
    },
  }) };
}

export function originalMirrorIceEdge(
  makeTerrain: (scope: LegacyTownTerrainChunkScope) => SupportSurfaceProvider,
  otherTerrain: readonly SurfaceBounds[],
  readyAt: (east: number, north: number) => boolean,
): SupportSurfaceProvider {
  const provider = makeTerrain({ chunkId: mirrorEdgeOwner, bounds, sourceCanonicalIds: [] });
  return { ...provider, chunkId: mirrorEdgeOwner, sample(east, north) {
    // N140..220 belongs to original-town-west-approach, including the
    // island stairs. Do not temporarily fill it before that intake is ready.
    if (east >= bounds.east || (east >= streetFloorWest && north <= lastFloorNorth) ||
        (north >= 140 && north <= 220) ||
        !isMirrorLakeIce(east, north) || isWater(east, north) ||
        otherTerrain.some(b => east >= b.west && east <= b.east && north >= b.south && north <= b.north) ||
        !readyAt(east, north)) return null;
    const sample = provider.sample(east, north);
    return sample?.heightH === mirrorLake.height ? sample : null;
  } };
}
