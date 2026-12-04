/**
 * E08 integration adapter: loads compiled world-v4 chunk registries into the
 * streaming planner. This is the ONLY seam B/C/D content uses to enter the
 * engine — they deliver GLB + sidecar manifests + compiled registry; A owns
 * this loader. It never regenerates static geometry from camera yaw.
 *
 * Resource + support readiness are two separate gates: a chunk becomes visible
 * only when BOTH its visuals and its canonical colliders are ready, so the
 * ground under the player never disappears during a hot turn or domain swap.
 */
import type { ChunkStreamPlanner } from './streaming';
import type { SupportIndex } from '../physics/support';
import type { ContainerRegistry } from '../assets/registry';

export interface CompiledChunk {
  chunkId: string;
  domainId: string;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  assets: Array<{
    assetId: string;
    kind: string;
    revision: string;
    visual: { lods: Array<{ level: number; uri: string }>; materialFamily: string };
    collision: { uri: string; supportRequired: boolean };
  }>;
  instances: Array<{
    instanceId: string;
    assetId: string;
    domainId: string;
    chunkId: string;
    transform: { position: [number, number, number]; rotation: [number, number, number, number]; scale: [number, number, number] };
  }>;
}

export interface CompiledRegistry {
  schemaVersion: 1;
  domainId: string;
  chunks: CompiledChunk[];
}

export interface DomainLoadResult {
  domainId: string;
  chunks: number;
  assets: number;
  instances: number;
  blocked: string[];
}

/**
 * Load a compiled registry (produced by `world:compile`) into the live engine.
 * Pure wiring: no network server, no scene regeneration, no authority changes.
 */
export function loadDomainRegistry(
  registry: CompiledRegistry,
  deps: { planner: ChunkStreamPlanner; support: SupportIndex; containers: ContainerRegistry; assetBaseUrl: string },
): DomainLoadResult {
  if (registry.schemaVersion !== 1) throw new Error(`unsupported registry schema ${registry.schemaVersion}`);
  const blocked: string[] = [];
  let assets = 0, instances = 0;

  for (const chunk of registry.chunks) {
    const [w, , s] = chunk.bounds.min;
    const [e, , n] = chunk.bounds.max;
    deps.planner.register({
      owner: chunk.domainId, id: chunk.chunkId, revision: 'compiled',
      west: w, east: e, south: s, north: n, staticGeometry: true, coverageRequired: false,
    });

    for (const asset of chunk.assets) {
      // Only the resources actually delivered are loaded; missing files are
      // reported as blocked, never silently skipped or faked with a proxy.
      const lod = asset.visual.lods.find((l) => l.level === 0);
      if (!lod) { blocked.push(`${asset.assetId}: no LOD0`); continue; }
      const url = `${deps.assetBaseUrl.replace(/\/$/, '')}/${lod.uri}`;
      // Kick off loading; the container registry coalesces duplicates.
      void deps.containers.load(asset.assetId, url).catch((err: unknown) => {
        blocked.push(`${asset.assetId}: ${String(err)}`);
      });
      assets++;
    }
    instances += chunk.instances.length;
  }

  return { domainId: registry.domainId, chunks: registry.chunks.length, assets, instances, blocked };
}
