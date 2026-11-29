import type {Object3D, Scene} from 'three';
import {InstancedMesh, Mesh} from 'three';
import type {MeshKey, RenderPort, Resource} from '../core/contracts';

/**
 * CPU-side payload handed from a `MeshBuilder` to the Three render port.
 *
 * `object` is both the CPU authoring result and the GPU representation: Three
 * keeps the buffers inside its geometries, so there is no separate GPU object
 * to allocate. Ownership is what keeps that safe - see `adoptThreeObject`.
 */
export type ThreePayload = {
  object: Object3D;
  /** Bytes charged against cache/upload budgets. Defaults to the estimate. */
  bytes?: number;
  /**
   * True when this object was freshly built for the engine and may be disposed
   * on eviction. Host scenery that is registered or shared must pass false, so
   * eviction can never destroy objects the host still uses.
   */
  owned?: boolean;
};

export type ThreeHandle = {key: MeshKey; object: Object3D; bytes: number};

export type ThreeRenderPortOptions = {
  scene: Scene;
  /** Renderer hook; only `info.render` is read so tests can pass a stub. */
  renderer?: {info?: {render?: {calls?: number; triangles?: number}}};
  /** Parent for every managed object. Defaults to the scene itself. */
  parent?: Object3D;
  /**
   * Optional make-draw-ready hook. Hosts that own a real warmup routine (for
   * example a frame-loop prewarm) pass it here; the engine keeps the previous
   * tier visible until it resolves. Failures are fail-open.
   */
  makeDrawReady?: (object: Object3D, camera?: unknown) => Promise<void> | void;
  /** Fallback used when `makeDrawReady` is absent: typically
   * `(object, camera) => renderer.compile(object, camera)`. */
  compileObject?: (object: Object3D, camera?: unknown) => void;
};

export type ThreeRenderPortStats = {
  objects: number;
  shown: number;
  uploads: number;
  shows: number;
  hides: number;
  releases: number;
  bytes: number;
  drawCalls: number | null;
  triangles: number | null;
};

const adopted = new WeakSet<Object3D>();
const disposed = new WeakSet<Object3D>();

/**
 * Transfers ownership of a built object from its CPU resource to the render
 * port. Before adoption the payload owns the object (a failed upload may
 * dispose it); after adoption only the GPU handle may dispose it, so a later
 * CPU cache eviction cannot destroy buffers that are still drawn.
 */
export function adoptThreeObject(object: Object3D): void {
  adopted.add(object);
}

export function isThreeObjectAdopted(object: Object3D): boolean {
  return adopted.has(object);
}

/** Disposes a built object exactly once. Without `force`, adopted objects are
 * left alone: their buffers belong to the render port until it releases them. */
export function disposeThreeObject(object: Object3D, force = false): void {
  if (disposed.has(object) || (!force && adopted.has(object))) return;
  disposed.add(object);
  const geometries = new Set<{dispose?: () => void}>();
  const materials = new Set<{dispose?: () => void}>();
  const textures = new Set<{dispose?: () => void}>();
  object.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry as unknown as {dispose?: () => void});
    const material = mesh.material;
    if (!material) return;
    for (const value of Array.isArray(material) ? material : [material]) {
      materials.add(value as unknown as {dispose?: () => void});
      for (const entry of Object.values(value as unknown as Record<string, unknown>)) {
        const texture = entry as {isTexture?: boolean; dispose?: () => void} | undefined;
        if (texture?.isTexture) textures.add(texture as {dispose?: () => void});
      }
    }
  });
  for (const geometry of geometries) geometry.dispose?.();
  for (const material of materials) material.dispose?.();
  for (const texture of textures) texture.dispose?.();
  object.removeFromParent();
}

/**
 * Conservative byte estimate: attribute arrays, index arrays, instancing
 * matrices and unique textures. Overestimates are safe; underestimates let the
 * cache overshoot its budget.
 */
export function estimateThreeBytes(object: Object3D): number {
  let sum = 0;
  const textures = new Set<unknown>();
  object.traverse((node) => {
    const mesh = node as Mesh & {instanceMatrix?: {array?: ArrayLike<unknown>}};
    const geometry = mesh.geometry as unknown as {
      attributes?: Record<string, {array?: ArrayLike<unknown>}>;
      index?: {array?: ArrayLike<unknown>};
    } | undefined;
    if (geometry) {
      for (const attribute of Object.values(geometry.attributes ?? {})) {
        const array = attribute.array;
        if (array && Number.isFinite(array.length)) sum += array.length * 4;
      }
      const index = geometry.index?.array;
      if (index && Number.isFinite(index.length)) sum += index.length * 4;
    }
    const instances = node instanceof InstancedMesh ? (node as unknown as {instanceMatrix?: {array?: ArrayLike<unknown>}}).instanceMatrix?.array : undefined;
    if (instances && Number.isFinite(instances.length)) sum += instances.length * 4;
    const material = mesh.material;
    if (!material) return;
    for (const value of Array.isArray(material) ? material : [material]) {
      for (const entry of Object.values(value as unknown as Record<string, unknown>)) {
        const texture = entry as {isTexture?: boolean; image?: {width?: number; height?: number}} | undefined;
        if (!texture?.isTexture || textures.has(texture)) continue;
        const image = texture.image;
        if (!image?.width || !image.height) continue;
        textures.add(texture);
        sum += image.width * image.height * 4;
      }
    }
  });
  return sum;
}

/**
 * Host-side render port over a Three scene. It never builds geometry, never
 * mutates materials it was given, and keeps its own bookkeeping so a chunk can
 * swap LODs without the host noticing.
 */
export class ThreeRenderPort implements RenderPort<ThreePayload, ThreeHandle> {
  private readonly parent: Object3D;
  private readonly live = new Map<string, ThreeHandle>();
  private readonly counters = {uploads: 0, shows: 0, hides: 0, releases: 0, bytes: 0};

  constructor(private readonly options: ThreeRenderPortOptions) {
    this.parent = options.parent ?? options.scene;
  }

  upload(key: MeshKey, payload: ThreePayload): Resource<ThreeHandle> {
    const object = payload.object;
    adoptThreeObject(object);
    object.visible = true;
    if (!object.name) object.name = `${key.owner}:${key.id}`;
    this.parent.add(object);
    const bytes = payload.bytes ?? estimateThreeBytes(object);
    const owned = payload.owned === true;
    this.counters.uploads += 1;
    this.counters.bytes += bytes;
    const handle: ThreeHandle = {key, object, bytes};
    return {
      value: handle,
      bytes,
      dispose: () => {
        const id = JSON.stringify(key);
        if (this.live.get(id) === handle) this.live.delete(id);
        object.visible = false;
        if (owned) disposeThreeObject(object, true);
        else object.removeFromParent();
        this.counters.releases += 1;
        this.counters.bytes = Math.max(0, this.counters.bytes - bytes);
      },
    };
  }

  show(key: MeshKey, resource: ThreeHandle): void {
    resource.object.visible = true;
    this.parent.add(resource.object);
    this.live.set(JSON.stringify(key), resource);
    this.counters.shows += 1;
  }

  hide(key: MeshKey): void {
    const id = JSON.stringify(key);
    const handle = this.live.get(id);
    if (!handle) return;
    handle.object.visible = false;
    this.live.delete(id);
    this.counters.hides += 1;
  }

  /**
   * Bound for this port: the engine only shows a tier after this settles, so a
   * warming chunk keeps the previous tier on screen. With no hook configured
   * this is a no-op and the tier is shown immediately.
   */
  warm(key: MeshKey, resource: ThreeHandle, camera?: unknown): Promise<void> | void {
    void key;
    const hook = this.options.makeDrawReady;
    if (hook) return hook(resource.object, camera);
    if (this.options.compileObject && camera !== undefined) this.options.compileObject(resource.object, camera);
  }

  stats(): ThreeRenderPortStats {
    const info = this.options.renderer?.info?.render;
    return {
      objects: this.counters.uploads - this.counters.releases,
      shown: this.live.size,
      uploads: this.counters.uploads,
      shows: this.counters.shows,
      hides: this.counters.hides,
      releases: this.counters.releases,
      bytes: this.counters.bytes,
      drawCalls: info?.calls ?? null,
      triangles: info?.triangles ?? null,
    };
  }
}
