/**
 * Local collision queries over a uniform grid.
 *
 * The town's walk authority stays where it is (the host viewer): this index only
 * answers "which colliders are near this point/box", so a host can replace a
 * linear scan over hundreds of props with a bounded cell lookup. It stores
 * footprints, not meshes, and never resolves collisions itself.
 */
export type Footprint = Readonly<{west: number; east: number; south: number; north: number}>;

export type ColliderRef = Readonly<{id: string; footprint: Footprint}>;

export type CollisionIndexOptions = Readonly<{
  /** Same footprint must touch every cell it covers, so keep this conservative. */
  cellSize?: number;
}>;

const EPSILON = 1e-6;

function assertFootprint(footprint: Footprint): void {
  if (![footprint.west, footprint.east, footprint.south, footprint.north].every(Number.isFinite)) throw new RangeError('invalid footprint');
  if (footprint.west > footprint.east || footprint.south > footprint.north) throw new RangeError('invalid footprint order');
}

export class CollisionSpatialIndex<T = unknown> {
  private readonly cellSize: number;
  private readonly entries = new Map<string, {footprint: Footprint; value: T; cells: string[]}>();
  private readonly cells = new Map<string, Set<string>>();

  constructor(options: CollisionIndexOptions = {}) {
    const cellSize = options.cellSize ?? 16;
    if (!(cellSize > EPSILON)) throw new RangeError('cellSize');
    this.cellSize = cellSize;
  }

  get size(): number {
    return this.entries.size;
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private coordinates(footprint: Footprint): string[] {
    const size = this.cellSize;
    const west = Math.floor(footprint.west / size);
    const east = Math.floor((footprint.east + EPSILON) / size);
    const south = Math.floor(footprint.south / size);
    const north = Math.floor((footprint.north + EPSILON) / size);
    const keys: string[] = [];
    for (let cx = west; cx <= east; cx += 1) {
      for (let cz = south; cz <= north; cz += 1) keys.push(this.cellKey(cx, cz));
    }
    return keys;
  }

  insert(id: string, footprint: Footprint, value: T): void {
    if (!id) throw new Error('collider id required');
    assertFootprint(footprint);
    this.remove(id);
    const cells = this.coordinates(footprint);
    this.entries.set(id, {footprint, value, cells});
    for (const key of cells) {
      const bucket = this.cells.get(key);
      if (bucket) bucket.add(id);
      else this.cells.set(key, new Set([id]));
    }
  }

  remove(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    for (const key of entry.cells) {
      const bucket = this.cells.get(key);
      if (!bucket) continue;
      bucket.delete(id);
      if (!bucket.size) this.cells.delete(key);
    }
    this.entries.delete(id);
    return true;
  }

  clear(): void {
    this.entries.clear();
    this.cells.clear();
  }

  /** Colliders whose footprint overlaps the query box; deterministic by id. */
  query(box: Footprint): ColliderRef[] {
    assertFootprint(box);
    const seen = new Set<string>();
    const results: ColliderRef[] = [];
    for (const key of this.coordinates(box)) {
      const bucket = this.cells.get(key);
      if (!bucket) continue;
      for (const id of bucket) {
        if (seen.has(id)) continue;
        seen.add(id);
        const entry = this.entries.get(id);
        if (!entry) continue;
        if (entry.footprint.west > box.east || entry.footprint.east < box.west) continue;
        if (entry.footprint.south > box.north || entry.footprint.north < box.south) continue;
        results.push({id, footprint: entry.footprint});
      }
    }
    results.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    return results;
  }

  /** Small local query: a point plus radius, the usual player/physics query. */
  queryRadius(east: number, north: number, radius: number): ColliderRef[] {
    if (![east, north, radius].every(Number.isFinite) || radius < 0) throw new RangeError('invalid query');
    return this.query({west: east - radius, east: east + radius, south: north - radius, north: north + radius});
  }

  value(id: string): T | undefined {
    return this.entries.get(id)?.value;
  }
}
