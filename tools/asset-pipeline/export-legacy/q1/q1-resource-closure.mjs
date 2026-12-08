import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const base = 'assets-source/world-v4/legacy';
const out = base + '/q1/q1-resource-closure.json';
const read = path => readFileSync(resolve(root, path));
const json = path => JSON.parse(read(path));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function resource(path, binary = false) {
  const bytes = read(path);
  // Git text is LF even when a Windows checkout uses CRLF.
  const canonical = binary ? bytes : Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n'));
  return { path, sha256: sha(canonical), bytes: canonical.length, encoding: binary ? 'binary' : 'utf8-lf' };
}

export function glbDocument(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  const end = 20 + bytes.readUInt32LE(12);
  assert(end <= bytes.length);
  const gltf = JSON.parse(bytes.toString('utf8', 20, end));
  assert.equal(gltf.asset.version, '2.0');
  assert(gltf.meshes?.length > 0);
  for (const buffer of gltf.buffers ?? []) {
    if (!buffer.uri) {
      assert(end + 8 <= bytes.length && bytes.readUInt32LE(end + 4) === 0x004e4942);
      const length = bytes.readUInt32LE(end);
      assert(end + 8 + length === bytes.length && length >= buffer.byteLength && length - buffer.byteLength < 4);
    }
  }
  return gltf;
}

function dependencyPath(directory, uri) {
  const path = posix.normalize(posix.join(directory, decodeURIComponent(uri)));
  assert(!uri.includes('\\') && !uri.startsWith('/') && !/^[a-z][a-z\d+.-]*:/i.test(uri));
  assert(path.startsWith(base + '/'), 'resource escapes legacy package: ' + path);
  return path;
}

function visual(lod) {
  const path = dependencyPath(base, lod.uri);
  const gltf = glbDocument(read(path));
  const uris = [...(gltf.buffers ?? []), ...(gltf.images ?? [])].map(x=>x.uri)
    .filter(uri=>uri && !uri.startsWith('data:'));
  return { level: lod.level, ...resource(path,true), meshes: gltf.meshes.length,
    dependencies: [...new Set(uris)].sort().map(uri=>resource(dependencyPath(posix.dirname(path), uri),true)) };
}

export function buildResourceClosure() {
  const indexPath = base + '/legacy-world.registry.json';
  const registry = json(indexPath);
  const assets = {};
  const domains = new Map();
  const chunks = registry.chunks.map(entry => {
    const chunkPath = base + '/' + entry.chunkId + '.chunk.json';
    const chunk = json(chunkPath);
    assert.equal(chunk.domainId, entry.domainId);
    assert.equal(chunk.chunkId, entry.chunkId);
    assert.deepEqual(chunk.assets.map(a=>a.assetId).sort(), [...entry.assetIds].sort());
    assert.deepEqual(chunk.instances, entry.instances);
    if (!domains.has(entry.domainId)) domains.set(entry.domainId, []);
    domains.get(entry.domainId).push(entry.chunkId);
    for (const asset of chunk.assets) {
      const compiled = registry.sharedAssets[asset.assetId];
      assert(compiled, 'asset missing from compiled registry: ' + asset.assetId);
      for (const key of ['revision','kind','source','anchors','dependencies']) assert.deepEqual(asset[key],compiled[key]);
      assert.deepEqual(asset.visual.lods.map(l=>[l.level,l.uri]),compiled.visual.lods.map(l=>[l.level,l.uri]));
      const previous = assets[asset.assetId];
      if (previous) continue;
      const source = resource(asset.source.path, asset.source.path.endsWith('.glb'));
      // Earlier Windows exporters hashed checkout bytes, including CRLF.
      const revision = asset.source.sourceRevision;
      let registeredEncoding = source.sha256.startsWith(revision) ? source.encoding : null;
      if (!registeredEncoding && source.encoding === 'utf8-lf') {
        const crlf = read(source.path).toString('utf8').replace(/\r?\n/g,'\r\n');
        if (sha(crlf).startsWith(revision)) registeredEncoding = 'utf8-crlf';
      }
      const lods = asset.visual.lods.map(visual);
      assert(lods.length && lods[0].sha256.startsWith(asset.revision), asset.assetId + ' LOD0 revision mismatch');
      const uri = asset.collision.uri;
      let collision = { status: 'unresolved', uri };
      if (!uri.startsWith('unresolved://')) {
        const path = dependencyPath(base, uri);
        const sidecar = json(path);
        assert.equal(sidecar.assetId, asset.assetId);
        collision = { status:'declared', ...resource(path), floors:sidecar.floors?.length ?? 0, colliders:sidecar.colliders?.length ?? 0 };
      }
      assert(['MIT','project-original'].includes(asset.source.licenseId), 'unreviewed license on '+asset.assetId);
      assets[asset.assetId] = { source, registeredSourceRevision:asset.source.sourceRevision,
        registeredEncoding, sourceRevisionMatches:registeredEncoding !== null, licenseId:asset.source.licenseId,
        revision:asset.revision, lods, collision, dependencies:asset.dependencies };
    }
    for (const item of chunk.instances) assert(entry.assetIds.includes(item.assetId), item.instanceId);
    return { chunkId:entry.chunkId, domainId:entry.domainId, manifest:resource(chunkPath), assetIds:entry.assetIds,
      instanceIds:chunk.instances.map(instance=>instance.instanceId) };
  });
  const done = new Set();
  function checkDependencies(id, visiting) {
    if (done.has(id)) return;
    assert(assets[id] && !visiting.has(id), 'missing or circular asset dependency: ' + id);
    visiting.add(id);
    for (const dep of assets[id].dependencies) checkDependencies(dep, visiting);
    visiting.delete(id);
    done.add(id);
  }
  for(const id of Object.keys(assets)) checkDependencies(id, new Set());
  assert.deepEqual(Object.keys(assets).sort(), Object.keys(registry.sharedAssets).sort());
  return { schemaVersion:1, candidateOnly:true, mountAllowed:false,
    sourceRegistry:resource(indexPath), repositoryLicense:resource('LICENSE'),
    domains:[...domains].sort(([a],[b])=>a.localeCompare(b)).map(([domainId,chunkIds])=>({ domainId,chunkIds })),
    chunks, assets };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = buildResourceClosure();
  writeFileSync(resolve(root, out), JSON.stringify(result,null,2)+'\n');
  console.log(result.domains.length + ' domains, ' + result.chunks.length + ' chunks, ' + Object.keys(result.assets).length + ' assets');
}
