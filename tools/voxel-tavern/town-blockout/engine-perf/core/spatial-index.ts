import type {PerfFoot} from '../residency';
import {chunkDistance} from '../residency';
import type {ChunkDescriptor} from './contracts';

/**
 * Uniform-grid spatial index for chunk descriptors.
 *
 * The planner must never scan every registered chunk each frame: a town is
 * expected to grow to thousands of chunks as world content is authored. Cells
 * are indexed by the chunk's world AABB footprint; a query walks only the cells
 * overlapping the search square and re-checks the exact distance.
 *
 * The index stores references only. It never owns or mutates descriptors.
 */
export class ChunkSpatialIndex {
  private readonly cells = new Map<string, Set<ChunkDescriptor>>();
  private readonly chunkCells = new Map<ChunkDescriptor, string[]>();
  private readonly cellSize: number;

  constructor(cellSize = 128) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('cellSize');
    this.cellSize = cellSize;
  }

  get size(): number {
    return this.chunkCells.size;
  }

  private cellCoord(value: number): number {
    return Math.floor(value / this.cellSize);
  }

  private cellsOf(chunk: ChunkDescriptor): string[] {
    const west = this.cellCoord(chunk.west);
    const east = this.cellCoord(chunk.east);
    const south = this.cellCoord(chunk.south);
    const north = this.cellCoord(chunk.north);
    const result: string[] = [];
    for (let northCell = north; northCell >= south; northCell -= 1) {
      for (let eastCell = west; eastCell <= east; eastCell += 1) {
        result.push(`${eastCell}:${northCell}`);
      }
    }
    return result;
  }

  insert(chunk: ChunkDescriptor): void {
    if (this.chunkCells.has(chunk)) return;
    const cells = this.cellsOf(chunk);
    this.chunkCells.set(chunk, cells);
    for (const cell of cells) {
      let bucket = this.cells.get(cell);
      if (!bucket) {
        bucket = new Set();
        this.cells.set(cell, bucket);
      }
      bucket.add(chunk);
    }
  }

  remove(chunk: ChunkDescriptor): boolean {
    const cells = this.chunkCells.get(chunk);
    if (!cells) return false;
    this.chunkCells.delete(chunk);
    for (const cell of cells) {
      const bucket = this.cells.get(cell);
      if (!bucket) continue;
      bucket.delete(chunk);
      if (bucket.size === 0) this.cells.delete(cell);
    }
    return true;
  }

  /** Chunks whose AABB is within `radius` metres of the foot point. */
  query(foot: PerfFoot, radius: number): ChunkDescriptor[] {
    if (!Number.isFinite(radius) || radius < 0) throw new RangeError('radius');
    const minEast = this.cellCoord(foot.east - radius);
    const maxEast = this.cellCoord(foot.east + radius);
    const minNorth = this.cellCoord(foot.north - radius);
    const maxNorth = this.cellCoord(foot.north + radius);
    const seen = new Set<ChunkDescriptor>();
    const result: ChunkDescriptor[] = [];
    for (let northCell = minNorth; northCell <= maxNorth; northCell += 1) {
      for (let eastCell = minEast; eastCell <= maxEast; eastCell += 1) {
        const bucket = this.cells.get(`${eastCell}:${northCell}`);
        if (!bucket) continue;
        for (const chunk of bucket) {
          if (seen.has(chunk)) continue;
          seen.add(chunk);
          if (chunkDistance(chunk, foot) <= radius) result.push(chunk);
        }
      }
    }
    return result;
  }

  clear(): void {
    this.cells.clear();
    this.chunkCells.clear();
  }
}
