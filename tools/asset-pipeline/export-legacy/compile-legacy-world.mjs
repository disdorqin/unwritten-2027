/* Deterministic candidate registry compiler. Shared immutable definitions are
 * indexed once; chunks retain their legacy inline view for old readers. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateChunk } from '../../../src/shared/world-v4/validate.ts';
import { partitionTownSpatialChunks } from './town-spatial-partition.mjs';

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

function confinedFile(root, relative, label) {
  if (!relative || relative.includes('..') || relative.includes('\\') || relative.includes('?') || relative.includes('#')) {
    throw new Error(`${label}: unsafe resource URI ${relative}`);
  }
  const path = resolve(root, relative);
  if (!path.startsWith(resolve(root) + sep) || !existsSync(path)) throw new Error(`${label}: missing/outside resource ${relative}`);
  const canonicalRoot=realpathSync(root),canonicalFile=realpathSync(path);
  if(!canonicalFile.startsWith(canonicalRoot+sep))throw new Error(`${label}: resource escapes canonical root ${relative}`);
  return canonicalFile;
}

function resourceFile(uri, kind, options, label) {
  if (typeof uri !== 'string' || /^(?:https?:|data:|file:|\\\\)/i.test(uri)) throw new Error(`${label}: external URI is not allowed`);
  if (uri.startsWith('/')) {
    if (!uri.startsWith('/models/')) throw new Error(`${label}: only safe /models/... root URI is allowed`);
    return confinedFile(options.publicRoot, uri.slice('/models/'.length), label);
  }
  return confinedFile(kind === 'sidecar' ? options.sidecarRoot : options.assetRoot, uri, label);
}

export function buildCompiledRegistry(chunksIn, options) {
  const chunks = [];
  const chunkIds = new Set();
  const instanceIds = new Set();
  const sharedAssets = {};
  const sharedAssetDigests = {};
  const directDigests = new Map();
  // Optional receipt of already reviewed direct V/S bytes. The historical
  // compiler still supports capture/review generation without pins. A final
  // selection may not silently re-pin modified donor bytes.
  const reviewed=options.reviewedResourcePins;
  const usedPins=new Set();
  const files=new Map();
  if(reviewed&&(!options.includeCollisionIntegrity||!(reviewed instanceof Map)))throw Error('reviewed compilation requires exact collision integrity and a pin map');
  function resourceDigest(uri,kind,label){
    const path=resourceFile(uri,kind,options,label);
    let result=files.get(path);
    if(!result){
      // Only explicitly opted-in historical pinned selections may supply
      // canonical collision bytes. The caller must verify the frozen aggregate
      // registry, and reviewed per-resource pins still apply below.
      const bytes=kind==='sidecar'&&options.readCollisionBytes?options.readCollisionBytes(path,uri):readFileSync(path);
      result={bytes:bytes.byteLength,sha256:createHash('sha256').update(bytes).digest('hex')};
      files.set(path,result);
    }
    if(reviewed){
      const pin=reviewed.get(uri);
      if(!pin||pin.kind!==(kind==='sidecar'?'S':'V')||pin.sha256!==result.sha256||pin.bytes!==result.bytes)throw Error('reviewed resource pin mismatch '+label+' '+uri);
      usedPins.add(uri);
    }
    return result;
  }

  for (const raw of chunksIn) {
    const report = validateChunk(raw);
    if (!report.ok) throw new Error(`invalid chunk ${raw.chunkId}: ${JSON.stringify(report.errors)}`);
    if (chunkIds.has(raw.chunkId)) throw new Error(`duplicate chunk id ${raw.chunkId}`);
    chunkIds.add(raw.chunkId);
    const assets = raw.assets.map((asset) => {
      const resourceHashes = {};
      let collision = asset.collision;
      const compiledLods = asset.visual.lods.map((lod) => {
        const pin=resourceDigest(lod.uri,'visual',`${raw.chunkId}/${asset.assetId} LOD${lod.level}`);
        resourceHashes[`lod:${lod.level}`]=pin.sha256;
        return {...lod,byteLength:pin.bytes,sha256:pin.sha256};
      });
      if (!asset.collision.uri.startsWith('unresolved://')) {
        const pin=resourceDigest(asset.collision.uri,'sidecar',`${raw.chunkId}/${asset.assetId} collision`);
        resourceHashes.collision=pin.sha256;
        if(options.includeCollisionIntegrity)collision={...asset.collision,sha256:pin.sha256,byteLength:pin.bytes};
      }else if(reviewed){
        // No automatic conversion of unresolved objects into decorative assets.
        throw Error('reviewed resource selection has unresolved S '+asset.assetId);
      }
      const dependencies = [...asset.dependencies].sort();
      if (dependencies.some((dep) => typeof dep !== 'string' || !dep.trim())
        || new Set(dependencies).size !== dependencies.length) {
        throw new Error(`invalid dependency list: ${raw.chunkId}/${asset.assetId}`);
      }
      const definition = {
        assetId: asset.assetId, owner: asset.owner, kind: asset.kind, revision: asset.revision,
        source: asset.source,
        visual: { ...asset.visual, lods: compiledLods }, collision, anchors: asset.anchors ?? [],
        dependencies, stateBinding: asset.stateBinding,
      };
      const digest = createHash('sha256').update(stable({ definition, resourceHashes })).digest('hex');
      const old = sharedAssetDigests[asset.assetId];
      if (old && old !== digest) throw new Error(`conflicting shared asset definition/revision/hash/dependencies: ${asset.assetId}`);
      if (!old) {
        sharedAssetDigests[asset.assetId] = digest;
        sharedAssets[asset.assetId] = definition;
        directDigests.set(asset.assetId, digest);
      }
      return definition;
    });
    for (const instance of raw.instances) {
      if (instanceIds.has(instance.instanceId)) throw new Error(`duplicate instance id ${instance.instanceId}`);
      instanceIds.add(instance.instanceId);
      if (instance.chunkId !== raw.chunkId || instance.domainId !== raw.domainId) {
        throw new Error(`instance ownership mismatch: ${instance.instanceId}`);
      }
    }
    chunks.push({ chunkId: raw.chunkId, domainId: raw.domainId, bounds: raw.bounds,
      ...(raw.frameId ? { frameId: raw.frameId } : {}),
      ...(raw.roomId ? { roomId: raw.roomId } : {}),
      ...(raw.layerId ? { layerId: raw.layerId } : {}),
      ...(raw.portals?.length ? { portals: raw.portals } : {}),
      assetIds: assets.map((asset) => asset.assetId), instances: raw.instances });
  }

  // Resolve dependencies across the complete registry after all chunks have
  // been indexed. A matching dependency list is insufficient if the resolved
  // immutable dependency asset has different content in another chunk.
  const visiting = new Set();
  const visited = new Set();
  function digestWithDependencies(assetId) {
    if (visited.has(assetId)) return sharedAssetDigests[assetId];
    if (visiting.has(assetId)) throw new Error(`dependency cycle across compiled registry: ${assetId}`);
    const definition = sharedAssets[assetId];
    const directDigest = directDigests.get(assetId);
    if (!definition || !directDigest) throw new Error(`unresolved registry dependency: ${assetId}`);
    visiting.add(assetId);
    const dependencyDigests = definition.dependencies.map((dep) => [dep, digestWithDependencies(dep)]);
    visiting.delete(assetId);
    const digest = createHash('sha256').update(stable({ directDigest, dependencyDigests })).digest('hex');
    sharedAssetDigests[assetId] = digest;
    visited.add(assetId);
    return digest;
  }
  for (const assetId of Object.keys(sharedAssets).sort()) digestWithDependencies(assetId);

  if(reviewed)for(const uri of reviewed.keys())if(!usedPins.has(uri))throw Error('unreferenced reviewed resource '+uri);
  const canonicalSharedAssets = Object.fromEntries(Object.keys(sharedAssets).sort().map((id) => [id, sharedAssets[id]]));
  const canonicalDigests = Object.fromEntries(Object.keys(sharedAssetDigests).sort().map((id) => [id, sharedAssetDigests[id]]));
  chunks.sort((a, b) => a.chunkId.localeCompare(b.chunkId));

  return {
    schemaVersion: 1,
    domainId: 'legacy-world',
    sharedAssets: canonicalSharedAssets,
    sharedAssetDigests: canonicalDigests,
    // null means legacy relative sidecars use assetBaseUrl; callers can provide
    // a distinct runtime sidecar base when mounting C/D packages.
    sidecarBaseUrl: options.sidecarBaseUrl ?? null,
    chunks,
  };
}

export function compileLegacyWorld({ assetRoot, publicRoot, sidecarRoot, output, sidecarBaseUrl,
  spatialTownPartitions = true, townWalkSubtrees = true } = {}) {
  const resolvedAssetRoot = resolve(assetRoot ?? 'assets-source/world-v4/legacy');
  const resolvedPublicRoot = resolve(publicRoot ?? 'public/models');
  const resolvedSidecarRoot = resolve(sidecarRoot ?? resolvedAssetRoot);
  const resolvedOutput = resolve(output ?? `${resolvedAssetRoot}/legacy-world.registry.json`);
  const sources = readdirSync(resolvedAssetRoot).filter((file) => file.endsWith('.chunk.json')).sort();
  const originalChunks = sources.map((file) => JSON.parse(readFileSync(resolve(resolvedAssetRoot, file), 'utf8')));
  // Source manifests stay intact and remain the lossless authoring record.
  // Only the generated runtime index applies independently transactional town
  // placement ownership; exact resource identities are still verified below.
  let subtreeIndex;
  if (spatialTownPartitions && townWalkSubtrees) {
    const indexPath = resolve(resolvedAssetRoot, 'town-walk-subtrees.index.json');
    if (existsSync(indexPath)) {
      subtreeIndex = JSON.parse(readFileSync(indexPath, 'utf8'));
      if (subtreeIndex.schemaVersion !== 1 || subtreeIndex.source?.path !== 'assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb') {
        throw Error('town-walk subtree index source contract mismatch');
      }
      const sourcePath = confinedFile(resolvedAssetRoot, 'glb/uw.town.town-street.original-town-walk.01.glb', 'town-walk source');
      const sourceHash = createHash('sha256').update(readFileSync(sourcePath)).digest('hex');
      if (sourceHash !== subtreeIndex.source.sha256) throw Error('town-walk subtree index is stale for authored source GLB');
      for (const part of subtreeIndex.parts ?? []) {
        const partPath = confinedFile(resolvedAssetRoot, part.uri, `town-walk subtree ${part.rootId}`);
        const bytes = readFileSync(partPath);
        if (bytes.byteLength !== part.bytes || createHash('sha256').update(bytes).digest('hex') !== part.sha256) {
          throw Error(`town-walk subtree shard integrity mismatch ${part.rootId}`);
        }
      }
    }
  }
  const chunks = spatialTownPartitions ? partitionTownSpatialChunks(originalChunks, { townWalkSubtrees: subtreeIndex }) : originalChunks;
  const registry = buildCompiledRegistry(chunks, {
    assetRoot: resolvedAssetRoot, publicRoot: resolvedPublicRoot,
    sidecarRoot: resolvedSidecarRoot, sidecarBaseUrl,
  });
  writeFileSync(resolvedOutput, JSON.stringify(registry, null, 2) + '\n');
  return { output: resolvedOutput, chunks: registry.chunks.length,
    assets: Object.keys(registry.sharedAssets).length,
    instances: registry.chunks.reduce((n, chunk) => n + chunk.instances.length, 0),
    domains: [...new Set(registry.chunks.map((c) => c.domainId))].sort() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = compileLegacyWorld({
    sidecarRoot: process.env.UW4_SIDECAR_ROOT,
    sidecarBaseUrl: process.env.UW4_SIDECAR_BASE_URL,
  });
  console.log(JSON.stringify(result));
}
