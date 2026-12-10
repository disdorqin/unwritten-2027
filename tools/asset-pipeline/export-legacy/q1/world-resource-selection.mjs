/** Q1 detached resource preparation. Does not index a Host or authorize entry.
 * Replays already-reviewed D06/D10 deltas without running evidence-writing tests. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exactPinnedJson } from '../../../../src/server/c-p01-pinned-json.mjs';
import { buildCompiledRegistry } from '../compile-legacy-world.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const B = 'assets-source/world-v4/review-d6-pre/';
const output = 'assets-source/world-v4/legacy/q1/world-resources/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const read = path => readFileSync(resolve(root, path));
const json = path => JSON.parse(read(path));
const textBytes = path => Buffer.from(read(path).toString('utf8').replaceAll('\r\n', '\n'));
const uriPath = uri => {
  assert(typeof uri === 'string' && !uri.includes('\\') && !uri.split('/').some(p => p === '..' || p === '.'), 'unsafe resource URI');
  if (uri.startsWith('/models/')) return 'public' + uri;
  assert(uri.startsWith('assets-source/world-v4/') || uri.startsWith('assets-source/goal-world/'), 'source resource outside approved family: ' + uri);
  return uri;
};
function resource(uri, kind, expected, runtime) {
  const path = uriPath(uri), raw = read(path);
  let bytes = raw, encoding = /\.json$/i.test(path) ? 'utf8-raw' : 'binary';
  if (runtime && sha(raw) !== runtime.sha256 && /\.json$/i.test(path)) { bytes = exactPinnedJson(raw,runtime.sha256,runtime.byteLength); encoding = bytes.equals(textBytes(path)) ? 'utf8-lf' : 'utf8-raw'; }
  assert(!bytes.subarray(0, 64).toString().startsWith('version https://git-lfs.github.com/spec/v1'), 'LFS object not hydrated: ' + path);
  if (expected) {
    let reference = /\.json$/i.test(path) ? exactPinnedJson(raw,expected.sha256,expected.bytes) : sha(raw) === expected.sha256 ? raw : /\.(json|md|txt)$/i.test(path) ? textBytes(path) : raw;
    // The frozen EZ-Tree notice pin used LF internally and CRLF only for
    // its final newline. Reconstruct and hash that exact representation;
    // this is an exact-byte proof, never a skipped license/hash check.
    if (path === 'assets-source/goal-world/alien-world/floating-garden/EZ-TREE-NOTICE.md' && sha(reference) !== expected.sha256 && reference.at(-1) === 10)
      reference = Buffer.concat([reference.subarray(0, -1), Buffer.from('\r\n')]);
    assert.equal(sha(reference), expected.sha256, 'resource pin mismatch: ' + path); assert.equal(reference.length, expected.bytes);
  }
  if (runtime) { assert.equal(sha(bytes), runtime.sha256, 'compiled resource stream mismatch: ' + path); assert.equal(bytes.length, runtime.byteLength); }
  return { uri, path, kind, sha256: sha(bytes), bytes: bytes.length, encoding,
    ...(expected && sha(raw) !== expected.sha256 ? { frozenSourcePin: { sha256: expected.sha256, bytes: expected.bytes, equivalence: 'identical UTF-8 after CRLF-to-LF normalization; runtime uses the independently pinned raw stream' } } : {}) };
}
const sourcePin = path => ({ path, sha256LF: sha(textBytes(path)) });
function expand(chunk, instance, asset) {
  const t = instance.transform, angle = 2 * Math.atan2(t.rotation[2], t.rotation[3]), c = Math.cos(angle), s = Math.sin(angle);
  for (const e of [asset.visual.bounds.min[0], asset.visual.bounds.max[0]])
    for (const n of [asset.visual.bounds.min[1], asset.visual.bounds.max[1]])
      for (const h of [asset.visual.bounds.min[2], asset.visual.bounds.max[2]]) {
        const p = [t.position[0] + c * e - s * n, t.position[1] + s * e + c * n, t.position[2] + h];
        for (let j = 0; j < 3; j++) { chunk.bounds.min[j] = Math.min(chunk.bounds.min[j], p[j]); chunk.bounds.max[j] = Math.max(chunk.bounds.max[j], p[j]); }
      }
}

export function reconstructStableD13() {
  const frozen = json(B + 'registry-candidate.json'), selected = structuredClone(frozen.registryPayload.chunks);
  assert(frozen.candidateOnly && frozen.mountAllowed === false);
  const variant = json('assets-source/world-v4/sky/d04-academy-leaves/variant.json'), replacement = json(variant.replacement);
  const academy = selected.find(c => c.chunkId === replacement.chunkId); assert(academy);
  for (const a of variant.assets) {
    const definition = replacement.assets.find(x => x.assetId === a.assetId), original = replacement.instances.find(x => x.assetId === a.assetId);
    assert(definition && original);
    const { stateBinding: _binding, ...closed } = original;
    const instance = { ...closed, transform: { ...original.transform, rotation: [0, 0, 1, 6.123233995736766e-17] } };
    if (a.source.side === 'jamb') { academy.assets.push(definition); academy.instances.push(instance); }
    else {
      const j = academy.assets.findIndex(x => x.assetId === 'uw.sky.academy.door-' + a.source.side);
      const k = academy.instances.findIndex(x => x.instanceId === instance.instanceId); assert(j >= 0 && k >= 0);
      academy.assets[j] = definition; academy.instances[k] = instance;
    }
  }
  const delta = json(B + 'd13-stable-selection-delta.json'), station = json(B + 'd10-stable-station-base.json');
  const definitions = new Map([...Object.values(frozen.assetDefinitions), ...delta.changed.map(x => x.definition)].map(a => [a.assetId, a]));
  const originalCap = selected.find(c => c.instances.some(i => i.instanceId === 'r4-canonical-cap')); assert(originalCap);
  for (const change of station.changes) {
    const chunk = selected.find(c => c.instances.some(i => i.instanceId === change.id));
    if (change.action === 'remove-only-in-approved-atomic-variant') {
      assert(chunk); chunk.instances = chunk.instances.filter(i => i.instanceId !== change.id); continue;
    }
    const owner = chunk ?? (change.id.startsWith('df2-') || change.id === 'd07-joint-hinge-mount' ? originalCap : selected.find(c => c.instances.some(i => i.instanceId === change.id.replace('-d09-hinge-mount', '-cabin-17'))));
    assert(owner, change.id);
    const asset = definitions.get(change.assetId); assert(asset, change.assetId);
    if (!owner.assets.some(a => a.assetId === asset.assetId)) owner.assets.push(structuredClone(asset));
    let instance = owner.instances.find(i => i.instanceId === change.id);
    if (change.action === 'add') { assert(!instance); instance = { instanceId: change.id, assetId: asset.assetId, chunkId: owner.chunkId, domainId: owner.domainId, transform: change.transform }; owner.instances.push(instance); }
    else { assert(instance); instance.assetId = asset.assetId; instance.transform = change.transform; }
    expand(owner, instance, asset);
  }
  for (const chunk of selected.filter(c => ['candidate-weiyang-service', 'candidate-weiyang-tremor'].includes(c.domainId))) {
    const used = new Set(chunk.instances.map(i => i.assetId));
    chunk.assets = chunk.assets.filter(a => used.has(a.assetId) || chunk.assets.some(x => used.has(x.assetId) && x.dependencies?.includes(a.assetId)));
  }
  const base = json(B + 'd13-stable-selection-base.json');
  assert.equal(digest(selected), base.selectionDigest, 'D13 reconstructed selection must exactly match the frozen reviewed selection');
  assert.equal(selected.length, 704); assert.equal(selected.reduce((n, c) => n + c.instances.length, 0), 2537);
  return selected;
}

let familyCache;
export function loadWorldFamilies() {
  if (familyCache) return familyCache;
  const underground = json('public/models/world-v4/underground/runtime/c-full-closed-r2.registry.json');
  assert.equal(underground.chunks.length, 94);
  const selected = reconstructStableD13();
  const d13 = buildCompiledRegistry(selected, { assetRoot: root, publicRoot: resolve(root, 'public/models'), sidecarRoot: root,
    sidecarBaseUrl: '/q1-world-source', includeCollisionIntegrity: true });
  familyCache = { underground94: underground, d13 };
  return familyCache;
}

/** Explicit exact chunk/domain scope, suitable for DomainLoader.index then
 * stageWorkset by the owning C/D Host. No default full-world workset. */
export function selectWorldResourceScope({ family, chunkIds, domainId, visualTier } = {}) {
  assert(['underground94', 'd13'].includes(family), 'unknown resource family');
  const families = loadWorldFamilies(), original = families[family];
  assert(original, 'unknown resource family');
  assert((Array.isArray(chunkIds) && chunkIds.length > 0) !== (typeof domainId === 'string'), 'supply exactly one nonempty chunk list or one domain');
  const alternatives = family === 'd13' ? json(B + 'd13-stable-selection-parents.json') : [];
  const domainChunks = original.chunks.filter(c => c.domainId === domainId);
  const domainAlternatives = alternatives.filter(a => domainChunks.some(c => c.chunkId === a.parent));
  if (domainId && domainAlternatives.length) assert(['near', 'far'].includes(visualTier), 'parent/child domain requires explicit visualTier');
  const ids = chunkIds ?? domainChunks.filter(c => !domainAlternatives.length || (visualTier === 'far' ? domainAlternatives.some(a => a.parent === c.chunkId) : !domainAlternatives.some(a => a.parent === c.chunkId))).map(c => c.chunkId);
  assert(ids.length && new Set(ids).size === ids.length, 'empty or duplicate scope');
  const chunks = original.chunks.filter(c => ids.includes(c.chunkId));
  assert.equal(chunks.length, ids.length, 'foreign chunk in scope');
  for (const alternative of alternatives) assert(!(ids.includes(alternative.parent) && alternative.children.some(id => ids.includes(id))), 'parent and child visual scopes are mutually exclusive');
  const assets = new Set(chunks.flatMap(c => c.assetIds));
  const include = id => { const a = original.sharedAssets[id]; assert(a, id); for (const dep of a.dependencies ?? []) if (!assets.has(dep)) { assets.add(dep); include(dep); } };
  for (const id of assets) include(id);
  const registry = { ...original, chunks: structuredClone(chunks), sharedAssets: Object.fromEntries([...assets].sort().map(id => [id, structuredClone(original.sharedAssets[id])])),
    sharedAssetDigests: Object.fromEntries([...assets].sort().map(id => [id, original.sharedAssetDigests[id]])) };
  const resources = new Map(), visualDependencies = new Map(), sourceFiles = new Map(), referencedNotices = new Map();
  const frozen = family === 'd13' ? json(B + 'registry-candidate.json') : null;
  const closure = family === 'underground94' ? json('public/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json') : null;
  const known = new Map(closure?.resources.map(r => [r.uri, r]) ?? []);
  const add = (uri, kind, runtime) => { const row = resource(uri, kind, known.get(uri) ?? frozen?.resourceIndex[uri], runtime), old = resources.get(uri); assert(!old || old.kind === kind); resources.set(uri, row); if (kind === 'S') sourceFiles.set((registry.sidecarBaseUrl ?? '') + '/' + uri.replace(/^\//, ''), { path: row.path, encoding: row.encoding }); return row; };
  const glbDependencies = uri => {
    const bytes = read(uriPath(uri));
    assert.equal(bytes.readUInt32LE(0), 0x46546c67, 'real GLB required: ' + uri);
    const length = bytes.readUInt32LE(12), body = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
    const base = uri.slice(0, uri.lastIndexOf('/') + 1);
    return [...(body.images ?? []), ...(body.buffers ?? [])].filter(x => x.uri && !x.uri.startsWith('data:')).map(x => new URL(x.uri, 'https://asset.invalid' + base).pathname);
  };
  const addReference = uri => {
    if (resources.has(uri)) return;
    if (/\.(md|txt)$/i.test(uri)) { referencedNotices.set(uri, resource(uri, 'notice', frozen?.resourceIndex[uri])); return; }
    const kind = /\.(glb|png|jpg|jpeg|webp)$/i.test(uri) ? 'V' : 'S';
    add(uri, kind);
    for (const dep of frozen?.resourceIndex[uri]?.externalDependencies ?? []) addReference(typeof dep === 'string' ? dep : dep.uri);
  };
  for (const asset of Object.values(registry.sharedAssets)) {
    const s = add(asset.collision.uri, 'S', asset.collision);
    assert.equal(s.sha256, asset.collision.sha256, 'compiled collision bytes must equal the stream supplied to its loader');
    assert.equal(s.bytes, asset.collision.byteLength);
    for (const lod of asset.visual.lods) {
      const v = add(lod.uri, 'V', lod); assert.equal(v.sha256, lod.sha256, 'visual pin mismatch: ' + lod.uri); assert.equal(v.bytes, lod.byteLength);
      const deps = glbDependencies(lod.uri).map(uri => add(uri, 'V'));
      visualDependencies.set(lod.uri, [v, ...deps].map(({ uri, sha256, bytes }) => ({ uri, sha256, bytes })));
    }
    for (const uri of frozen?.sidecarIndex[asset.assetId]?.sourceReferences ?? [])
      if (typeof uri === 'string' && (uri.startsWith('/models/') || frozen?.resourceIndex[uri])) addReference(uri);
  }
  const instanceIds = new Set(chunks.flatMap(c => c.instances.map(i => i.instanceId)));
  const dynamic = family === 'd13' ? [0, 1, 2, 3].flatMap(i => json(B + 'd13-stable-selection-dynamic-' + i + '.json')).filter(r => instanceIds.has(r.instanceId)) : [];
  assert(dynamic.every(d => d.enabled === false && d.approvedBinding === null));
  // Underground room/portal/door semantics are real C sources, not inferred.
  // They are carried per explicit scope so C can compile a real partition and
  // D can bind the original 25 door leaves without a second authority.
  const undergroundRuntime = 'public/models/world-v4/underground/runtime/';
  const partitionPath = undergroundRuntime + 'c-full-closed-r2.partition-v3.json';
  const doorPath = undergroundRuntime + 'c-full-closed-r2.door-states.json';
  const partition = family === 'underground94' ? json(partitionPath) : null;
  const doors = family === 'underground94' ? json(doorPath) : null;
  const scopeDomains = [...new Set(chunks.map(c => c.domainId))];
  const rooms = partition ? partition.rooms.filter(r => scopeDomains.includes(r.domainId)) : chunks.flatMap(c => c.rooms ?? []);
  const portals = partition ? partition.portals
    .filter(p => scopeDomains.includes(p.a.domainId) || scopeDomains.includes(p.b.domainId))
    .map(p => ({ ...p, crossDomain: p.a.domainId !== p.b.domainId })) : chunks.flatMap(c => c.portals ?? []);
  const doorRows = doors ? doors.rows.filter(r => scopeDomains.includes(r.domainId)) : [];
  // Landing rows and the ship room-streaming candidate are surfaced as data
  // only. They require no new resource pool: their GLBs are already selected.
  const landings = family === 'd13' ? json(B + 'd13-stable-selection-landings.json').filter(r => scopeDomains.includes(r.candidateDomain)) : [];
  const streamingSource = family === 'd13' && scopeDomains.some(d => d.startsWith('candidate-weiyang')) ? json(B + 'room-streaming-candidate.json') : null;
  const stationStreaming = streamingSource ? {
    candidateOnly: true, mountAllowed: false, groupCount: streamingSource.groupCount,
    groups: Object.values(streamingSource.groups).map(g => ({ id: g.id, deck: g.P ?? null, instances: g.instances?.length ?? 0, mountAllowed: g.mountAllowed === true, nearBudgetBytes: g.nearBudget?.glbBytes ?? null, resourceUris: g.nearBudget?.resourceUris?.length ?? 0 })),
    ships: Object.keys(streamingSource.ships ?? {}), sharedInteriorUris: streamingSource.sharedInteriorUris ?? [],
    rules: streamingSource.rules ?? [], partitionedInstances: streamingSource.partitionedInstances?.length ?? 0,
  } : null;
  const undergroundEntryReturn = family === 'underground94' && scopeDomains.includes('underground/mine') ? [
    { kind: 'original-entry', domainId: 'underground/mine', position: closure.originalEntry, source: sourcePin('public/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json') },
    { kind: 'original-return-authority', domainId: 'underground/mine', path: closure.originalReturnAuthority, source: sourcePin(closure.originalReturnAuthority) },
  ] : [];
  const sources = family === 'd13' ? [B + 'd13-stable-selection-base.json', B + 'd13-stable-selection-delta.json', B + 'd10-stable-station-base.json', B + 'activities-candidate.json', B + 'd10-stable-station-groups.json', B + 'd10-stable-station-portals.json', B + 'd13-stable-selection-landings.json'] : ['public/models/world-v4/underground/runtime/c-full-closed-r2.envelope.json', 'public/models/world-v4/underground/runtime/c-full-closed-r2.registry.json', partitionPath, doorPath];
  return { envelope: { schemaVersion: 1, selectionId: 'q1-world-' + family + '-' + digest(ids).slice(0, 16),
    scope: 'explicit-detached-resource-preparation', candidateOnly: true, authority: 'none', entryAllowed: false, openApertures: false,
    family, visualTier: visualTier ?? null, parentAlternatives: alternatives.filter(a => ids.includes(a.parent) || a.children.some(id => ids.includes(id))),
    chunkIds: chunks.map(c => c.chunkId), domains: [...new Set(chunks.map(c => c.domainId))],
    counts: { chunks: chunks.length, instances: chunks.reduce((n, c) => n + c.instances.length, 0), assets: assets.size, resources: resources.size, rooms: rooms.length, portals: portals.length, doors: doorRows.length, landings: landings.length, streamingGroups: stationStreaming?.groupCount ?? 0 },
    resources: [...resources.values()].sort((a, b) => a.uri.localeCompare(b.uri)), semanticSources: sources.map(sourcePin),
    assetLicenses: Object.fromEntries(Object.values(registry.sharedAssets).map(a => [a.assetId, a.source])),
    licenseNotices: family === 'd13' ? [...Object.keys(json(B + 'd13-stable-selection-base.json').licenseNotices).map(sourcePin), ...referencedNotices.values()] :
      [{ path: 'assets-source/world-v4/underground/C-长期施工状态.md', role: 'source-license-ledger; asset definitions retain exact per-asset source/recipe/CC0/MIT attribution' }, sourcePin('LICENSE')],
    dynamic, rooms, portals, doors: doorRows, landings, stationStreaming,
    stationRooms: family === 'd13' ? Object.fromEntries(Object.entries(json(B + 'd10-stable-station-groups.json')).map(([id, group]) => [id, { ...group, instances: group.instances.filter(id => instanceIds.has(id)) }]).filter(([, group]) => group.instances.length)) : {},
    stationPortals: family === 'd13' && chunks.some(c => c.domainId.startsWith('candidate-weiyang')) ? json(B + 'd10-stable-station-portals.json') : [],
    entryReturnSources: family === 'd13' ? [sourcePin(B + 'r6-first-piece-admission.json'), sourcePin(B + 'r6-old-return-receipt.json'),
      ...['interceptor', 'escort', 'expedition', 'transport-engineering'].map(id => sourcePin(B + 'd10-stable-station-' + id + '.json'))] : undergroundEntryReturn,
    remaining: ['C exact S/provider acceptance for this explicit scope', 'D actual source lease, legal entry/return and authoritative dynamic state', 'same-host real traversal and retirement'],
  }, registry, sourceFiles, visualDependencies };
}

/** Serve only explicitly selected resource bytes, retaining each source's
 * verified line-ending stream. Missing/foreign URIs never become arbitrary reads. */
export function readScopedResource(prepared, uri) {
  const row = prepared.envelope.resources.find(row => row.uri === uri);
  assert(row, 'resource outside explicit scope');
  const raw=read(row.path);
  const bytes = /\.json$/i.test(row.path) ? exactPinnedJson(raw,row.sha256,row.bytes) : row.encoding === 'utf8-lf' ? textBytes(row.path) : raw;
  assert.equal(bytes.length, row.bytes); assert.equal(sha(bytes), row.sha256, 'selected resource changed since preparation');
  return bytes;
}

export function buildWorldResourcePackages() {
  const families = loadWorldFamilies(), results = [];
  const parents = json(B + 'd13-stable-selection-parents.json');
  for (const [family, registry] of Object.entries(families)) for (const domainId of [...new Set(registry.chunks.map(c => c.domainId))].sort()) {
    const exclusive = family === 'd13' && registry.chunks.some(c => c.domainId === domainId && parents.some(a => a.parent === c.chunkId));
    for (const visualTier of exclusive ? ['near', 'far'] : [undefined]) results.push(selectWorldResourceScope({ family, domainId, visualTier }));
  }
  return results;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const packages = buildWorldResourcePackages(), index = [];
  for (const { envelope, registry, visualDependencies } of packages) {
    const name = envelope.family + '-' + envelope.domains[0].replaceAll('/', '-') + (envelope.visualTier ? '-' + envelope.visualTier : '');
    const registryPath = output + name + '.registry.json', envelopePath = output + name + '.scope.json';
    const contents = new Map([[registryPath, JSON.stringify(registry) + '\n'], [envelopePath, JSON.stringify({ ...envelope, registryPath,
      registrySha256LF: sha(JSON.stringify(registry) + '\n'), visualDependencies: [...visualDependencies] }, null, 2) + '\n']]);
    for (const [path, text] of contents) if (process.argv.includes('--write')) { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), text); } else assert.equal(textBytes(path).toString(), text, 'scope needs reviewed regeneration: ' + path);
    index.push({ family: envelope.family, domainId: envelope.domains[0], visualTier: envelope.visualTier, envelopePath, envelopeSha256LF: sha(contents.get(envelopePath)), ...envelope.counts });
  }
  const text = JSON.stringify({ schemaVersion: 1, authority: 'none', entryAllowed: false, scope: 'explicit-detached-resource-preparation', scopes: index }, null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(resolve(root, output + 'index.json'), text); else assert.equal(textBytes(output + 'index.json').toString(), text);
  console.log(JSON.stringify({ scopes: index.length, chunks: index.reduce((n, x) => n + x.chunks, 0) }));
}
