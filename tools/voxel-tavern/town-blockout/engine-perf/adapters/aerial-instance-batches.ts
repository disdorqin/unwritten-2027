import {
  Box3, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, FrontSide, Frustum,
  Group, InstancedBufferAttribute, InstancedMesh, Material, Matrix4, PlaneGeometry, StaticDrawUsage,
  Vector3, type Camera, type Object3D,
} from 'three';

/**
 * Persistent replacement for the host's per-view aerial instance batcher.
 *
 * The host module (`town-view-batches.ts`) rebuilds the whole instance matrix
 * buffer on every camera change, and replaces the whole `InstancedMesh`
 * whenever the visible instance count outgrows the buffer. Turning the camera
 * therefore reallocates GPU buffers and uploads every slot even when only a
 * handful of instances entered or left the frustum.
 *
 * This module keeps the same public shape (`group`, `update`, `warm`) and the
 * same conservative eligibility rules, but:
 *
 *  - capacity is grown monotonically and never shrinks, so turning back and
 *    forth between two directions cannot reallocate;
 *  - only slots whose instance (or face) actually changed are rewritten, and
 *    only the changed byte span is uploaded;
 *  - a frame whose view and source versions are unchanged does no work;
 *  - instance identity survives `instanceMatrix.version` bumps when the matrix
 *    itself is unchanged, so moving one instance does not mark the other slots
 *    dirty.
 *
 * It still owns no world truth: collision, picking and authority stay with the
 * host objects. Sources are suppressed only for the duration of a frame and
 * restored by `restore()` / `dispose()`.
 */

type Instance = {matrix: Matrix4; inverse?: Matrix4; tint?: Color; bounds: Box3};
type Source = {
  instances: Instance[];
  bounds: Box3;
  quads?: Matrix4[];
  caps?: BufferGeometry[];
  world: Matrix4;
  version: number;
  colorVersion: number;
};
type InstanceFace = {instance: Instance; face?: Matrix4};
type Submission = {
  geometry: BufferGeometry;
  material: Material;
  order: number;
  frames: InstanceFace[];
  count: number;
  capacity: number;
  mesh?: InstancedMesh;
  hasColor: boolean;
  previous: InstanceFace[];
  previousCount: number;
  writes: number;
  colorWrites: number;
  uploads: number;
  uploadedInstances: number;
  builds: number;
  reallocations: number;
};

export type AerialBatchStats = Readonly<{
  frames: number;
  updates: number;
  skipped: number;
  builds: number;
  reallocations: number;
  writes: number;
  colorWrites: number;
  uploads: number;
  uploadedInstances: number;
  streams: number;
  instances: number;
  visibleMeshes: number;
  capacity: number;
  peakInstances: number;
}>;

const MIN_CAPACITY = 64;
const WHITE = new Color(1, 1, 1);

function nextCapacity(count: number): number {
  let capacity = MIN_CAPACITY;
  while (capacity < count) capacity *= 2;
  return capacity;
}

export function createAerialInstanceBatches() {
  const group = new Group();
  group.name = 'Visible aerial instances';
  const sources = new WeakMap<InstancedMesh, Source | null>();
  const previousProjection = new Matrix4();
  const previousSources: InstancedMesh[] = [];
  const visibleSources: InstancedMesh[] = [];
  const submissions = new Map<string, Submission>();
  const quadMatrices = new WeakMap<BoxGeometry, Matrix4[]>();
  const cylinderIndices = new WeakMap<CylinderGeometry, BufferGeometry[]>();
  const suppressed = new Map<InstancedMesh, number>();
  const frustum = new Frustum();
  const viewProjection = new Matrix4();
  const faceMatrix = new Matrix4();
  const localEye = new Vector3();
  const scratch = new Matrix4();
  const scratchColor = new Color();
  const quad = new PlaneGeometry();
  const stats = {
    frames: 0,
    updates: 0,
    skipped: 0,
    builds: 0,
    reallocations: 0,
    writes: 0,
    colorWrites: 0,
    uploads: 0,
    uploadedInstances: 0,
    peakInstances: 0,
  };
  let active = false;

  function boxQuads(geometry: BoxGeometry) {
    let cached = quadMatrices.get(geometry);
    if (cached) return cached;
    const {position, uv, normal} = geometry.attributes;
    if (!geometry.index || position.count !== 24 || geometry.groups.length !== 6 ||
        Object.keys(geometry.attributes).length !== 3) return undefined;
    cached = [];
    for (const {start, count} of geometry.groups) {
      if (count !== 6) return undefined;
      const indices = Array.from({length: count}, (_, i) => geometry.index!.getX(start + i));
      const corner = (u: number, v: number) => indices.find(index => uv.getX(index) === u && uv.getY(index) === v);
      const startCorner = corner(0, 0), horizontal = corner(1, 0), vertical = corner(0, 1);
      if (startCorner === undefined || horizontal === undefined || vertical === undefined) return undefined;
      const origin = new Vector3().fromBufferAttribute(position, startCorner);
      const x = new Vector3().fromBufferAttribute(position, horizontal).sub(origin);
      const y = new Vector3().fromBufferAttribute(position, vertical).sub(origin);
      const z = new Vector3().fromBufferAttribute(normal, startCorner);
      if (new Vector3().crossVectors(x, y).dot(z) <= 0) return undefined;
      const center = origin.addScaledVector(x, .5).addScaledVector(y, .5);
      cached.push(new Matrix4().makeBasis(x, y, z).setPosition(center));
    }
    quadMatrices.set(geometry, cached);
    return cached;
  }

  function cylinderVariants(geometry: CylinderGeometry) {
    const cached = cylinderIndices.get(geometry);
    if (cached) return cached;
    const original = geometry.index;
    const bounds = geometry.boundingBox!;
    if (!original || geometry.groups.length !== 3 || geometry.parameters.openEnded) return undefined;
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    for (const {start, count, materialIndex} of geometry.groups) {
      if (!materialIndex) continue;
      if (materialIndex !== 1 && materialIndex !== 2) return undefined;
      const direction = materialIndex === 1 ? 1 : -1;
      const y = direction === 1 ? bounds.max.y : bounds.min.y;
      for (let i = start; i < start + count; i++) {
        const vertex = original.getX(i);
        if (positions.getY(vertex) !== y || normals.getY(vertex) !== direction ||
            normals.getX(vertex) || normals.getZ(vertex)) return undefined;
      }
    }
    // Keep the identical side vertices and UVs, with top/bottom index ranges selected separately.
    const variants = [0, 1, 2, 3].map(mask => {
      if (mask === 3) return geometry;
      const target = new BufferGeometry(), indices: number[] = [];
      for (const [name, attribute] of Object.entries(geometry.attributes)) target.setAttribute(name, attribute);
      for (const {start, count, materialIndex} of geometry.groups) {
        if (materialIndex && !(mask & materialIndex)) continue;
        for (let i = start; i < start + count; i++) indices.push(original.getX(i));
      }
      target.setIndex(indices);
      return target;
    });
    cylinderIndices.set(geometry, variants);
    return variants;
  }

  function collect(source: InstancedMesh): Source | null {
    const cached = sources.get(source);
    if (cached === null) return null;
    const colorVersion = source.instanceColor?.version ?? 0;
    if (cached && cached.version === source.instanceMatrix.version &&
        cached.world.equals(source.matrixWorld) && cached.colorVersion === colorVersion) return cached;
    const geometry = source.geometry;
    if (Object.values(geometry.attributes).some(attribute => attribute instanceof InstancedBufferAttribute)) {
      sources.set(source, null);
      return null;
    }
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const local = geometry.boundingBox!;
    const bounds = new Box3();
    const quads = geometry instanceof BoxGeometry ? boxQuads(geometry) : undefined;
    const caps = geometry instanceof CylinderGeometry ? cylinderVariants(geometry) : undefined;
    const reusable = cached?.instances ?? [];
    const instances: Instance[] = [];
    for (let i = 0; i < source.count; i++) {
      const matrix = new Matrix4();
      source.getMatrixAt(i, matrix);
      matrix.premultiply(source.matrixWorld);
      if (matrix.determinant() <= 0) {
        sources.set(source, null);
        return null;
      }
      const previous = reusable[i];
      const tint = source.instanceColor ? (source.getColorAt(i, scratchColor), scratchColor.clone()) : undefined;
      let entry: Instance;
      if (previous && previous.matrix.equals(matrix) && sameTint(previous.tint, tint)) {
        entry = previous;
      } else {
        entry = {matrix, bounds: local.clone().applyMatrix4(matrix)};
        if (tint) entry.tint = tint;
        if (quads || caps) entry.inverse = matrix.clone().invert();
      }
      instances.push(entry);
      bounds.union(entry.bounds);
    }
    const next: Source = {
      instances,
      bounds,
      quads: quads ?? cached?.quads,
      caps: caps ?? cached?.caps,
      world: source.matrixWorld.clone(),
      version: source.instanceMatrix.version,
      colorVersion,
    };
    sources.set(source, next);
    return next;
  }

  function sameTint(a: Color | undefined, b: Color | undefined): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.equals(b);
  }

  function restore() {
    for (const [source, layers] of suppressed) source.layers.mask = layers;
    suppressed.clear();
  }

  function visibleBoxFaces(source: BufferGeometry, instance: Instance, eye: Vector3) {
    const box = source.boundingBox!;
    localEye.copy(eye).applyMatrix4(instance.inverse!);
    const margin = .0001;
    let mask = 0;
    if (localEye.x >= box.max.x - margin) mask |= 1;
    if (localEye.x <= box.min.x + margin) mask |= 2;
    if (localEye.y >= box.max.y - margin) mask |= 4;
    if (localEye.y <= box.min.y + margin) mask |= 8;
    if (localEye.z >= box.max.z - margin) mask |= 16;
    if (localEye.z <= box.min.z + margin) mask |= 32;
    return mask;
  }

  function record(stream: Submission, instance: Instance, face?: Matrix4) {
    const slot = stream.frames[stream.count];
    if (slot) {
      slot.instance = instance;
      slot.face = face;
    } else stream.frames.push({instance, face});
    stream.count++;
  }

  function eligible(item: Object3D): item is InstancedMesh<BufferGeometry, Material> {
    return item instanceof InstancedMesh && !!item.count && !Array.isArray(item.material) &&
      item.instanceMatrix.usage === StaticDrawUsage && !item.material.transparent && item.material.side === FrontSide &&
      item.material.onBeforeCompile === Material.prototype.onBeforeCompile;
  }

  function warm(roots: readonly Object3D[]) {
    const deadline = performance.now() + 1;
    for (const root of roots) {
      root.updateMatrixWorld();
      root.traverse(item => {
        if (performance.now() < deadline && eligible(item) && !sources.has(item)) collect(item);
      });
      if (performance.now() >= deadline) return;
    }
  }

  function streamFor(geometry: BufferGeometry, material: Material, order: number, color: boolean): Submission {
    const key = geometry.id + ':' + material.uuid + ':' + order + ':' + Number(color);
    let stream = submissions.get(key);
    if (!stream) {
      stream = {
        geometry, material, order, frames: [], count: 0, capacity: 0, hasColor: color,
        previous: [], previousCount: 0, writes: 0, colorWrites: 0, uploads: 0,
        uploadedInstances: 0, builds: 0, reallocations: 0,
      };
      submissions.set(key, stream);
    }
    return stream;
  }

  function commit(stream: Submission) {
    const {geometry, material, order, frames, count} = stream;
    let mesh = stream.mesh;
    if (!count) {
      if (mesh) mesh.visible = false;
      stream.previousCount = 0;
      stream.previous.length = 0;
      return;
    }
    const hasColor = stream.hasColor || !!frames[0]?.instance.tint;
    if (hasColor !== stream.hasColor) stream.hasColor = hasColor;
    let forceAll = false;
    if (!mesh || mesh.instanceMatrix.count < count) {
      const capacity = nextCapacity(count);
      const old = mesh;
      if (old) {
        old.removeFromParent();
        old.dispose();
        stream.reallocations++;
        stats.reallocations++;
      }
      mesh = new InstancedMesh(geometry, material, capacity);
      mesh.name = 'Persistent aerial instances';
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      if (hasColor) {
        const color = new Color();
        for (let index = 0; index < count; index++) mesh.setColorAt(index, frames[index].instance.tint ?? color.copy(WHITE));
        mesh.instanceColor!.setUsage(DynamicDrawUsage);
      }
      group.add(mesh);
      stream.mesh = mesh;
      stream.capacity = capacity;
      stream.builds++;
      stats.builds++;
      forceAll = true;
    }
    const previous = stream.previous;
    const previousCount = forceAll ? 0 : stream.previousCount;
    let dirtyFrom = Infinity, dirtyTo = -1;
    let colorFrom = Infinity, colorTo = -1;
    for (let index = 0; index < count; index++) {
      const {instance, face} = frames[index];
      const old = index < previousCount ? previous[index] : undefined;
      if (old && old.instance === instance && old.face === face) continue;
      mesh.setMatrixAt(index, face ? faceMatrix.multiplyMatrices(instance.matrix, face) : instance.matrix);
      stream.writes++;
      if (dirtyFrom > index) dirtyFrom = index;
      dirtyTo = index;
      if (mesh.instanceColor) {
        mesh.setColorAt(index, instance.tint ?? WHITE);
        stream.colorWrites++;
        if (colorFrom > index) colorFrom = index;
        colorTo = index;
      }
    }
    // `previous` owns its own entries: `frames` objects are reused by the next
    // update, so aliasing them would make the next delta comparison always equal.
    for (let index = 0; index < count; index++) {
      const slot = previous[index];
      const {instance, face} = frames[index];
      if (slot) {
        slot.instance = instance;
        slot.face = face;
      } else previous.push({instance, face});
    }
    previous.length = count;
    stream.previousCount = count;
    mesh.count = count;
    mesh.visible = true;
    if (dirtyTo >= 0) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(dirtyFrom * 16, (dirtyTo - dirtyFrom + 1) * 16);
      mesh.instanceMatrix.needsUpdate = true;
      stream.uploads++;
      stream.uploadedInstances += dirtyTo - dirtyFrom + 1;
      stats.writes += stream.writes;
      stats.uploads++;
      stats.uploadedInstances += dirtyTo - dirtyFrom + 1;
      stream.writes = 0;
    }
    if (mesh.instanceColor && colorTo >= 0) {
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(colorFrom * 3, (colorTo - colorFrom + 1) * 3);
      mesh.instanceColor.needsUpdate = true;
      stats.colorWrites += stream.colorWrites;
      stream.colorWrites = 0;
    }
    if (count > stats.peakInstances) stats.peakInstances = count;
  }

  function update(enabled: boolean, camera: Camera, roots: readonly Object3D[]) {
    stats.frames++;
    if (!enabled && !active) return;
    group.visible = enabled;
    if (!enabled) {
      restore();
      previousSources.length = 0;
      active = false;
      for (const submission of submissions.values()) {
        submission.previousCount = 0;
        submission.previous.length = 0;
        if (submission.mesh) submission.mesh.visible = false;
      }
      return;
    }
    active = true;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    visibleSources.length = 0;
    for (const root of roots) {
      root.updateMatrixWorld();
      root.traverseVisible(item => {
        if (eligible(item) && (camera.layers.mask & (suppressed.get(item) ?? item.layers.mask))) visibleSources.push(item);
      });
    }
    if (viewProjection.equals(previousProjection) && visibleSources.length === previousSources.length &&
        visibleSources.every((item, index) => {
          const source = sources.get(item);
          return item === previousSources[index] && (source === null ||
            (!!source && source.version === item.instanceMatrix.version && source.world.equals(item.matrixWorld) &&
             source.colorVersion === (item.instanceColor?.version ?? 0)));
        })) {
      stats.skipped++;
      return;
    }
    stats.updates++;
    previousProjection.copy(viewProjection);
    previousSources.length = 0;
    previousSources.push(...visibleSources);
    restore();
    frustum.setFromProjectionMatrix(viewProjection);
    for (const submission of submissions.values()) submission.count = 0;

    for (const item of visibleSources) {
      const material = item.material as Material;
      const source = collect(item);
      if (!source) continue;
      suppressed.set(item, item.layers.mask);
      item.layers.mask = 0;
      if (!frustum.intersectsBox(source.bounds)) continue;
      const {quads, caps} = source;
      if (caps) {
        const streams = caps.map(geometry => streamFor(geometry, material, item.renderOrder, !!item.instanceColor));
        const bounds = item.geometry.boundingBox!;
        for (const instance of source.instances) {
          if (!frustum.intersectsBox(instance.bounds)) continue;
          localEye.copy(camera.position).applyMatrix4(instance.inverse!);
          // A perspective eye below the top plane cannot see its front face, and vice versa.
          const mask = Number(localEye.y >= bounds.max.y - .0001) | (Number(localEye.y <= bounds.min.y + .0001) << 1);
          record(streams[mask], instance);
        }
      } else if (quads) {
        const stream = streamFor(quad, material, item.renderOrder, !!item.instanceColor);
        for (const instance of source.instances) {
          if (!frustum.intersectsBox(instance.bounds)) continue;
          const mask = visibleBoxFaces(item.geometry, instance, camera.position);
          for (let side = 0; side < 6; side++) if (mask & (1 << side)) record(stream, instance, quads[side]);
        }
      } else {
        const stream = streamFor(item.geometry, material, item.renderOrder, !!item.instanceColor);
        for (const instance of source.instances) if (frustum.intersectsBox(instance.bounds)) record(stream, instance);
      }
    }

    for (const stream of submissions.values()) commit(stream);
  }

  function snapshot(): AerialBatchStats {
    let instances = 0, visibleMeshes = 0, capacity = 0;
    for (const stream of submissions.values()) {
      instances += stream.count;
      capacity += stream.capacity;
      if (stream.mesh && stream.mesh.visible && stream.count > 0) visibleMeshes++;
    }
    return {
      frames: stats.frames,
      updates: stats.updates,
      skipped: stats.skipped,
      builds: stats.builds,
      reallocations: stats.reallocations,
      writes: stats.writes,
      colorWrites: stats.colorWrites,
      uploads: stats.uploads,
      uploadedInstances: stats.uploadedInstances,
      streams: submissions.size,
      instances,
      visibleMeshes,
      capacity,
      peakInstances: stats.peakInstances,
    };
  }

  function resetStats() {
    for (const key of Object.keys(stats) as (keyof typeof stats)[]) stats[key] = 0;
    for (const stream of submissions.values()) {
      stream.writes = 0;
      stream.colorWrites = 0;
      stream.uploads = 0;
      stream.uploadedInstances = 0;
      stream.builds = 0;
      stream.reallocations = 0;
    }
  }

  function dispose() {
    restore();
    for (const submission of submissions.values()) {
      if (submission.mesh) {
        submission.mesh.removeFromParent();
        submission.mesh.dispose();
      }
    }
    submissions.clear();
    group.clear();
    // A disposed batcher may be restored by a BFCache/pageshow handshake; the previous
    // projection/source snapshot must not be treated as a hit or update() would skip
    // forever after every stream was dropped.
    previousProjection.set(Number.NaN, 0, 0, 0, 0, Number.NaN, 0, 0, 0, 0, Number.NaN, 0, 0, 0, 0, Number.NaN);
    previousSources.length = 0;
    suppressed.clear();
    active = false;
  }

  return {group, update, warm, stats: snapshot, resetStats, dispose, restore};
}

