import { planBatches, type BatchCandidate, type BatchPlan } from '../../../../../tools/voxel-tavern/town-blockout/engine-perf/rendering/batch-planner';

export interface ChunkAssetVisual {
  materialFamily?: string;
  transparent?: boolean;
  alphaTest?: number;
  uv2?: boolean;
  lightMapUv2?: boolean;
  pass?: string;
  castShadow?: boolean;
  skinned?: boolean;
  triangles?: number;
  bytes?: number;
}

export interface ChunkAsset {
  assetId: string;
  kind: string;
  visual?: ChunkAssetVisual;
  collision?: { supportRequired?: boolean };
  anchors?: readonly unknown[];
  dependencies?: readonly unknown[];
}

export interface ChunkInstance {
  instanceId: string;
  assetId: string;
  transform?: { position?: readonly number[] };
  stateBinding?: string;
}

export interface ChunkDescriptorInput {
  chunkId: string;
  domainId: string;
  bounds?: { min: readonly number[]; max: readonly number[] };
  assets: readonly ChunkAsset[];
  instances: readonly ChunkInstance[];
}

export interface InstanceCluster {
  clusterId: string;
  assetId: string;
  domainId: string;
  chunkId: string;
  cell: string;
  materialSignature: string;
  count: number;
  instanceIds: readonly string[];
}

export interface PassthroughEntry {
  id: string;
  reason: string;
}

export interface InstancingPlan {
  clusters: readonly InstanceCluster[];
  merge: BatchPlan;
  passthrough: readonly PassthroughEntry[];
  boundaryPreserved: readonly string[];
  drawsBefore: number;
  drawsAfterEstimate: number;
  savedDrawsEstimate: number;
  source: { chunks: number; assets: number; instances: number };
}

export interface PlanOptions {
  cellSize?: number;
  preserveBoundary?: boolean;
  edgeMargin?: number;
  minClusterMembers?: number;
}

export function materialSignature(asset: ChunkAsset): string {
  const visual = asset.visual ?? {};
  const pass = visual.pass ?? 'default';
  const alpha = visual.transparent ? 'blend' : (visual.alphaTest !== undefined ? `test:${visual.alphaTest}` : 'opaque');
  const uv2 = visual.lightMapUv2 ?? visual.uv2 ?? false;
  const shadow = visual.castShadow !== false;
  return `${visual.materialFamily ?? 'unknown'}|pass=${pass}|alpha=${alpha}|uv2=${uv2 ? 1 : 0}|shadow=${shadow ? 1 : 0}`;
}

export function spatialCell(position: readonly number[] | undefined, cellSize: number): string | null {
  if (!position || position.length < 2 || position.some((value) => !Number.isFinite(value))) return null;
  const size = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 32;
  return `${Math.floor(position[0]! / size)}:${Math.floor(position[1]! / size)}:${Math.floor((position[2] ?? 0) / size)}`;
}

function nearBoundary(instance: ChunkInstance, chunk: ChunkDescriptorInput, margin: number): boolean {
  const position = instance.transform?.position;
  const bounds = chunk.bounds;
  if (!position || !bounds || bounds.min.length < 3 || bounds.max.length < 3) return false;
  for (const axis of [0, 2]) {
    const value = position[axis];
    const min = bounds.min[axis];
    const max = bounds.max[axis];
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return false;
    if (value - min <= margin || max - value <= margin) return true;
  }
  return false;
}

export function buildInstancingPlan(chunks: readonly ChunkDescriptorInput[], options: PlanOptions = {}): InstancingPlan {
  const cellSize = options.cellSize ?? 32;
  const preserveBoundary = options.preserveBoundary ?? true;
  const edgeMargin = options.edgeMargin ?? 8;
  const minClusterMembers = options.minClusterMembers ?? 2;
  let assetCount = 0;
  const clusters = new Map<string, { cluster: Omit<InstanceCluster, 'count' | 'instanceIds'>; instanceIds: string[] }>();
  const mergeCandidates: BatchCandidate[] = [];
  const passthrough: PassthroughEntry[] = [];
  const boundaryPreserved: string[] = [];
  let instanceCount = 0;

  for (const chunk of chunks) {
    const assets = new Map(chunk.assets.map(asset => [asset.assetId, asset]));
    assetCount += assets.size;
    for (const instance of chunk.instances) {
      instanceCount++;
      const asset = assets.get(instance.assetId);
      if (!asset) { passthrough.push({ id: instance.instanceId, reason: 'missing-asset-definition' }); continue; }
      if (asset.kind !== 'fixed-static' && asset.kind !== 'repeated-static') {
        passthrough.push({ id: instance.instanceId, reason: `kind:${asset.kind}` });
        continue;
      }
      if (instance.stateBinding) {
        passthrough.push({ id: instance.instanceId, reason: 'state-bound' });
        continue;
      }
      const visual = asset.visual ?? {};
      if (visual.skinned || visual.transparent) {
        passthrough.push({ id: instance.instanceId, reason: visual.skinned ? 'skinned' : 'transparent' });
        continue;
      }
      if (nearBoundary(instance, chunk, edgeMargin) && preserveBoundary) {
        boundaryPreserved.push(instance.instanceId);
        passthrough.push({ id: instance.instanceId, reason: 'boundary' });
        continue;
      }
      const cell = spatialCell(instance.transform?.position, cellSize);
      if (cell === null) { passthrough.push({ id: instance.instanceId, reason: 'missing-or-invalid-transform' }); continue; }
      const signature = materialSignature(asset);
      const key = JSON.stringify([chunk.domainId, chunk.chunkId, cell, asset.assetId, signature]);
      if (asset.kind === 'repeated-static') {
        const entry = clusters.get(key) ?? {
          cluster: { clusterId: key, assetId: asset.assetId, domainId: chunk.domainId, chunkId: chunk.chunkId, cell, materialSignature: signature },
          instanceIds: [],
        };
        entry.instanceIds.push(instance.instanceId);
        clusters.set(key, entry);
      } else {
        mergeCandidates.push({
          id: instance.instanceId,
          chunk: `${chunk.domainId}/${chunk.chunkId}/${cell}`,
          material: signature,
          staticGeometry: true,
          transparent: false,
          interactive: false,
          skinned: false,
          triangles: visual.triangles,
          vertices: undefined,
          bytes: visual.bytes,
        });
      }
    }
  }

  const resolvedClusters: InstanceCluster[] = [];
  for (const entry of clusters.values()) {
    if (entry.instanceIds.length < minClusterMembers) {
      for (const id of entry.instanceIds) passthrough.push({ id, reason: 'single-instance-cluster' });
      continue;
    }
    resolvedClusters.push({ ...entry.cluster, count: entry.instanceIds.length, instanceIds: [...entry.instanceIds].sort() });
  }
  resolvedClusters.sort((left, right) => left.clusterId.localeCompare(right.clusterId));

  const merge = planBatches(mergeCandidates);
  const drawsAfterEstimate = resolvedClusters.length + merge.batches.length + merge.skipped.length + passthrough.length;
  return {
    clusters: resolvedClusters,
    merge,
    passthrough: [...passthrough].sort((left, right) => left.id.localeCompare(right.id)),
    boundaryPreserved: [...boundaryPreserved].sort(),
    drawsBefore: instanceCount,
    drawsAfterEstimate,
    savedDrawsEstimate: instanceCount - drawsAfterEstimate,
    source: { chunks: chunks.length, assets: assetCount, instances: instanceCount },
  };
}

export function formatInstancingReport(plan: InstancingPlan, sources: readonly string[]): string {
  const lines: string[] = [];
  lines.push('Q2-03 instancing / merge structural plan');
  lines.push(`sources=${sources.join(', ')}`);
  lines.push(`input chunks=${plan.source.chunks} assets=${plan.source.assets} instances=${plan.source.instances}`);
  lines.push(`drawsBefore=${plan.drawsBefore} drawsAfterEstimate=${plan.drawsAfterEstimate} savedDrawsEstimate=${plan.savedDrawsEstimate}`);
  lines.push(`instancing clusters=${plan.clusters.length} merged batches=${plan.merge.batches.length} merge skipped=${plan.merge.skipped.length}`);
  for (const cluster of plan.clusters) {
    lines.push(`  instance ${cluster.clusterId} n=${cluster.count} members=${cluster.instanceIds.join(',')}`);
  }
  for (const batch of plan.merge.batches) {
    lines.push(`  merge ${batch.key} members=${batch.members.join(',')} triangles=${batch.triangles} bytes=${batch.bytes}`);
  }
  for (const entry of plan.passthrough) lines.push(`  passthrough ${entry.id}: ${entry.reason}`);
  for (const entry of plan.merge.skipped) lines.push(`  merge-skip ${entry.id}: ${entry.reason}`);
  lines.push('ESTIMATE ONLY: no GLB decode, GPU upload, draw call, triangle or visual-parity measurement; dynamic/transparent/boundary kept on original path.');
  return lines.join('\n');
}
