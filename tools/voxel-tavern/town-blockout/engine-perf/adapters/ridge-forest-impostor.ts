/**
 * F-F04 thin sidecar: consume the production ridge forest in place and swap
 * its far 3D chunks for atlas billboards. The forest keeps ownership of
 * placements, collision, near chunks and day/night tints; this module only
 * hides `-far` InstancedMesh batches and draws camera-facing cards for the
 * same authored placements (same trees, no extra forest). Any camera that
 * leaves the billboard band (overhead / cable / steep look) restores the 3D
 * far batches. Disabled by default; the caller owns the switch and dispose.
 */
import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Texture,
  Vector3,
} from 'three';

export interface RidgeForestPlacementLike {
  kind: string;
  east: number;
  north: number;
  height: number;
  scale: number;
  radius: number;
  yaw: number;
}

export interface RidgeForestLike {
  group: Object3D;
  placements: readonly RidgeForestPlacementLike[];
  updateView(east: number, north: number): void;
  detailCounts(): { near: number; far: number };
}

export interface RidgeForestImpostorKind {
  /** Baked atlas tile for this kind (one azimuth column is used). */
  texture: Texture;
  /** Tile width / tree height aspect used to keep the silhouette ratio. */
  aspect: number;
  /** Authored tree height in world units at scale 1. */
  height: number;
}

export interface RidgeForestImpostorOptions {
  forest: RidgeForestLike;
  kinds: Readonly<Record<string, RidgeForestImpostorKind>>;
  parent?: Object3D;
  /** Near trees keep the forest 3D chunks; default 95m. */
  nearRadius?: number;
  /** Max camera elevation accepted before falling back to 3D; default 0.45. */
  maxPitchY?: number;
  /** High camera (cable / overhead) falls back to 3D; default 90m. */
  maxCameraHeight?: number;
  tint?: number | Color;
}

export interface RidgeForestImpostorStats {
  mode: 'billboard' | '3d-fallback' | 'disabled';
  placements: number;
  kinds: number;
  billboardTrees: number;
  hiddenFarBatches: number;
  farBatches: number;
  draws: number;
  triangles: number;
  textureMemoryBytes: number;
  updates: number;
  writes: number;
  lastWriteMs: number;
  averageWriteMs: number;
  maxWriteMs: number;
  fallbackReason: string;
  tint: [number, number, number];
}

interface KindBatch {
  kind: string;
  mesh: InstancedMesh;
  geometry: PlaneGeometry;
  material: MeshBasicMaterial;
  placementIndices: number[];
}

const FORWARD = new Vector3();
const TREE_UP = new Vector3(0, 1, 0);
const MATRIX = new Matrix4();
const POSITION = new Vector3();
const ROTATION = new Quaternion();
const SCALE = new Vector3();
const TINT = new Color();

export function createRidgeForestImpostor(options: RidgeForestImpostorOptions): {
  group: Group;
  update(camera: { position: Vector3; getWorldDirection(target: Vector3): Vector3 }): void;
  setEnabled(enabled: boolean): void;
  setNight(night: boolean): void;
  stats(): RidgeForestImpostorStats;
  dispose(): void;
} {
  const forest = options.forest;
  const parent = options.parent ?? forest.group.parent ?? undefined;
  const nearRadius = options.nearRadius ?? 95;
  const maxPitchY = options.maxPitchY ?? 0.45;
  const maxCameraHeight = options.maxCameraHeight ?? 90;
  const group = new Group();
  group.name = 'ridge-forest-impostor';
  parent?.add(group);
  const batches = new Map<string, KindBatch>();
  const farBatches: Object3D[] = [];
  const treeLights: Texture[] = [];
  let enabled = true;
  let mode: RidgeForestImpostorStats['mode'] = 'billboard';
  let updates = 0;
let writes = 0;
let lastWriteMs = 0;
let writeMsTotal = 0;
let maxWriteMs = 0;
// A stopped camera or a turn smaller than the card precision cannot change
// which placements are outside the near radius or what the Y-axis billboard
// normal is. Skipping the rewrite keeps the same pixels without touching 116
// instance matrices every frame.
let lastX = Number.NaN;
let lastZ = Number.NaN;
let lastDirX = 0;
let lastDirY = 1;
let lastDirZ = 0;
  let hiddenFar = 0;
  let fallbackReason = '';
  const tint = new Color(1, 1, 1);
  if (typeof options.tint === 'number') tint.setHex(options.tint);
  else if (options.tint) tint.copy(options.tint);
  TINT.copy(tint);

  for (const child of forest.group.children) {
    const mesh = child as InstancedMesh;
    if (mesh.isInstancedMesh === true && mesh.name.endsWith('-far')) farBatches.push(mesh);
  }

  for (const [kind, info] of Object.entries(options.kinds)) {
    if (!info.texture || info.aspect <= 0 || info.height <= 0) continue;
    const placementIndices = forest.placements
      .map((placement, index) => (placement.kind === kind ? index : -1))
      .filter((index) => index >= 0);
    if (placementIndices.length === 0) continue;
    info.texture.colorSpace = info.texture.colorSpace || 'srgb';
    const material = new MeshBasicMaterial({
      map: info.texture,
      color: tint.clone(),
      alphaTest: 0.45,
      side: DoubleSide,
      fog: true,
      depthWrite: true,
      transparent: false,
    });
    const geometry = new PlaneGeometry(1, 1);
    const capacity = Math.max(1, placementIndices.length);
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.name = `ridge-forest-impostor-${kind}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    treeLights.push(info.texture);
    batches.set(kind, { kind, mesh, geometry, material, placementIndices });
  }

  function setFarVisible(visible: boolean): void {
    hiddenFar = 0;
    for (const batch of farBatches) {
      batch.visible = visible;
      if (!visible) hiddenFar += 1;
    }
  }

  function fallback(reason: string): void {
    mode = enabled ? '3d-fallback' : 'disabled';
    fallbackReason = reason;
    group.visible = false;
    setFarVisible(true);
  }

  function writeInstances(camera: { position: Vector3 }): void {
    for (const batch of batches.values()) {
      const info = options.kinds[batch.kind];
      const width = info.height * info.aspect;
      let count = 0;
      for (const index of batch.placementIndices) {
        const placement = forest.placements[index];
        const dx = placement.east - camera.position.x;
        const dz = placement.north - camera.position.z;
        if (Math.hypot(dx, dz) <= nearRadius) continue;
        const treeHeight = info.height * placement.scale;
        POSITION.set(placement.east, placement.height - 0.14 + treeHeight / 2, -placement.north);
        // Y-axis billboard: the card normal points at the camera, not at the
        // authored yaw, so the baked front column keeps its silhouette.
        ROTATION.setFromAxisAngle(TREE_UP, Math.atan2(dx, dz));
        SCALE.set(width * placement.scale, treeHeight, 1);
        MATRIX.compose(POSITION, ROTATION, SCALE);
        batch.mesh.setMatrixAt(count, MATRIX);
        count += 1;
      }
      batch.mesh.count = count;
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.mesh.visible = count > 0;
    }
  }

  const stats: RidgeForestImpostorStats = {
    mode,
    placements: forest.placements.length,
    kinds: batches.size,
    billboardTrees: 0,
    hiddenFarBatches: 0,
    farBatches: farBatches.length,
    draws: 0,
    triangles: 0,
    textureMemoryBytes: 0,
    updates: 0,
    writes: 0,
    lastWriteMs: 0,
    averageWriteMs: 0,
    maxWriteMs: 0,
    fallbackReason: '',
    tint: [tint.r, tint.g, tint.b],
  };

  function refreshStats(): void {
    let billboardTrees = 0;
    let draws = 0;
    for (const batch of batches.values()) {
      billboardTrees += batch.mesh.count;
      if (batch.mesh.count > 0) draws += 1;
    }
    stats.mode = mode;
    stats.billboardTrees = billboardTrees;
    stats.hiddenFarBatches = hiddenFar;
    stats.draws = draws;
    stats.triangles = billboardTrees * 2;
    stats.updates = updates;
    stats.writes = writes;
    stats.lastWriteMs = lastWriteMs;
    stats.averageWriteMs = writes === 0 ? 0 : writeMsTotal / writes;
    stats.maxWriteMs = maxWriteMs;
    stats.fallbackReason = fallbackReason;
    stats.textureMemoryBytes = treeLights.reduce((sum, texture) => {
      const image = texture.image as { width?: number; height?: number } | undefined;
      return sum + (image?.width ?? 0) * (image?.height ?? 0) * 4;
    }, 0);
  }

  const api = {
    group,
    update(camera: { position: Vector3; getWorldDirection(target: Vector3): Vector3 }): void {
      updates += 1;
      camera.getWorldDirection(FORWARD);
      const overhead = Math.abs(FORWARD.y) > maxPitchY || camera.position.y > maxCameraHeight;
      if (!enabled) return fallback('disabled');
      if (overhead) return fallback(Math.abs(FORWARD.y) > maxPitchY ? 'pitch' : 'height');
      mode = 'billboard';
      fallbackReason = '';
      group.visible = true;
      group.position.set(0, 0, 0);
      setFarVisible(false);
      const moved = Math.abs(camera.position.x - lastX) + Math.abs(camera.position.z - lastZ) > 0.05;
      const turned = 1 - (FORWARD.x * lastDirX + FORWARD.y * lastDirY + FORWARD.z * lastDirZ) > 1e-5;
      if (!moved && !turned) {
        refreshStats();
        return;
      }
      const started = performance.now();
      writeInstances(camera);
      const elapsed = performance.now() - started;
      writes += 1;
      lastWriteMs = elapsed;
      writeMsTotal += elapsed;
      maxWriteMs = Math.max(maxWriteMs, elapsed);
      lastX = camera.position.x;
      lastZ = camera.position.z;
      lastDirX = FORWARD.x;
      lastDirY = FORWARD.y;
      lastDirZ = FORWARD.z;
      refreshStats();
    },
    setEnabled(value: boolean): void {
      enabled = value;
      if (!enabled) fallback('disabled');
    },
    setNight(night: boolean): void {
      for (const batch of batches.values()) {
        batch.material.color.copy(night ? new Color(0x8b98ad).multiply(tint) : tint);
      }
    },
    stats(): RidgeForestImpostorStats {
      refreshStats();
      return { ...stats, tint: [...stats.tint] as [number, number, number] };
    },
    dispose(): void {
      setFarVisible(true);
      parent?.remove(group);
      for (const batch of batches.values()) {
        batch.mesh.dispose();
        batch.geometry.dispose();
        batch.material.dispose();
        for (const texture of treeLights) texture.dispose();
      }
      batches.clear();
      group.clear();
    },
  };
  fallback('startup');
  return api;
}
