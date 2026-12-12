import type { Application } from 'playcanvas';
import type { SupportIndex, SupportSurfaceProvider } from '../physics/support';
import { createOriginalFrontForest, type ForestPlacement } from './original-front-forest';
import { originalForestParts } from './original-front-forest-parts';
import { originalFrontForestPlacements } from './original-front-forest-placements';

type Foot = { east: number; north: number };
type Tile = Foot & { key: string; chunk: string; domain: string; trees: ForestPlacement[] };
type Lease = { tile: Tile; update(p: Foot): void; release(): void };

// Terrain bins start at N270, whereas 3.6 used multiples of 64 for forest LOD.
// Split along both grids, and never round a placement onto an adjacent surface.
export function forestTiles(surfaces: ReadonlyMap<string, SupportSurfaceProvider>) {
  const tiles = new Map<string, Tile>();
  for (const [chunk, s] of surfaces) {
    if (!chunk.startsWith('front-r2/')) continue;
    const b = s.bounds;
    for (const p of originalFrontForestPlacements) {
      if (p.east < b.west || p.east >= b.east || p.north < b.south || p.north >= b.north) continue;
      const hit = s.sample(p.east,p.north);
      if (!hit || Math.abs(hit.heightH-p.height) > .14) continue;
      const x = Math.floor(p.east/64), z = Math.floor(p.north/64);
      const key = chunk + '/' + x + ',' + z;
      let tile = tiles.get(key);
      if (!tile) {
        tile = {key,chunk,domain:s.domainId,east:x*64+32,north:z*64+32,trees:[]};
        tiles.set(key,tile);
      }
      tile.trees.push(p);
    }
  }
  return [...tiles.values()];
}

export function createRidgeTreeLeases(app: Application, support: Pick<SupportIndex,'registerSurface'>,
  surfaces: ReadonlyMap<string, SupportSurfaceProvider>, build = createOriginalFrontForest) {
  const tiles = forestTiles(surfaces);
  const active = new Map<string, Lease>();
  let mounted: ReadonlySet<string> = new Set(), dirty = false, domain = '', disposed = false;

  // LOD depends on horizontal feet and resident tiles, never camera yaw.
  let lastEast=NaN, lastNorth=NaN;
  function acquire(tile: Tile): Lease {
    const visual = build(app,tile.trees,originalForestParts);
    const {near,far} = visual.tiers();
    const releases: Array<()=>void> = [];
    const release = () => {
      for (const off of releases) off();
      visual.destroy();
    };
    try {
      if (!near || !far) throw Error('Incomplete forest tier ' + tile.key);
      near.name += ':' + tile.key;
      far.name += ':' + tile.key;
      for (const obstacle of visual.obstacles) {
        releases.push(support.registerSurface({...obstacle,domainId:tile.domain,chunkId:tile.chunk}));
      }
      return {tile, release, update(p) {
        const detail = Math.hypot(p.east-tile.east,p.north-tile.north) < (near.enabled ? 114 : 90);
        near.enabled = detail;
        far.enabled = !detail;
      }};
    } catch (e) { release(); throw e; }
  }
  return {
    sync(ids: ReadonlySet<string>) {
      mounted = ids;
      dirty = true;
      for (const [key,l] of active) if (!ids.has(l.tile.chunk)) {
        l.release(); active.delete(key);
      }
    },
    update(nextDomain: string, p: Foot) {
      if (disposed) return;
      if (domain !== nextDomain) {
        for (const l of active.values()) l.release();
        active.clear();
        domain = nextDomain;
        dirty = true;
      }
      if (!dirty && p.east===lastEast && p.north===lastNorth) return;
      if (dirty) {
        for (const t of tiles) if (domain === t.domain && mounted.has(t.chunk) && !active.has(t.key)) {
          active.set(t.key,acquire(t));
        }
        dirty = false;
      }
      for (const l of active.values()) l.update(p);
      lastEast=p.east; lastNorth=p.north;
    },
    destroy() {
      disposed = true;
      for (const l of active.values()) l.release();
      active.clear();
    },
  };
}
