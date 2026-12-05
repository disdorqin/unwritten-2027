import { bridgeAt, createTerrainGrid, gridStep, worldBounds } from '../../../../tools/voxel-tavern/town-blockout/terrain';
import type { SupportSurfaceProvider } from './support';

/**
 * Coarse 4 m legacy walk boxes are retained as fallback/compatibility data,
 * but the original town builder's 1 m Float32 triangle grid is the canonical
 * S authority wherever those boxes came from terrain capture. This adapter
 * shares that exact source function and never extrapolates outside its domain.
 */
export const LEGACY_TOWN_TERRAIN_SOURCES = Object.freeze([
  'uw.town.town-street.original-town-walk.01',
  'uw.town.town-core.town-fill-b1.01',
  'uw.town.town-core.town-fill-b3.01',
  'uw.town.town-core.town-fill-b3x.01',
  'uw.town.town-core.town-fill-b6.01',
  'uw.town.town-core.town-fill-east.01',
  'uw.town.town-core.town-fill-lake-east.01',
  'uw.town.town-core.town-fill-north-west.01',
  'uw.town.town-core.town-fill-north.01',
  'uw.town.town-core.town-fill-plum-slope.01',
  'uw.town.town-core.town-fill-reed-marsh.01',
  'uw.town.town-core.town-fill-rime-grove.01',
  'uw.town.town-core.town-fill-south-gate.01',
]);

export interface LegacyTownTerrainChunkScope {
  chunkId: string;
  bounds: { west: number; east: number; south: number; north: number; bottomH: number; topH: number };
  sourceCanonicalIds: ReadonlyArray<string>;
}

/** Builds one canonical 1 m sample grid; returned providers are cheap per-chunk views. */
export function createLegacyTownTerrainSupportFactory(): (scope: LegacyTownTerrainChunkScope) => SupportSurfaceProvider {
  const grid = createTerrainGrid();
  const sample = (east: number, north: number) => {
    if (!Number.isFinite(east) || !Number.isFinite(north)
      || east < 0 || east > worldBounds.width || north < 0 || north > worldBounds.depth) return null;
    const heightH = grid.heightAt(east, north);
    if (!Number.isFinite(heightH)) return null;

    // Match createTerrainGrid.groundHeightAt's exact two-triangle cell split.
    // Bridge surfaces are flat and supplied by the canonical bridge authority.
    if (bridgeAt(east, north)) return { heightH, normal: [0, 0, 1] as const };
    const gx = east / gridStep, gn = north / gridStep;
    const i = Math.min(Math.floor(gx), grid.gridWidth - 2);
    const j = Math.min(Math.floor(gn), grid.gridDepth - 2);
    const u = gx - i, v = gn - j;
    const a = grid.elevation[j * grid.gridWidth + i]!;
    const b = grid.elevation[j * grid.gridWidth + i + 1]!;
    const c = grid.elevation[(j + 1) * grid.gridWidth + i]!;
    const d = grid.elevation[(j + 1) * grid.gridWidth + i + 1]!;
    const dhde = u + v <= 1 ? b - a : d - c;
    const dhdn = u + v <= 1 ? c - a : d - b;
    const inv = 1 / Math.hypot(dhde, dhdn, 1);
    return { heightH, normal: [-dhde * inv, -dhdn * inv, inv] as const };
  };
  return scope => ({ id: `legacy-town.canonical-terrain.v1:${scope.chunkId}`,
    domainId: 'town', replacesSourceCanonicalIds: scope.sourceCanonicalIds,
    bounds: scope.bounds, sample });
}
