import type * as THREE from 'three';
import {auditScene} from './scene-audit';
import type {SceneAudit, SceneAuditOptions} from './scene-audit';
import {describeWorldChunks} from './three-world-adapter';
import type {WorldChunkOptions} from './three-world-adapter';

/**
 * One read-only report an owner can run against any future world.
 *
 * It answers the two questions every new map/terrain/building line has before
 * it can use the engine: (1) how many streamable chunks does this content
 * produce, and (2) what would the unified draw path save. Nothing here knows a
 * region or model name, and the scene is never mutated.
 */
export type WorldAuditOptions = SceneAuditOptions & {
  owner?: string;
  /** Grid cell size for chunking, in metres (world X = east, Z = -north). */
  cellSize?: number;
  maxCellsPerObject?: number;
  include?(object: THREE.Object3D): boolean;
};

export type WorldAudit = {
  scene: SceneAudit;
  chunkCount: number;
  /** First chunk ids, for a quick human check (never the full list). */
  chunkIds: string[];
  warnings: string[];
};

const CHUNK_WARN = 4096;

export function auditWorld(world: THREE.Object3D, options: WorldAuditOptions = {}): WorldAudit {
  const scene = auditScene(world, options);
  const chunkOptions: WorldChunkOptions = {
    owner: options.owner ?? 'world-audit',
    cellSize: options.cellSize,
    maxCellsPerObject: options.maxCellsPerObject,
    coverageRequired: () => false,
    include: options.include,
  };
  const {chunks} = describeWorldChunks(world, chunkOptions);
  const warnings = [...scene.warnings];
  if (chunks.length === 0) warnings.push('no chunkable static objects: nothing to stream');
  if (chunks.length > CHUNK_WARN) {
    warnings.push(`chunk count ${chunks.length} exceeds ${CHUNK_WARN}: raise cellSize or split the world`);
  }
  return {
    scene,
    chunkCount: chunks.length,
    chunkIds: chunks.slice(0, 64).map((chunk) => chunk.descriptor.id),
    warnings,
  };
}
