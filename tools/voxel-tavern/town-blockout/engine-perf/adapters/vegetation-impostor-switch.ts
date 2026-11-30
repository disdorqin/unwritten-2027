import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  Sphere,
  Texture,
  Vector3,
} from 'three';
import type {Fog, FogExp2, Object3D, Scene} from 'three';
import type {ImpostorPrototype} from '../assets/impostor-manifest';
import {
  planVegetationImpostorFrame,
  prototypeInstanceHeight,
  vegetationImpostorRepresentations,
} from '../rendering/vegetation-impostor-lod';
import type {
  VegetationImpostorPlan,
  VegetationImpostorTree,
} from '../rendering/vegetation-impostor-lod';

/**
 * F-F04: adapter that turns one authored vegetation kind (a real 3D
 * `InstancedMesh`) into a near/mid/far representation pair:
 *
 * - **near**: the source mesh keeps drawing the authored prototype untouched;
 * - **far**: the source instance is dropped from the 3D draw range and one
 *   camera-facing atlas billboard is drawn instead, from the baked
 *   front-ridge manifest (`assets-source/impostor/front-ridge/`).
 *
 * Contract with the host:
 * - the host owns the source meshes, their authoring and day/night materials;
 * - this adapter snapshots `instanceMatrix` once and only ever rewrites the
 *   prefix of that buffer, then restores the whole buffer on `dispose()`. It
 *   never deletes instances and never touches geometry/material, so a second
 *   camera rendering the same scene (the plaza group photo in `viewer.ts`) keeps
 *   seeing the real prototypes;
 * - only manifest prototypes whose atlas finished loading are eligible. A failed
 *   load leaves that kind on the 3D path (fallback), and nothing here throws on
 *   a missing atlas;
 * - default off: `enabled: false` restores every source and draws nothing, so
 *   the A/B 3D baseline is the same code path without a rebuild.
 *
 * Billboard look: Y-axis billboard, 8-azimuth column from the object->camera
 * azimuth, elevation row from the camera elevation, manifest alpha cutoff with
 * depth writes (no blending), then tone mapping, sRGB output and the scene fog
 * chunks in the same order as the built-in materials so distant billboards fade
 * into `scene.fog` exactly like the 3D trees. The tint is derived from the live
 * ambient/sun lamps against the bake lighting (0.9 white ambient + 1.35 white
 * camera-aligned sun) and multiplied by the same night factor the 3D materials
 * use (`0x8b98ad`), so day/night reads consistently.
 */

/** One authored kind to switch (a real 3D InstancedMesh + its baked prototype). */
export interface VegetationImpostorSource {
  /** Kind key; also the key used for `near` slots and stats. */
  kind: string;
  /** Source `InstancedMesh` the host keeps drawing near the camera. */
  mesh: InstancedMesh;
  /** Manifest prototype key baked from this mesh's geometry. */
  prototypeKey: string;
  /** Authored instance count; defaults to `mesh.count`. */
  count?: number;
}

export interface VegetationImpostorSwitchOptions {
  sources: readonly VegetationImpostorSource[];
  prototypes: readonly ImpostorPrototype[];
  /** Loads one atlas texture; reject to leave that prototype on the 3D path. */
  loadTexture: (prototype: ImpostorPrototype) => Promise<Texture>;
  /** Scene root (needed for `scene.fog` and to mount the billboard group). */
  parent?: Object3D;
  /** Master switch; false keeps every source fully 3D. Default true. */
  enabled?: boolean;
  /** Instance budget across all prototypes. Default 2048. */
  maxInstances?: number;
  /** Atlas memory budget. Default 64 MiB. */
  maxAtlasBytes?: number;
  /** Device texture size cap (`renderer.capabilities.maxTextureSize`). */
  maxTextureSize?: number;
  /** Extra degrees around the baked elevation row. Default 20. */
  elevationMarginDegrees?: number;
  /** Hard camera-elevation cap. Default 55. */
  maxElevationDegrees?: number;
  /** Representative N.L of the production sun on a camera-facing billboard. Default 0.35. */
  sunFacingDot?: number;
  /** Static linear tint used until `setLights` is called (see module doc). */
  tint?: Color | number;
  /** Apply `scene.fog` to the billboards. Default true. */
  fog?: boolean;
}

export interface VegetationImpostorSwitchStats {
  mode: '3d' | 'impostor';
  prototypes: number;
  loadedPrototypes: number;
  failedPrototypes: string[];
  sources: number;
  skippedSources: string[];
  trees: number;
  near: number;
  impostor: number;
  byKind: Record<string, {near: number; impostor: number}>;
  elevationGated: number;
  behindCamera: number;
  budgetSkipped: number;
  heldByHysteresis: number;
  sourceDraws: number;
  impostorDraws: number;
  /** Triangles the 3D path would draw for every mapped instance. */
  baselineTriangles: number;
  /** Triangles the 3D path draws now (near instances only). */
  sourceTriangles: number;
  /** Triangles the atlas path draws now (2 per billboard). */
  impostorTriangles: number;
  /** Total 3D + atlas triangles this frame. */
  triangles: number;
  sourceUploads: number;
  impostorMatrixWrites: number;
  impostorTileWrites: number;
  impostorUploads: number;
  opacity: 'alphaTest' | 'blend';
  textureMemoryBytes: number;
  tint: [number, number, number];
  updates: number;
}

type SourceRecord = {
  kind: string;
  mesh: InstancedMesh;
  prototypeKey: string;
  count: number;
  capacity: number;
  snapshot: Float32Array;
  trianglesPerInstance: number;
  /** Last compacted near slots; null when the mesh is untouched (all 3D). */
  lastNear: readonly number[] | null;
};

type BillboardEntry = {
  prototype: ImpostorPrototype;
  texture: Texture;
  mesh: InstancedMesh;
  material: ShaderMaterial;
  tileAttribute: InstancedBufferAttribute;
  capacity: number;
  matrix: Matrix4;
  lastIds: string[];
  lastTiles: number[];
};

const VERTEX_SHADER = /* glsl */ `
attribute float aTile;
uniform float uColumns;
uniform float uRows;
uniform float uWidth;
uniform float uHeight;
uniform float uCenterY;
varying vec2 vUv;
varying float vTile;
#include <fog_pars_vertex>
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
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uColumns;
uniform float uRows;
uniform float uAlphaCutoff;
uniform vec3 uTint;
varying vec2 vUv;
varying float vTile;
#include <fog_pars_fragment>
void main() {
  float column = mod(vTile, uColumns);
  float row = floor(vTile / uColumns);
  vec2 tileUv = vec2((column + vUv.x) / uColumns, (row + vUv.y) / uRows);
  vec4 texel = texture2D(uAtlas, tileUv);
  if (texel.a < uAlphaCutoff) discard;
  gl_FragColor = vec4(texel.rgb * uTint, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Bake page lighting: white ambient 0.9 + white sun 1.35 aligned with the camera. */
const BAKE_AMBIENT = 0.9;
const BAKE_SUN = 1.35;
/** Night factor the 3D materials use (`front-ridge-vegetation.ts` setNight). */
const NIGHT_FACTOR = 0x8b98ad;
const INITIAL_CAPACITY = 16;
const DEG2RAD = Math.PI / 180;

function findScene(node: Object3D | undefined): Scene | null {
  let current: Object3D | null = node ?? null;
  while (current) {
    if ((current as Scene).isScene === true) return current as Scene;
    current = current.parent;
  }
  return null;
}

function trianglesPerInstance(mesh: InstancedMesh): number {
  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  const vertices = index ? index.count : position ? position.count : 0;
  return Math.max(0, Math.floor(vertices / 3));
}

function sameSlots(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function prototypeSize(prototype: ImpostorPrototype): {width: number; height: number; centerY: number} {
  const width = Math.max(0.001, prototype.bounds.maxX - prototype.bounds.minX);
  const height = Math.max(0.001, prototype.bounds.maxY - prototype.bounds.minY);
  const centerY = (prototype.bounds.maxY + prototype.bounds.minY) / 2 - prototype.pivot.y;
  return {width, height, centerY};
}

export class VegetationImpostorSwitch {
  readonly group: Group;
  private readonly prototypes: readonly ImpostorPrototype[];
  private readonly prototypeByKey = new Map<string, ImpostorPrototype>();
  private readonly loadTexture: (prototype: ImpostorPrototype) => Promise<Texture>;
  private readonly maxInstances: number;
  private readonly maxAtlasBytes: number;
  private readonly maxTextureSize: number;
  private readonly elevationMarginDegrees: number;
  private readonly maxElevationDegrees: number;
  private readonly sunFacingDot: number;
  private readonly fogEnabled: boolean;
  private readonly scene: Scene | null;
  private readonly sources: SourceRecord[] = [];
  private readonly skippedSources: string[] = [];
  private readonly trees: VegetationImpostorTree[] = [];
  private readonly entries = new Map<string, BillboardEntry>();
  private readonly failed = new Map<string, unknown>();
  private readonly loading: Promise<void>;
  private readonly manualColor = new Color();
  private readonly autoColor = new Color(1, 1, 1);
  private readonly nightColor = new Color(1, 1, 1);
  private readonly nightFactor = new Color(1, 1, 1);
  private readonly tint = new Color(1, 1, 1);
  private readonly position = new Vector3();
  private readonly forward = new Vector3();
  private readonly dayFactor = new Color(1, 1, 1);
  private previous = new Map<string, 'full' | 'impostor'>();
  private autoTint = false;
  private disposed = false;
  private enabled: boolean;
  private lastPlan: VegetationImpostorPlan | null = null;
  private stats: VegetationImpostorSwitchStats;

  constructor(options: VegetationImpostorSwitchOptions) {
    this.prototypes = options.prototypes;
    for (const prototype of options.prototypes) this.prototypeByKey.set(prototype.key, prototype);
    this.loadTexture = options.loadTexture;
    this.maxInstances = Math.max(0, Math.floor(options.maxInstances ?? 2048));
    this.maxAtlasBytes = options.maxAtlasBytes ?? 64 * 1024 * 1024;
    this.maxTextureSize = options.maxTextureSize ?? 4096;
    this.elevationMarginDegrees = options.elevationMarginDegrees ?? 20;
    this.maxElevationDegrees = options.maxElevationDegrees ?? 55;
    this.sunFacingDot = options.sunFacingDot ?? 0.35;
    this.fogEnabled = options.fog ?? true;
    this.enabled = options.enabled ?? true;
    this.scene = findScene(options.parent);
    if (typeof options.tint === 'number') this.manualColor.setHex(options.tint);
    else if (options.tint) this.manualColor.copy(options.tint);
    else this.manualColor.setRGB(0.205, 0.307, 0.539);
    this.nightColor.setHex(NIGHT_FACTOR);
    this.group = new Group();
    this.group.name = 'vegetation-impostor';
    options.parent?.add(this.group);
    this.snapshotSources(options.sources);
    this.enabled = this.enabled && this.sources.length > 0;
    this.applyTint();
    this.stats = this.emptyStats();
    this.loading = this.loadAll();
  }

  private emptyStats(): VegetationImpostorSwitchStats {
    return {
      mode: '3d',
      prototypes: this.prototypes.length,
      loadedPrototypes: 0,
      failedPrototypes: [],
      sources: this.sources.length,
      skippedSources: [...this.skippedSources],
      trees: this.trees.length,
      near: this.trees.length,
      impostor: 0,
      byKind: {},
      elevationGated: 0,
      behindCamera: 0,
      budgetSkipped: 0,
      heldByHysteresis: 0,
      sourceDraws: this.sources.filter((source) => source.count > 0).length,
      impostorDraws: 0,
      baselineTriangles: this.sources.reduce((sum, source) => sum + source.trianglesPerInstance * source.count, 0),
      sourceTriangles: this.sources.reduce((sum, source) => sum + source.trianglesPerInstance * source.count, 0),
      impostorTriangles: 0,
      triangles: this.sources.reduce((sum, source) => sum + source.trianglesPerInstance * source.count, 0),
      sourceUploads: 0,
      impostorMatrixWrites: 0,
      impostorTileWrites: 0,
      impostorUploads: 0,
      opacity: 'alphaTest',
      textureMemoryBytes: 0,
      tint: [this.tint.r, this.tint.g, this.tint.b],
      updates: 0,
    };
  }

  private snapshotSources(sources: readonly VegetationImpostorSource[]): void {
    for (const source of sources) {
      const mesh = source.mesh as InstancedMesh | undefined;
      if (!mesh || mesh.isInstancedMesh !== true) {
        this.skippedSources.push(`${source.kind}:not-instanced`);
        continue;
      }
      const prototype = this.prototypeByKey.get(source.prototypeKey);
      if (!prototype) {
        this.skippedSources.push(`${source.kind}:no-prototype`);
        continue;
      }
      const attribute = mesh.instanceMatrix;
      if (!attribute || !attribute.array) {
        this.skippedSources.push(`${source.kind}:no-instance-buffer`);
        continue;
      }
      const snapshot = Float32Array.from(attribute.array as ArrayLike<number>);
      const capacity = Math.floor(snapshot.length / 16);
      const count = Math.max(0, Math.min(Math.floor(source.count ?? mesh.count), capacity));
      if (capacity === 0) {
        this.skippedSources.push(`${source.kind}:empty`);
        continue;
      }
      // Assign a conservative bounding sphere over every authored instance
      // before the buffer is ever compacted: three computes the sphere lazily
      // from count, so a sphere baked while the mesh is compacted would cull
      // the trees that grow back into the 3D path.
      const sphere = this.authoredBoundingSphere(snapshot, capacity, prototype);
      if ('boundingSphere' in mesh) mesh.boundingSphere = sphere;
      const record: SourceRecord = {
        kind: source.kind,
        mesh,
        prototypeKey: source.prototypeKey,
        count,
        capacity,
        snapshot,
        trianglesPerInstance: trianglesPerInstance(mesh),
        lastNear: null,
      };
      this.sources.push(record);
      for (let slot = 0; slot < count; slot++) {
        const base = slot * 16;
        const scale = Math.hypot(snapshot[base], snapshot[base + 1], snapshot[base + 2]) || 1;
        this.trees.push({
          id: `${source.kind}#${slot}`,
          kind: source.kind,
          slot,
          prototypeId: source.prototypeKey,
          x: snapshot[base + 12],
          y: snapshot[base + 13],
          z: snapshot[base + 14],
          height: prototypeInstanceHeight(prototype, scale),
          scale,
        });
      }
    }
  }

  private authoredBoundingSphere(array: Float32Array, capacity: number, prototype: ImpostorPrototype): Sphere {
    const center = new Vector3();
    const points: Vector3[] = [];
    for (let slot = 0; slot < capacity; slot++) {
      const base = slot * 16;
      const scale = Math.hypot(array[base], array[base + 1], array[base + 2]) || 1;
      const point = new Vector3(
        array[base + 12],
        array[base + 13] + ((prototype.bounds.minY + prototype.bounds.maxY) / 2) * scale,
        array[base + 14],
      );
      points.push(point);
      center.add(point);
    }
    if (points.length === 0) return new Sphere(new Vector3(), 1);
    center.multiplyScalar(1 / points.length);
    let radius = 0;
    for (const point of points) radius = Math.max(radius, center.distanceTo(point));
    return new Sphere(center, radius + 16);
  }

  private async loadAll(): Promise<void> {
    await Promise.all(this.prototypes.map((prototype) => this.loadOne(prototype)));
    this.stats = {...this.stats, loadedPrototypes: this.entries.size, failedPrototypes: [...this.failed.keys()]};
    this.stats.textureMemoryBytes = [...this.entries.values()]
      .reduce((sum, entry) => sum + entry.prototype.memoryBytes, 0);
  }

  private async loadOne(prototype: ImpostorPrototype): Promise<void> {
    try {
      if (prototype.atlasWidth > this.maxTextureSize || prototype.atlasHeight > this.maxTextureSize) {
        throw new Error(`atlas ${prototype.atlasWidth}x${prototype.atlasHeight} exceeds maxTextureSize ${this.maxTextureSize}`);
      }
      if (prototype.memoryBytes > this.maxAtlasBytes) throw new Error('atlas memory budget refused');
      const texture = await this.loadTexture(prototype);
      if (this.disposed) { texture.dispose?.(); return; }
      if (!(texture as {isTexture?: boolean}).isTexture) throw new Error('loadTexture did not return a three Texture');
      texture.colorSpace = SRGBColorSpace;
      // The bake dilates the silhouette, so the base level survives the alpha
      // test down to a handful of pixels. Mipmaps would average a 9px-tall tree
      // below the cutoff and erase the far coat; keep base-level sampling.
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
          fogColor: {value: new Color(0xffffff)},
          fogNear: {value: 1},
          fogFar: {value: 1000},
          fogDensity: {value: 0.00025},
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        side: DoubleSide,
        fog: this.fogEnabled,
      });
      const geometry = new PlaneGeometry(1, 1);
      const tileAttribute = new InstancedBufferAttribute(new Float32Array(INITIAL_CAPACITY), 1);
      geometry.setAttribute('aTile', tileAttribute);
      const mesh = new InstancedMesh(geometry, material, INITIAL_CAPACITY);
      mesh.name = `vegetation-impostor:${prototype.key}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.group.add(mesh);
      this.entries.set(prototype.key, {
        prototype,
        texture,
        mesh,
        material,
        tileAttribute,
        capacity: INITIAL_CAPACITY,
        matrix: new Matrix4(),
        lastIds: [],
        lastTiles: [],
      });
    } catch (error) {
      this.failed.set(prototype.key, error);
    }
  }

  /** Waits for the atlas loads (host warm-up / tests). */
  async ready(): Promise<void> {
    await this.loading;
  }

  /** Master switch; disabling restores the 3D path on the next update. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled && this.sources.length > 0;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Derives the billboard tint from the live scene lamps so the atlas tracks the
   * continuous day cycle. Compares against the bake lighting (0.9 ambient +
   * 1.35 camera-aligned sun) and keeps the night factor separate.
   */
  setLights(ambient: {color: Color; intensity: number}, sun: {color: Color; intensity: number}): void {
    this.autoTint = true;
    const dot = Math.max(0, Math.min(1, this.sunFacingDot));
    const bake = BAKE_AMBIENT + BAKE_SUN;
    this.autoColor.setRGB(
      (ambient.color.r * ambient.intensity + sun.color.r * sun.intensity * dot) / bake,
      (ambient.color.g * ambient.intensity + sun.color.g * sun.intensity * dot) / bake,
      (ambient.color.b * ambient.intensity + sun.color.b * sun.intensity * dot) / bake,
    );
    this.applyTint();
  }

  /** Explicit linear tint; disables the light-derived tint until `setLights`. */
  setTint(color: Color | number): void {
    this.autoTint = false;
    if (typeof color === 'number') this.manualColor.setHex(color);
    else this.manualColor.copy(color);
    this.applyTint();
  }

  /** Same day/night multiplier the 3D vegetation materials apply. */
  setNight(night: boolean): void {
    this.nightFactor.copy(night ? this.nightColor : this.dayFactor);
    this.applyTint();
  }

  private applyTint(): void {
    this.tint.copy(this.autoTint ? this.autoColor : this.manualColor).multiply(this.nightFactor);
    for (const entry of this.entries.values()) {
      (entry.material.uniforms.uTint!.value as Color).copy(this.tint);
    }
    if (this.stats) this.stats.tint = [this.tint.r, this.tint.g, this.tint.b];
  }

  private loadedPrototypes(): ImpostorPrototype[] {
    return this.prototypes.filter((prototype) => this.entries.has(prototype.key));
  }

  private kinds(): string[] {
    return this.sources.map((source) => source.kind);
  }

  /**
   * Plans one frame and applies it: compact source buffers down to the near
   * slots and write the billboard instances. Returns the plan for evidence.
   */
  update(camera: PerspectiveCamera, viewportHeightPx: number): VegetationImpostorPlan {
    this.stats.updates++;
    camera.updateMatrixWorld();
    const position = camera.getWorldPosition(this.position);
    const forward = camera.getWorldDirection(this.forward);
    const fov = camera.isPerspectiveCamera ? camera.fov : 58;
    const plan = planVegetationImpostorFrame({
      trees: this.trees,
      prototypes: this.loadedPrototypes(),
      camera: {
        x: position.x,
        y: position.y,
        z: position.z,
        forwardX: forward.x,
        forwardY: forward.y,
        forwardZ: forward.z,
        fovYRadians: fov * DEG2RAD,
        viewportHeightPx: Math.max(1, viewportHeightPx),
      },
      previous: this.previous,
      options: {
        kinds: this.enabled ? this.kinds() : [],
        maxImpostorInstances: this.maxInstances,
        elevationMarginDegrees: this.elevationMarginDegrees,
        maxElevationDegrees: this.maxElevationDegrees,
      },
    });
    if (this.enabled) {
      for (const record of this.sources) {
        if (record.kind in plan.stats.byKind) {
          this.applyNear(record, plan.near.get(record.kind) ?? []);
        }
      }
      this.applyInstances(plan);
    } else {
      for (const record of this.sources) this.restore(record);
      this.applyInstances({decisions: [], instances: [], near: new Map(), stats: plan.stats});
    }
    this.previous = vegetationImpostorRepresentations(plan);
    this.refreshFog();
    this.updateStats(plan);
    this.lastPlan = plan;
    return plan;
  }

  private applyNear(record: SourceRecord, slots: readonly number[]): void {
    if (record.lastNear && sameSlots(record.lastNear, slots)) return;
    const attribute = record.mesh.instanceMatrix;
    const array = attribute.array as Float32Array;
    for (let target = 0; target < slots.length; target++) {
      const from = slots[target] * 16;
      const to = target * 16;
      for (let i = 0; i < 16; i++) array[to + i] = record.snapshot[from + i];
    }
    record.mesh.count = slots.length;
    record.mesh.visible = slots.length > 0;
    attribute.clearUpdateRanges();
    if (slots.length > 0) attribute.addUpdateRange(0, slots.length * 16);
    attribute.needsUpdate = true;
    record.lastNear = slots.slice();
    this.stats.sourceUploads++;
  }

  private restore(record: SourceRecord): void {
    if (record.lastNear === null) return;
    const attribute = record.mesh.instanceMatrix;
    (attribute.array as Float32Array).set(record.snapshot);
    record.mesh.count = record.count;
    record.mesh.visible = true;
    attribute.clearUpdateRanges();
    attribute.needsUpdate = true;
    record.lastNear = null;
    this.stats.sourceUploads++;
  }

  private applyInstances(plan: VegetationImpostorPlan): void {
    let impostorDraws = 0;
    let matrixWrites = 0;
    let tileWrites = 0;
    let uploads = 0;
    for (const entry of this.entries.values()) {
      const list = plan.instances.filter((instance) => instance.prototypeKey === entry.prototype.key);
      this.ensureCapacity(entry, list.length);
      let dirtyFrom = Number.POSITIVE_INFINITY;
      let dirtyTo = -1;
      let tilesDirty = false;
      for (let i = 0; i < list.length; i++) {
        const instance = list[i];
        const sameId = entry.lastIds[i] === instance.id;
        const sameTile = entry.lastTiles[i] === instance.tile;
        if (!sameId) {
          entry.matrix.makeScale(instance.scale, instance.scale, instance.scale);
          entry.matrix.elements[12] = instance.x;
          entry.matrix.elements[13] = instance.y;
          entry.matrix.elements[14] = instance.z;
          entry.mesh.setMatrixAt(i, entry.matrix);
          matrixWrites++;
          dirtyFrom = Math.min(dirtyFrom, i);
          dirtyTo = Math.max(dirtyTo, i);
          entry.lastIds[i] = instance.id;
        }
        if (!sameId || !sameTile) {
          entry.tileAttribute.array[i] = instance.tile;
          tileWrites++;
          tilesDirty = true;
          entry.lastTiles[i] = instance.tile;
        }
      }
      entry.lastIds.length = list.length;
      entry.lastTiles.length = list.length;
      entry.mesh.count = list.length;
      entry.mesh.visible = list.length > 0;
      if (list.length > 0) impostorDraws++;
      if (dirtyTo >= 0) {
        entry.mesh.instanceMatrix.clearUpdateRanges();
        entry.mesh.instanceMatrix.addUpdateRange(dirtyFrom * 16, (dirtyTo - dirtyFrom + 1) * 16);
        entry.mesh.instanceMatrix.needsUpdate = true;
        uploads++;
      }
      if (tilesDirty) {
        entry.tileAttribute.clearUpdateRanges();
        entry.tileAttribute.addUpdateRange(0, list.length);
        entry.tileAttribute.needsUpdate = true;
        uploads++;
      }
    }
    this.stats.impostorDraws = impostorDraws;
    this.stats.impostorMatrixWrites += matrixWrites;
    this.stats.impostorTileWrites += tileWrites;
    this.stats.impostorUploads += uploads;
  }

  private ensureCapacity(entry: BillboardEntry, needed: number): void {
    if (needed <= entry.capacity) return;
    let capacity = entry.capacity;
    while (capacity < needed) capacity *= 2;
    const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    matrices.setUsage(DynamicDrawUsage);
    entry.mesh.instanceMatrix = matrices;
    const tiles = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    entry.mesh.geometry.setAttribute('aTile', tiles);
    entry.tileAttribute = tiles;
    entry.capacity = capacity;
    entry.lastIds = [];
    entry.lastTiles = [];
  }

  /**
   * Writes `scene.fog` into the billboard uniforms. three itself only refreshes
   * fog uniforms when the program/material binding changes, so a fog value that
   * moves every frame needs this explicit path to stay in step with the Lambert
   * trees.
   */
  private refreshFog(): void {
    const fog = this.scene?.fog as Fog | FogExp2 | null | undefined;
    if (!fog || !this.fogEnabled) return;
    for (const entry of this.entries.values()) {
      const uniforms = entry.material.uniforms;
      fog.color.getRGB(uniforms.fogColor.value as Color, SRGBColorSpace);
      if ((fog as FogExp2).isFogExp2 === true) {
        uniforms.fogDensity.value = (fog as FogExp2).density;
      } else {
        uniforms.fogNear.value = (fog as Fog).near;
        uniforms.fogFar.value = (fog as Fog).far;
      }
    }
  }

  private updateStats(plan: VegetationImpostorPlan): void {
    let sourceTriangles = 0;
    let drawnSources = 0;
    for (const record of this.sources) {
      const near = record.lastNear ? record.lastNear.length : record.count;
      sourceTriangles += record.trianglesPerInstance * near;
      if (near > 0) drawnSources++;
    }
    const impostorTriangles = plan.instances.length * 2;
    this.stats = {
      ...this.stats,
      mode: this.enabled ? 'impostor' : '3d',
      loadedPrototypes: this.entries.size,
      failedPrototypes: [...this.failed.keys()],
      near: plan.stats.near,
      impostor: plan.stats.impostor,
      byKind: plan.stats.byKind,
      elevationGated: plan.stats.elevationGated,
      behindCamera: plan.stats.behindCamera,
      budgetSkipped: plan.stats.budgetSkipped,
      heldByHysteresis: plan.stats.heldByHysteresis,
      sourceDraws: drawnSources,
      sourceTriangles,
      impostorTriangles,
      triangles: sourceTriangles + impostorTriangles,
      opacity: 'alphaTest',
      textureMemoryBytes: [...this.entries.values()].reduce((sum, entry) => sum + entry.prototype.memoryBytes, 0),
      tint: [this.tint.r, this.tint.g, this.tint.b],
    };
  }

  getStats(): VegetationImpostorSwitchStats {
    return {
      ...this.stats,
      failedPrototypes: [...this.stats.failedPrototypes],
      skippedSources: [...this.stats.skippedSources],
      byKind: JSON.parse(JSON.stringify(this.stats.byKind)) as Record<string, {near: number; impostor: number}>,
    };
  }

  getPlan(): VegetationImpostorPlan | null {
    return this.lastPlan;
  }

  dispose(): void {
    this.disposed = true;
    for (const record of this.sources) this.restore(record);
    for (const entry of this.entries.values()) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      entry.texture.dispose();
      entry.mesh.removeFromParent();
    }
    this.entries.clear();
    this.failed.clear();
    this.group.removeFromParent();
    this.group.clear();
  }

}
