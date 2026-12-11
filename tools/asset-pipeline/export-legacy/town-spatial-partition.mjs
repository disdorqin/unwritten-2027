/**
 * Split the legacy town's overloaded atomic chunks at authored instance
 * ownership boundaries. This never edits a GLB, sidecar, material or transform:
 * each original placement becomes one independently transactional chunk with
 * the exact transformed source bounds. It is intentionally an instance-level
 * first cut; a broad single GLB remains indivisible until a geometry split is
 * proven necessary by the cold-start measurements.
 */
const TOWN_INSTANCE_CHUNK = new Map([
  ['uw.town.town-core.town-fill-north.01.i01', 'town-core'],
  ['uw.town.town-street.original-town-walk.01.i01', 'town-street'],
  ['uw.town.town-street.street-props.01.i01', 'town-street-props'],
]);

function transformedVisualBounds(asset, instance) {
  const b = asset.visual?.bounds, t = instance.transform;
  if (!b?.min || !b?.max || !t?.position || !t?.rotation || !t?.scale) throw Error(`missing source V bounds/transform: ${instance.instanceId}`);
  const [qx, qy, qz, qw] = t.rotation, [px, py, pz] = t.position, scale = t.scale;
  const points = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) {
    const vx = x * scale[0], vy = y * scale[1], vz = z * scale[2];
    // Quaternion vector rotation, kept double precision until serialized.
    const ix = qw * vx + qy * vz - qz * vy;
    const iy = qw * vy + qz * vx - qx * vz;
    const iz = qw * vz + qx * vy - qy * vx;
    const iw = -qx * vx - qy * vy - qz * vz;
    points.push([px + ix * qw + iw * -qx + iy * -qz - iz * -qy,
      py + iy * qw + iw * -qy + iz * -qx - ix * -qz,
      pz + iz * qw + iw * -qz + ix * -qy - iy * -qx]);
  }
  return { min: [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis]))),
    max: [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis]))) };
}

function unionBounds(rows) {
  return { min: [0, 1, 2].map(axis => Math.min(...rows.map(b => b.min[axis]))),
    max: [0, 1, 2].map(axis => Math.max(...rows.map(b => b.max[axis]))) };
}

function splitTownWalkPlacement(source, asset, instance, index) {
  if (index.source?.path !== asset.visual?.lods?.[0]?.uri
    && index.source?.path !== 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb') {
    throw Error('town-walk authored subtree index does not name its original source');
  }
  const rows = index.parts;
  // The source scene container is represented by each shard's synthetic
  // transform-preserving root, not duplicated as a source GLTF node.
  if (!Array.isArray(rows) || rows.length !== 13 || rows.reduce((n, row) => n + row.sourceNodeIds.length, 0) !== index.sourceNodes - 1) {
    throw Error('town-walk authored subtree index is incomplete');
  }
  const seenNodes = new Set(rows.flatMap(row => row.sourceNodeIds));
  const seenMeshes = new Set(rows.flatMap(row => row.sourceMeshIds));
  if (seenNodes.size !== index.sourceNodes - 1 || seenMeshes.size !== index.sourceMeshes) throw Error('town-walk subtree source identity duplicated');
  return rows.map((row, position) => {
    const primary = position === 0;
    const assetId = primary ? asset.assetId : `${asset.assetId}.subtree-${row.rootId}`;
    const chunkId = primary ? 'town-street' : `town-street-${String(row.name || 'root').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${row.rootId}`;
    const definition = { ...asset, assetId, revision: row.sha256.slice(0, 16),
      source: primary ? asset.source : { ...asset.source, path: 'assets-source/world-v4/legacy/town-walk-subtrees.index.json' },
      visual: { ...asset.visual, lods: [{ level: 0, uri: row.uri }], bounds: row.enhBounds },
      collision: primary ? asset.collision : { uri: `unresolved://town-walk-subtree/${row.rootId}`, supportRequired: false },
      anchors: primary ? (asset.anchors ?? []) : [], dependencies: [...(asset.dependencies ?? [])] };
    const moved = { ...instance, instanceId: primary ? instance.instanceId : `${instance.instanceId}.node-${row.rootId}`,
      assetId, chunkId };
    // The source S lease remains exactly once on town-street. Its broad bounds
    // are the authored terrain contract; each visual-only sibling owns a tight
    // transformed V bound and never duplicates terrain/collision resources.
    return { ...source, chunkId, bounds: primary ? source.bounds : transformedVisualBounds(definition, moved),
      assets: [definition], instances: [moved] };
  });
}

/** Return independently streamable exact placements and verified GLB roots. */
export function partitionTownSpatialChunks(chunks, { townWalkSubtrees } = {}) {
  const output = [];
  for (const source of chunks) {
    if (!['town-core', 'town-street'].includes(source.chunkId)) { output.push(source); continue; }
    const assets = new Map(source.assets.map(asset => [asset.assetId, asset]));
    const groups = new Map();
    for (const instance of source.instances) {
      const asset = assets.get(instance.assetId);
      if (!asset) throw Error(`town spatial partition missing asset: ${instance.assetId}`);
      if (source.chunkId === 'town-street' && townWalkSubtrees
        && instance.instanceId === 'uw.town.town-street.original-town-walk.01.i01') {
        output.push(...splitTownWalkPlacement(source, asset, instance, townWalkSubtrees));
        continue;
      }
      const slug = instance.assetId.split('.').at(-2);
      const fallback = source.chunkId === 'town-core'
        ? `town-core-${slug}`
        : `town-street-${slug}`;
      const chunkId = TOWN_INSTANCE_CHUNK.get(instance.instanceId) ?? fallback;
      if (!groups.has(chunkId)) groups.set(chunkId, { chunkId, asset, instances: [], bounds: [] });
      const group = groups.get(chunkId);
      if (group.asset.assetId !== asset.assetId) throw Error(`chunk partition collision: ${chunkId}`);
      const moved = { ...instance, chunkId };
      group.instances.push(moved);
      group.bounds.push(transformedVisualBounds(asset, instance));
    }
    for (const group of groups.values()) {
      output.push({ ...source, chunkId: group.chunkId, bounds: unionBounds(group.bounds),
        assets: [group.asset], instances: group.instances });
    }
  }
  const ids = new Set();
  for (const chunk of output) {
    if (ids.has(chunk.chunkId)) throw Error(`duplicate spatial chunk ${chunk.chunkId}`);
    ids.add(chunk.chunkId);
  }
  return output;
}
