import {
  BLEND_NONE, BoundingBox, Mat4, PRIMITIVE_TRIANGLES, RENDERSTYLE_SOLID, TYPE_FLOAT32, StandardMaterial, VertexBuffer, VertexFormat,
  type AppBase, type Mesh, type Entity, type MeshInstance, type RenderComponent,
} from 'playcanvas';

export interface StaticClusterOptions {
  /** Return the static visual ownership/room ID. Unknown, interactive or movable visuals return null. */
  classify: (component: RenderComponent) => string | null;
  cellSize?: number;
  /** Upper limit on the source vertices duplicated by the built-in static batcher per cell/group. */
  maxBatchVertices?: number;
}

/** Verify the full imported GLB bounds, including PC's native EXT instance buffers. */
export function getStaticVisualBounds(instances: readonly MeshInstance[]): BoundingBox | null {
  let result: BoundingBox | null = null;
  const combined = new Mat4();
  const local = new Mat4();
  const bounds = new BoundingBox();
  const add = (box: BoundingBox) => {
    if (result) result.add(box);
    else result = box.clone();
  };
  for (const mi of instances) {
    if (!mi.visible) continue;
    if (!mi.instancingData) { add(mi.aabb); continue; }
    const mesh = mi.mesh;
    const buffer = mi.instancingData.vertexBuffer;
    if (!mesh || !buffer || buffer.format !== VertexFormat.getDefaultInstancingFormat(mesh.device)) return null;
    const storage = buffer.lock();
    const bytes = ArrayBuffer.isView(storage) ? new Float32Array(storage.buffer, storage.byteOffset, storage.byteLength / 4)
      : new Float32Array(storage);
    if (bytes.length < mi.instancingCount * 16) return null;
    const world = mi.node.getWorldTransform();
    for (let i = 0; i < mi.instancingCount; i++) {
      local.data.set(bytes.subarray(i * 16, (i + 1) * 16));
      combined.mul2(world, local);
      bounds.setFromTransformedAabb(mesh.aabb, combined);
      add(bounds);
    }
  }
  return result;
}

type StaticMeshInstance = MeshInstance & {mesh: Mesh; material: StandardMaterial};
interface Source {
  component: RenderComponent;
  instance: StaticMeshInstance;
}

const mounted = new WeakSet<Entity>();

/** Small allowlist for the immutable GLBs in the isolated comparison only. */
export function harnessStaticRoom(label: string, component: RenderComponent): string | null {
  const node = component.entity;
  if (label === 'tavern' && node.parent?.name === 'tavern-peanut-dish') return 'tavern-counter';
  if (label === 'forest-isles') {
    if (/^isle-crystal-root-tendril-\d+$/.test(node.name)) return 'garden-crystal-root';
    // Keep every authored LOD independently selectable by the host.
    const lod = /^EZTree-\d+-(lod[012])$/.exec(node.parent?.name ?? '');
    if (lod && /^ez-tree-(branches|leaves)$/.test(node.name)) return 'garden-trees/' + lod[1];
  }
  return null;
}

/** PC 2.24.3 computes instanced normals with the upper 3x3. Shear/nonuniform scale needs the original normal matrix. */
function uniformOrthogonal(matrix: Mat4): boolean {
  const d = matrix.data;
  const x = d[0]*d[0] + d[1]*d[1] + d[2]*d[2];
  const y = d[4]*d[4] + d[5]*d[5] + d[6]*d[6];
  const z = d[8]*d[8] + d[9]*d[9] + d[10]*d[10];
  const tolerance = x * 1e-5;
  return x > 0 && Math.abs(x-y) <= tolerance && Math.abs(x-z) <= tolerance
    && Math.abs(d[0]*d[4] + d[1]*d[5] + d[2]*d[6]) <= tolerance
    && Math.abs(d[0]*d[8] + d[1]*d[9] + d[2]*d[10]) <= tolerance
    && Math.abs(d[4]*d[8] + d[5]*d[9] + d[6]*d[10]) <= tolerance;
}

function eligible(component: RenderComponent, mi: MeshInstance): mi is StaticMeshInstance {
  // A host can install bounds directly on MeshInstance, independently of the component.
  // These three fields are the locked 2.24.3 bounds implementation; leave custom ownership alone.
  const bounds = mi as unknown as { _customAabb?: unknown; _updateAabb?: boolean; _updateAabbFunc?: unknown };
  return !bounds._customAabb && !bounds._updateAabbFunc && bounds._updateAabb === true
    && !!mi.mesh && component.enabled && component.entity.enabled && component.batchGroupId < 0
    && !component.customAabb && !component.lightmapped && mi.visible && mi.cull
    && mi.material instanceof StandardMaterial && mi.material.blendType === BLEND_NONE
    && !mi.material.hasShaderChunks && !mi.skinInstance && !mi.morphInstance && !mi.instancingData
    && !mi.calculateSortDistance && !mi.screenSpace && !mi.clipped && !mi.drawCommands && !mi.isVisibleFunc && !mi.parameters.size
    && !mi.stencilFront && !mi.stencilBack && !mi.material.lightMap
    && mi.mesh.primitive[0]?.type === PRIMITIVE_TRIANGLES && mi.renderStyle === RENDERSTYLE_SOLID
    && mi.node.getWorldTransform().scaleSign === 1 && mi.flipFacesFactor === 1;
}

function splitBy<T>(items: T[], key: (item: T) => string | number) {
  const groups = new Map<string | number, T[]>();
  for (const item of items) {
    const id = key(item);
    let group = groups.get(id);
    if (!group) groups.set(id, group = []);
    group.push(item);
  }
  return groups.values();
}

function applyInstances(app: AppBase, sources: Source[], undo: Array<() => void>): void {
  const first = sources[0].instance;
  const inverse = new Mat4().invert(first.node.getWorldTransform());
  const relative = new Mat4();
  const bounds = first.aabb.clone();
  const data = new Float32Array(sources.length * 16);
  for (const [i, { instance }] of sources.entries()) {
    // PC 2.24.3 transformInstancingVS multiplies matrix_model * instanceMatrix.
    relative.mul2(inverse, instance.node.getWorldTransform());
    data.set(relative.data, i * 16);
    bounds.add(instance.aabb);
  }
  const localBounds = bounds.clone();
  localBounds.setFromTransformedAabb(bounds, inverse);
  const buffer = new VertexBuffer(app.graphicsDevice, VertexFormat.getDefaultInstancingFormat(app.graphicsDevice),
    sources.length, { data: data.buffer });
  undo.push(() => {
    first.setInstancing(null);
    first.setCustomAabb(null);
    for (const { instance } of sources) instance.visible = true;
    buffer.destroy();
  });
  first.setCustomAabb(localBounds);
  first.setInstancing(buffer, true);
  for (let i = 1; i < sources.length; i++) sources[i].instance.visible = false;
}

/** Install during staging after placement; dispose before moving, reclassifying or unmounting this visual root. */
export function applyStaticClusters(app: AppBase, root: Entity, options: StaticClusterOptions) {
  const cellSize = options.cellSize ?? 32;
  const maxVertices = options.maxBatchVertices ?? 32768;
  if (!Number.isFinite(cellSize) || cellSize <= 0 || !Number.isSafeInteger(maxVertices) || maxVertices < 0) {
    throw new RangeError('invalid static cluster budget');
  }
  if (mounted.has(root)) throw new Error('static cluster lease already active');
  const grouped = new Map<string, Source[]>();
  const stats = { inputMeshInstances: 0, eligibleMeshInstances: 0, instancedSources: 0,
    instanceGroups: 0, matrixBufferBytes: 0, staticBatchSources: 0, staticBatchGroups: 0 };
  for (const component of root.findComponents('render') as RenderComponent[]) {
    const list = component.meshInstances;
    stats.inputMeshInstances += list.length;
    const room = options.classify(component);
    const mi = list[0];
    if (!room || list.length !== 1 || !eligible(component, mi)) continue;
    const center = mi.aabb.center;
    if (![center.x, center.y, center.z].every(Number.isFinite)) continue;
    const key = JSON.stringify([room, ...[center.x, center.y, center.z].map(v => Math.floor(v / cellSize)),
      component.layers, mi.material.id, mi.mask, mi.shaderPassMask, mi.drawBucket, mi.drawOrder,
      mi.castShadows, mi.receiveShadows, mi.shadowCascadeMask, mi.pick]);
    let listForCell = grouped.get(key);
    if (!listForCell) grouped.set(key, listForCell = []);
    listForCell.push({component, instance: mi});
    stats.eligibleMeshInstances++;
  }
  const undo: Array<() => void> = [];
  mounted.add(root);
  let released = false;
  function dispose() {
    if (released) return;
    released = true;
    while (undo.length) undo.pop()!();
    mounted.delete(root);
  }
  try {
    for (const group of grouped.values()) {
      const leftover: Source[] = [];
      for (const sameMesh of splitBy(group, s => s.instance.mesh.id)) {
        if (sameMesh.length < 2 || !sameMesh.every(s => uniformOrthogonal(s.instance.node.getWorldTransform()))) {
          leftover.push(...sameMesh);
          continue;
        }
        applyInstances(app, sameMesh, undo);
        stats.instancedSources += sameMesh.length;
        stats.matrixBufferBytes += sameMesh.length * 64;
        stats.instanceGroups++;
      }
      // The official static batcher bakes positions and inverse-transpose normals into a new mesh.
      // Only opaque indexed triangles with float transformable attributes may enter its copy path.
      const safe = leftover.filter(({instance: mi}) => mi.mesh.primitive[0].indexed
        && mi.drawBucket === 127 && mi.shaderPassMask === 0xffffffff && mi.pick && mi.receiveShadows
        && mi.mesh.vertexBuffer.format.elements.every(e =>
          !['POSITION', 'NORMAL', 'TANGENT'].includes(e.name) || e.dataType === TYPE_FLOAT32));
      const totalVertices = safe.reduce((n, s) => n + s.instance.mesh.vertexBuffer.numVertices, 0);
      if (!app.batcher || safe.length < 2 || totalVertices > maxVertices || !app.root.getWorldTransform().isIdentity()) continue;
      const batch = app.batcher.addGroup('q2-static/' + root.name, false, cellSize, undefined, [...safe[0].component.layers]);
      if (!batch) continue;
      undo.push(() => {
        // removeGroup skips disabled subtrees. Reset our members explicitly so re-enabling
        // an unloaded room cannot attach them to a removed group.
        for (const { component } of safe) {
          if (component.batchGroupId === batch.id) component.batchGroupId = -1;
        }
        app.batcher.removeGroup(batch.id);
      });
      for (const { component } of safe) component.batchGroupId = batch.id;
      app.batcher.generate([batch.id]);
      stats.staticBatchSources += safe.length;
      stats.staticBatchGroups++;
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return { stats, dispose };
}
