import {Box3, Group, Mesh, type Object3D} from 'three';
import type {BuildRequest, ChunkDescriptor, MeshBuilder, Resource} from '../core/contracts';
import {estimateThreeBytes, type ThreePayload} from './three-render-port';

export type WorldChunkOptions = {
  /** Distinct owner for the host domain, e.g. the terrain or architecture line. */
  owner: string;
  /** Grid cell size in metres. World convention: X = east, Z = -north. */
  cellSize?: number;
  /** Extra revision salt, bumped when the host knows the content changed. */
  version?: string;
  coverageRequired?(object: Object3D): boolean;
  staticGeometry?(object: Object3D): boolean;
  /** Skip scenery the host already streams or animates itself. */
  include?(object: Object3D): boolean;
  /** Cap how many grid cells one oversized object may join (default 64). */
  maxCellsPerObject?: number;
};

export type WorldChunk = {
  key: string;
  descriptor: ChunkDescriptor;
  objects: Object3D[];
};

export type ThreeWorldAdapter = {
  chunks: WorldChunk[];
  /** Builds a shared-geometry visual for a chunk: cheap, never uploads. */
  builder: MeshBuilder<ThreePayload>;
};

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash ^ 0x9e3779b9).toString(36).padStart(7, '0');
}

/** Stable revision from the participating objects, never from wall-clock time. */
export function chunkRevision(objects: readonly Object3D[], salt = ''): string {
  const parts = objects.map((object) => `${object.uuid}:${object.name}`).sort().join('|');
  return `w${fnv1a(`${salt}|${parts}`)}`;
}

const cellIndex = (value: number, size: number): number => Math.floor(value / size);

/**
 * Splits an arbitrary host subtree into spatial chunks without knowing what it
 * contains: no region, building or mountain names, only world bounds. An object
 * spanning many cells joins every cell it covers so a sightline never misses
 * geometry; an object larger than `maxCellsPerObject` becomes one oversized
 * chunk instead of exploding the grid.
 */
export function describeWorldChunks(world: Object3D, options: WorldChunkOptions): ThreeWorldAdapter {
  const cellSize = options.cellSize ?? 64;
  if (!(cellSize > 0)) throw new RangeError('cellSize must be positive');
  const maxCells = options.maxCellsPerObject ?? 64;
  world.updateWorldMatrix(true, true);
  const cells = new Map<string, {west: number; east: number; south: number; north: number; objects: Object3D[]}>();
  const oversized: WorldChunk[] = [];
  world.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (options.include && !options.include(mesh)) return;
    const box = new Box3().setFromObject(mesh, true);
    if (box.isEmpty() || ![box.min.x, box.max.x, box.min.z, box.max.z].every(Number.isFinite)) return;
    const west = box.min.x;
    const east = box.max.x;
    const south = -box.max.z;
    const north = -box.min.z;
    const x0 = cellIndex(west, cellSize);
    const x1 = cellIndex(east - 1e-6, cellSize);
    const z0 = cellIndex(box.min.z, cellSize);
    const z1 = cellIndex(box.max.z - 1e-6, cellSize);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > maxCells) {
      oversized.push({
        key: `oversized:${mesh.uuid}`,
        descriptor: {
          owner: options.owner,
          id: `oversized-${oversized.length}`,
          revision: chunkRevision([mesh], options.version ?? ''),
          west,
          east,
          south,
          north,
          staticGeometry: options.staticGeometry ? options.staticGeometry(mesh) : true,
          coverageRequired: options.coverageRequired ? options.coverageRequired(mesh) : false,
        },
        objects: [mesh],
      });
      return;
    }
    for (let xi = x0; xi <= x1; xi += 1) {
      for (let zi = z0; zi <= z1; zi += 1) {
        const id = `${xi}/${zi}`;
        let cell = cells.get(id);
        if (!cell) {
          cell = {west: xi * cellSize, east: (xi + 1) * cellSize, south: -((zi + 1) * cellSize), north: -zi * cellSize, objects: []};
          cells.set(id, cell);
        }
        cell.objects.push(mesh);
      }
    }
  });
  const chunks: WorldChunk[] = [];
  for (const [key, cell] of cells) {
    chunks.push({
      key,
      descriptor: {
        owner: options.owner,
        id: key,
        revision: chunkRevision(cell.objects, options.version ?? ''),
        west: cell.west,
        east: cell.east,
        south: cell.south,
        north: cell.north,
        staticGeometry: options.staticGeometry ? cell.objects.every((object) => options.staticGeometry!(object)) : true,
        coverageRequired: options.coverageRequired ? cell.objects.some((object) => options.coverageRequired!(object)) : false,
      },
      objects: cell.objects,
    });
  }
  chunks.push(...oversized);
  return {chunks, builder: createWorldBuilder(chunks)};
}

/**
 * Clones the participating meshes for one chunk. Clones share geometry and
 * materials with the host world, so the payload is *not owned*: eviction hides
 * it and the host keeps its scenery. No geometry is duplicated on the CPU,
 * which keeps this adapter on the cheap side of the build budget.
 */
export function createWorldBuilder(chunks: readonly WorldChunk[]): MeshBuilder<ThreePayload> {
  const byKey = new Map<string, WorldChunk>();
  for (const chunk of chunks) byKey.set(JSON.stringify([chunk.descriptor.owner, chunk.descriptor.id, chunk.descriptor.revision]), chunk);
  return {
    async build({key: request}: BuildRequest): Promise<Resource<ThreePayload>> {
      const key = JSON.stringify([request.owner, request.id, request.revision]);
      const chunk = byKey.get(key);
      if (!chunk) throw new RangeError(`no world chunk for ${key}`);
      const container = new Group();
      container.name = `${request.owner}:${request.id}:${request.tier}`;
      const clones: Object3D[] = [];
      for (const object of chunk.objects) {
        const clone = object.clone(false);
        clone.matrixAutoUpdate = false;
        clone.matrix.copy(object.matrixWorld);
        container.add(clone);
        clones.push(clone);
      }
      const bytes = clones.reduce((sum, clone) => sum + estimateThreeBytes(clone), 0);
      return {
        value: {object: container, bytes, owned: false},
        bytes,
        dispose: () => {
          for (const clone of clones) clone.removeFromParent();
        },
      };
    },
  };
}
