/**
 * E03 assets port: PlayCanvas container loading + semantic entity hierarchy.
 * Uses the official load-assets workflow: load `.glb` as `container`, then
 * `instantiateRenderEntity()` (never instantiateModelEntity). Decoders are
 * configured once by the owner; Meshopt is supported from Engine 2.24.
 *
 * State authority is never read from GLB extras — the game server / presence
 * owns it. Dynamic assets get a stable semanticRoot that visual bindings attach
 * to, so gameplay state can drive visuals without regenerating static geometry.
 */
import {
  Asset,
  Entity,
  WasmModule,
  basisInitialize,
  meshoptInitialize,
  type Application,
  type AssetRegistry,
} from 'playcanvas';

export interface DecoderConfig {
  draco?: { glueUrl: string; wasmUrl: string; fallbackUrl: string };
  basis?: { glueUrl: string; wasmUrl: string; fallbackUrl: string };
  meshopt?: { url: string };
}

/** One-time decoder setup. Safe to call before any asset is loaded. */
export async function configureDecoders(config: DecoderConfig): Promise<void> {
  if (config.draco) {
    WasmModule.setConfig('DracoDecoderModule', config.draco);
    await new Promise<void>((resolve) => WasmModule.getInstance('DracoDecoderModule', () => resolve()));
  }
  if (config.basis) basisInitialize(config.basis);
  if (config.meshopt) meshoptInitialize(config.meshopt);
}

export interface LoadedContainer {
  assetId: string;
  asset: Asset;
  /** Instantiate a fresh render entity from this container. */
  instantiate(name: string): Entity;
}

/**
 * Owns loaded containers and their lifetimes. The Application owns the asset
 * registry; this class owns load/unload requests and removes only what it added.
 */
export class ContainerRegistry {
  private readonly loaded = new Map<string, LoadedContainer>();

  constructor(private readonly app: Application) {}

  /** Load a GLB container asset. Duplicate loads for the same assetId are coalesced. */
  load(assetId: string, url: string): Promise<LoadedContainer> {
    const existing = this.loaded.get(assetId);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const asset = new Asset(assetId, 'container', { url });
      asset.once('load', () => {
        const resource = asset.resource as { instantiateRenderEntity(options: object): Entity } | undefined;
        if (!resource) { reject(new Error(`asset ${assetId} loaded without a container resource`)); return; }
        const entry: LoadedContainer = {
          assetId,
          asset,
          instantiate: (name: string) => resource.instantiateRenderEntity({ name }),
        };
        this.loaded.set(assetId, entry);
        this.app.assets.add(asset);
        resolve(entry);
      });
      asset.once('error', (err: unknown) => reject(new Error(`asset ${assetId} failed: ${String(err)}`)));
      this.app.assets.load(asset);
    });
  }

  get(assetId: string): LoadedContainer | undefined { return this.loaded.get(assetId); }

  /** Remove an asset and free its GPU resource; callers must release instances first. */
  unload(assetId: string): boolean {
    const entry = this.loaded.get(assetId);
    if (!entry) return false;
    this.app.assets.remove(entry.asset);
    entry.asset.unload();
    this.loaded.delete(assetId);
    return true;
  }

  get registry(): AssetRegistry { return this.app.assets; }

  clear(): void { for (const id of [...this.loaded.keys()]) this.unload(id); }
}

/**
 * Semantic root layout required by the asset contract:
 *   semanticRoot (stable id) ─┬─ visual  (container instance, replaceable)
 *                             ├─ collider (from sidecar, never guessed from mesh)
 *                             └─ effect   (continuous visuals, optional)
 * Only `visual` is rebuilt on LOD change; semanticRoot id never changes.
 */
export function createSemanticRoot(name: string): { root: Entity; visual: Entity; collider: Entity; effect: Entity } {
  const root = new Entity(name);
  const visual = new Entity(`${name}:visual`);
  const collider = new Entity(`${name}:collider`);
  const effect = new Entity(`${name}:effect`);
  root.addChild(visual);
  root.addChild(collider);
  root.addChild(effect);
  return { root, visual, collider, effect };
}
