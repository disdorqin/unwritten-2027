import {
  BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedMesh, LinearFilter, Matrix4, Mesh, Object3D, PlaneGeometry,
  SRGBColorSpace, ShaderMaterial, Texture, Vector3,
} from 'three';
import type {ImpostorCandidate, ImpostorCamera, ImpostorInstancePlan, ImpostorPlan, ImpostorPrototype, Representation} from '../assets/impostor-manifest';
import {chooseImpostorRepresentation, planImpostorInstances, projectedHeightPx} from '../assets/impostor-manifest';

/**
 * PF02-C: Three adapter that renders the far vegetation band from the offline
 * multi-view atlas produced by `tools/build-impostor-atlas.mjs`.
 *
 * Contract with the host:
 * - the host still owns the real 3D meshes, picking, collision and weather;
 * - `update()` returns the keys the host should hide from the 3D path and the
 *   keys it should show again (hysteresis lives here, not in the host);
 * - nothing here mutates the source meshes. A prototype with no atlas (load
 *   failure, budget refusal) is never planned, which is the failure fallback to
 *   the simplified 3D path.
 *
 * The billboard shader stays upright (rotates around Y only), selects the
 * direction tile from the camera azimuth and the elevation row from the camera
 * pitch, samples the atlas with a padded tile, applies the manifest alpha
 * cutoff and multiplies by the host tint (day/night brightness) so no sun
 * direction is baked into the image.
 */

export interface ImpostorPreviewCamera {
  position: {x: number; y: number; z: number};
  fov: number;
  viewportHeightPx: number;
}

export interface ImpostorFieldOptions {
  prototypes: readonly ImpostorPrototype[];
  /** Loads one atlas texture; reject to fall back to 3D for that prototype. */
  loadTexture: (prototype: ImpostorPrototype) => Promise<Texture>;
  parent?: Object3D;
  /** Instance budget across all prototypes. */
  maxInstances?: number;
  maxAtlasBytes?: number;
  /** Texture size cap of the target device (`renderer.capabilities.maxTextureSize`). */
  maxTextureSize?: number;
  now?: () => number;
}

export interface ImpostorFieldUpdate {
  /** Keys that moved from the 3D path to the image impostor this frame. */
  showImpostor: string[];
  /** Keys that must return to the simplified 3D path. */
  showMesh: string[];
  plan: ImpostorPlan;
  /** Per-key representation after hysteresis. */
  representations: Map<string, Representation>;
}

export interface ImpostorFieldStats {
  prototypes: number;
  loadedPrototypes: number;
  failedPrototypes: string[];
  instances: number;
  draws: number;
  matrixWrites: number;
  tileWrites: number;
  uploads: number;
  builds: number;
  skippedBudget: number;
  skippedTooNear: number;
  memoryBytes: number;
  updates: number;
}

type InstanceState = {x: number; y: number; z: number; scale: number; tile: number};

type FieldEntry = {
  prototype: ImpostorPrototype;
  texture: Texture;
  mesh: InstancedMesh;
  tileAttribute: InstancedBufferAttribute;
  capacity: number;
  matrix: Matrix4;
};

const VERTEX_SHADER = /* glsl */ `
attribute float aTile;
uniform float uColumns;
uniform float uRows;
uniform float uWidth;
uniform float uHeight;
uniform float uCenterY;
uniform vec3 uTint;
varying vec2 vUv;
varying float vTile;
varying vec3 vTint;
void main() {
  vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float instScale = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  vec3 toCam = cameraPosition - instPos;
  toCam.y = 0.0;
  float len = length(toCam);
  toCam = len > 0.0001 ? toCam / len : vec3(0.0, 0.0, 1.0);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 center = instPos + vec3(0.0, uCenterY * instScale, 0.0);
  vec3 world = center + right * (position.x * uWidth * instScale) + vec3(0.0, position.y * uHeight * instScale, 0.0);
  vUv = uv;
  vTile = aTile;
  vTint = uTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uColumns;
uniform float uRows;
uniform float uAlphaCutoff;
varying vec2 vUv;
varying float vTile;
varying vec3 vTint;
void main() {
  float column = mod(vTile, uColumns);
  float row = floor(vTile / uColumns);
  vec2 tileUv = vec2((column + vUv.x) / uColumns, (row + vUv.y) / uRows);
  vec4 texel = texture2D(uAtlas, tileUv);
  if (texel.a < uAlphaCutoff) discard;
  gl_FragColor = vec4(texel.rgb * vTint, 1.0);
}
`;

const INITIAL_CAPACITY = 16;

function prototypeSize(prototype: ImpostorPrototype): {width: number; height: number; centerY: number} {
  const width = Math.max(0.001, prototype.bounds.maxX - prototype.bounds.minX);
  const height = Math.max(0.001, prototype.bounds.maxY - prototype.bounds.minY);
  const centerY = (prototype.bounds.maxY + prototype.bounds.minY) / 2 - prototype.pivot.y;
  return {width, height, centerY};
}

export class ImpostorField {
  readonly group: Group;
  private readonly prototypes: readonly ImpostorPrototype[];
  private readonly loadTexture: (prototype: ImpostorPrototype) => Promise<Texture>;
  private readonly maxInstances: number;
  private readonly maxAtlasBytes: number;
  private readonly maxTextureSize: number;
  private readonly entries = new Map<string, FieldEntry>();
  private readonly failed = new Map<string, unknown>();
  private readonly loading: Promise<void>;
  private readonly tint = new Color(0xffffff);
  private readonly previous = new Map<string, Representation>();
  private readonly lastState = new Map<string, InstanceState>();
  private stats: ImpostorFieldStats = {
    prototypes: 0, loadedPrototypes: 0, failedPrototypes: [], instances: 0, draws: 0,
    matrixWrites: 0, tileWrites: 0, uploads: 0, builds: 0, skippedBudget: 0,
    skippedTooNear: 0, memoryBytes: 0, updates: 0,
  };

  constructor(options: ImpostorFieldOptions) {
    this.prototypes = options.prototypes;
    this.loadTexture = options.loadTexture;
    this.maxInstances = options.maxInstances ?? 4096;
    this.maxAtlasBytes = options.maxAtlasBytes ?? 64 * 1024 * 1024;
    this.maxTextureSize = options.maxTextureSize ?? 4096;
    this.group = new Group();
    this.group.name = 'impostor-field';
    options.parent?.add(this.group);
    this.stats.prototypes = options.prototypes.length;
    this.loading = this.loadAll();
  }

  private async loadAll(): Promise<void> {
    await Promise.all(this.prototypes.map((prototype) => this.loadOne(prototype)));
    this.stats.loadedPrototypes = this.entries.size;
    this.stats.failedPrototypes = [...this.failed.keys()];
    this.stats.memoryBytes = [...this.entries.values()].reduce((sum, entry) => sum + entry.prototype.memoryBytes, 0);
  }

  private async loadOne(prototype: ImpostorPrototype): Promise<void> {
    try {
      if (prototype.atlasWidth > this.maxTextureSize || prototype.atlasHeight > this.maxTextureSize) {
        throw new Error(`atlas ${prototype.atlasWidth}x${prototype.atlasHeight} exceeds maxTextureSize ${this.maxTextureSize}`);
      }
      if (prototype.memoryBytes > this.maxAtlasBytes) throw new Error('atlas memory budget refused');
      const texture = await this.loadTexture(prototype);
      if (!(texture as {isTexture?: boolean}).isTexture) throw new Error('loadTexture did not return a three Texture');
      texture.colorSpace = SRGBColorSpace;
      // The bake dilates the silhouette by 2px. Mipmapped minification still
      // averages a 9px-tall tree below alphaTest at long range (a 32px mip block
      // holds ~30% canopy), so sample the dilated base level instead: the
      // silhouette survives down to a few pixels, at the cost of slight shimmer.
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = 1;
      const {width, height, centerY} = prototypeSize(prototype);
      const material = new ShaderMaterial({
        uniforms: {
          uAtlas: {value: texture},
          uColumns: {value: prototype.columns},
          uRows: {value: Math.max(1, prototype.elevations.length)},
          uWidth: {value: width},
          uHeight: {value: height},
          uCenterY: {value: centerY},
          uTint: {value: this.tint.clone()},
          uAlphaCutoff: {value: prototype.alphaCutoff},
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        side: DoubleSide,
      });
      const geometry = new PlaneGeometry(1, 1);
      const tileAttribute = new InstancedBufferAttribute(new Float32Array(INITIAL_CAPACITY), 1);
      geometry.setAttribute('aTile', tileAttribute);
      const mesh = new InstancedMesh(geometry, material, INITIAL_CAPACITY);
      mesh.name = `impostor:${prototype.key}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.group.add(mesh);
      this.entries.set(prototype.key, {
        prototype,
        texture,
        mesh,
        tileAttribute,
        capacity: INITIAL_CAPACITY,
        matrix: new Matrix4(),
      });
    } catch (error) {
      this.failed.set(prototype.key, error);
    }
  }

  /** Waits for all atlas loads (tests and host warm-up). */
  async ready(): Promise<void> {
    await this.loading;
  }

  /** Host day/night brightness; the atlas itself carries no sun direction. */
  setTint(color: number | Color): void {
    if (typeof color === 'number') this.tint.setHex(color);
    else this.tint.copy(color);
    for (const entry of this.entries.values()) {
      const material = entry.mesh.material as ShaderMaterial;
      (material.uniforms.uTint!.value as Color).copy(this.tint);
    }
  }

  update(camera: ImpostorPreviewCamera, candidates: readonly ImpostorCandidate[]): ImpostorFieldUpdate {
    this.stats.updates++;
    const fovYRadians = camera.fov * (Math.PI / 180);
    const impostorCamera: ImpostorCamera = {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      fovYRadians,
      viewportHeightPx: camera.viewportHeightPx,
    };
    const usable = this.prototypes.filter((prototype) => this.entries.has(prototype.key));
    const plan = planImpostorInstances({
      candidates,
      prototypes: usable,
      camera: impostorCamera,
      previous: this.previous,
      maxInstances: this.maxInstances,
      maxAtlasBytes: this.maxAtlasBytes,
    });
    const representations = new Map<string, Representation>();
    for (const candidate of candidates) {
      if (candidate.exempt) {
        representations.set(candidate.key, 'full');
        continue;
      }
      if (!this.entries.has(candidate.prototypeKey)) {
        representations.set(candidate.key, 'full');
        continue;
      }
      const distance = Math.hypot(
        candidate.x - camera.position.x,
        candidate.y - camera.position.y,
        candidate.z - camera.position.z,
      );
      const projectedPx = projectedHeightPx({
        height: candidate.height * candidate.scale,
        distance,
        fovYRadians,
        viewportHeightPx: camera.viewportHeightPx,
      });
      representations.set(
        candidate.key,
        chooseImpostorRepresentation(this.previous.get(candidate.key) ?? null, projectedPx).representation,
      );
    }
    const showImpostor: string[] = [];
    const showMesh: string[] = [];
    for (const [key, representation] of representations) {
      const was = this.previous.get(key);
      if (representation === 'impostor' && was !== 'impostor') showImpostor.push(key);
      if (representation === 'full' && was === 'impostor') showMesh.push(key);
    }
    this.stats.skippedBudget = plan.skippedBudget;
    this.stats.skippedTooNear = plan.skippedTooNear;
    this.stats.matrixWrites = 0;
    this.stats.tileWrites = 0;
    this.apply(plan, representations);
    this.previous.clear();
    for (const [key, value] of representations) this.previous.set(key, value);
    return {showImpostor, showMesh, plan, representations};
  }

  private apply(plan: ImpostorPlan, representations: Map<string, Representation>): void {
    const byPrototype = new Map<string, ImpostorInstancePlan[]>();
    for (const instance of plan.instances) {
      if (representations.get(instance.key) !== 'impostor') continue;
      const list = byPrototype.get(instance.prototypeKey) ?? [];
      list.push(instance);
      byPrototype.set(instance.prototypeKey, list);
    }
    let instances = 0;
    let draws = 0;
    let uploads = 0;
    const liveKeys = new Set<string>();
    for (const entry of this.entries.values()) {
      const list = byPrototype.get(entry.prototype.key) ?? [];
      instances += list.length;
      if (list.length > 0) draws++;
      this.ensureCapacity(entry, list.length);
      entry.mesh.count = list.length;
      entry.mesh.visible = list.length > 0;
      let dirtyFrom = Number.POSITIVE_INFINITY;
      let dirtyTo = -1;
      let tilesDirty = false;
      let tilesFrom = Number.POSITIVE_INFINITY;
      let tilesTo = -1;
      for (let i = 0; i < list.length; i++) {
        const instance = list[i]!;
        liveKeys.add(`${instance.prototypeKey}|${instance.key}`);
        const state = this.lastState.get(`${instance.prototypeKey}|${instance.key}`);
        const moved = !state || state.x !== instance.x || state.y !== instance.y
          || state.z !== instance.z || state.scale !== instance.scale;
        if (moved) {
          entry.matrix.makeScale(instance.scale, instance.scale, instance.scale);
          entry.matrix.elements[12] = instance.x;
          entry.matrix.elements[13] = instance.y;
          entry.matrix.elements[14] = instance.z;
          entry.mesh.setMatrixAt(i, entry.matrix);
          this.stats.matrixWrites++;
          dirtyFrom = Math.min(dirtyFrom, i);
          dirtyTo = Math.max(dirtyTo, i);
          this.lastState.set(`${instance.prototypeKey}|${instance.key}`, {
            x: instance.x, y: instance.y, z: instance.z, scale: instance.scale,
            tile: state?.tile ?? -1,
          });
        }
        if (!state || state.tile !== instance.tile) {
          entry.tileAttribute.array[i] = instance.tile;
          this.stats.tileWrites++;
          tilesDirty = true;
          tilesFrom = Math.min(tilesFrom, i);
          tilesTo = Math.max(tilesTo, i);
          const current = this.lastState.get(`${instance.prototypeKey}|${instance.key}`)!;
          current.tile = instance.tile;
        }
      }
      if (dirtyTo >= 0) {
        entry.mesh.instanceMatrix.clearUpdateRanges();
        entry.mesh.instanceMatrix.addUpdateRange(dirtyFrom * 16, (dirtyTo - dirtyFrom + 1) * 16);
        entry.mesh.instanceMatrix.needsUpdate = true;
        uploads++;
      }
      if (tilesDirty) {
        entry.tileAttribute.clearUpdateRanges();
        entry.tileAttribute.addUpdateRange(tilesFrom, tilesTo - tilesFrom + 1);
        entry.tileAttribute.needsUpdate = true;
        uploads++;
      }
    }
    for (const key of [...this.lastState.keys()]) {
      if (!liveKeys.has(key)) this.lastState.delete(key);
    }
    this.stats.instances = instances;
    this.stats.draws = draws;
    this.stats.uploads += uploads;
  }

  private ensureCapacity(entry: FieldEntry, needed: number): void {
    if (needed <= entry.capacity) return;
    let capacity = entry.capacity;
    while (capacity < needed) capacity *= 2;
    this.stats.builds++;
    const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    matrices.setUsage(DynamicDrawUsage);
    entry.mesh.instanceMatrix = matrices;
    const tiles = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    entry.mesh.geometry.setAttribute('aTile', tiles);
    entry.tileAttribute = tiles;
    entry.capacity = capacity;
  }

  getStats(): ImpostorFieldStats {
    return {...this.stats, failedPrototypes: [...this.stats.failedPrototypes]};
  }

  dispose(): void {
    for (const entry of this.entries.values()) {
      entry.mesh.geometry.dispose();
      (entry.mesh.material as ShaderMaterial).dispose();
      entry.texture.dispose();
      entry.mesh.removeFromParent();
    }
    this.entries.clear();
    this.failed.clear();
    this.previous.clear();
    this.lastState.clear();
    this.group.removeFromParent();
    this.group.clear();
  }
}

/** True when an object is a candidate for the impostor path (visual-only vegetation/props). */
export function supportsImpostor(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true && (object as InstancedMesh).isInstancedMesh !== true && !object.userData.perfInteractive;
}

export type {ImpostorCandidate, ImpostorInstancePlan, ImpostorPlan, ImpostorPrototype};
