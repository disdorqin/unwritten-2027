#!/usr/bin/env node
/**
 * B-owned shared core for legacy -> world-v4 schema v1 export (M03/G0).
 *
 * Contract source (READ ONLY, single-writer A):
 *   origin/v4-engine@48394dc6  src/shared/world-v4/{schema,coordinates,validate}.ts
 *
 * Honesty rules enforced here:
 *  - GLB carries VISUAL MESH ONLY. No authority/state/collision is inferred from it.
 *  - collision is emitted only when the REAL builder explicitly exposes floors/colliders
 *    (e.g. group.userData); otherwise a clearly-marked unresolved:// URI is used.
 *  - anchors are emitted only when explicitly declared by the builder/spec.
 *  - zero-height fallback is recorded in diagnostics; real terrain grid is used by default.
 *  - no timestamps, absolute paths or random ids -> byte-deterministic output.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

// GLTFExporter's binary path uses FileReader, absent in Node.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    result = null; onloadend = null; onerror = null;
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((ab) => { this.result = ab; this.onloadend?.(); })
        .catch((e) => { this.onerror?.(e); });
    }
  };
}

const { Group, Vector3, Box3, MeshLambertMaterial } = await import('three');
const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
// three.js puts a default no-op onBeforeCompile on every material; compare to it
// so a genuinely overridden shader callback is the only thing flagged.
const DEFAULT_ON_BEFORE_COMPILE = new MeshLambertMaterial().onBeforeCompile.toString();

export const SCHEMA_VERSION = 1;
export const ROOT = process.cwd();

export function sha256(data) {
  return createHash('sha256').update(Buffer.isBuffer(data) ? data : Buffer.from(data)).digest('hex');
}

/** Identical cleanup to A's makeAssetId (src/shared/world-v4/coordinates.ts). */
export function makeAssetId(domain, chunk, semantic, ordinal = 1) {
  const clean = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  return `uw.${clean(domain)}.${clean(chunk)}.${clean(semantic)}.${String(ordinal).padStart(2, '0')}`;
}

/** Render space X=E,Y=H,Z=-N -> authoritative E/N/H metres. */
export const toENH = (v) => [v.x, -v.z, v.y];
export function toENHBounds(box) {
  return {
    min: [box.min.x, -box.max.z, box.min.y],
    max: [box.max.x, -box.min.z, box.max.y],
  };
}
function unionBounds(a, b) {
  return {
    min: a.min.map((v, i) => Math.min(v, b.min[i])),
    max: a.max.map((v, i) => Math.max(v, b.max[i])),
  };
}

let cachedGrid;
let cachedIce;
async function heightSampler(mode) {
  if (mode === 'zero') return { fn: () => 0, mode: 'zero-stub', warning: 'heightAt=0 stub; terrain elevation not applied' };
  if (mode === 'ice') {
    if (!cachedIce) {
      const shared = await import(pathToFileURL(resolve(ROOT, 'src/shared/mirror-lake.ts')).href);
      cachedIce = shared.isMirrorLakeIce;
      if (!cachedGrid) {
        const terrainPath = resolve(ROOT, 'tools/voxel-tavern/town-blockout/terrain.ts');
        cachedGrid = (await import(pathToFileURL(terrainPath).href)).createTerrainGrid();
      }
    }
    return {
      // Same sampler as viewer.ts:1698 — height only on strict walkable ice.
      fn: (east, north) => cachedIce(east, north) ? cachedGrid.heightAt(east, north) : undefined,
      mode: 'real-ice-filter',
      warning: null,
    };
  }
  if (!cachedGrid) {
    const terrainPath = resolve(ROOT, 'tools/voxel-tavern/town-blockout/terrain.ts');
    const mod = await import(pathToFileURL(terrainPath).href);
    // Same default relief as the shipped town grid (viewer.ts:270 with no preload samples).
    cachedGrid = mod.createTerrainGrid();
  }
  return {
    fn: (east, north) => cachedGrid.heightAt(east, north),
    mode: 'real-terrain-grid',
    warning: null,
  };
}

/**
 * Call the REAL legacy builder. Strategy:
 *   'factory' -> fn() and attach returned Object3D
 *   'mount'   -> fn(owner, heightAt)  (owner is a fresh Group)
 *   'install' -> fn(owner, heightAt) but object is returned as plain controller:
 *                attach controller.group when present, keep controller for anchors.
 */
export async function invokeBuilder(spec) {
  const modPath = resolve(ROOT, spec.module);
  if (!existsSync(modPath)) throw new Error(`module not found: ${spec.module}`);
  const mod = await import(pathToFileURL(modPath).href);
  const fn = mod[spec.export];
  if (typeof fn !== 'function') throw new Error(`export ${spec.export} is not a function`);

  const height = await heightSampler(spec.heightAt ?? 'real');
  const owner = new Group();
  owner.name = spec.semantic;
  const call = spec.call ?? 'mount';
  let returned;
  if (call === 'factory') returned = fn();
  else if (call === 'install-height') returned = fn(height.fn);
  else if (call === 'mount-single') returned = fn(owner);
  else returned = fn(owner, height.fn);

  if (returned && returned.isObject3D && returned !== owner && !returned.parent) owner.add(returned);
  let controller = null;
  if (returned && !returned.isObject3D && typeof returned === 'object') {
    controller = returned;
    if (returned.group?.isObject3D && !returned.group.parent) owner.add(returned.group);
  }
  owner.updateMatrixWorld(true);
  return { owner, controller, modPath, height };
}

/** Inspect the built object without modifying it. */
export function inspect(owner) {
  const stats = { meshes: 0, instanced: 0, skinned: 0, points: 0, lines: 0, materials: new Set() };
  const unresolved = [];
  owner.traverse((node) => {
    if (node.isInstancedMesh) stats.instanced++;
    else if (node.isSkinnedMesh) stats.skinned++;
    else if (node.isMesh) stats.meshes++;
    else if (node.isPoints) stats.points++;
    else if (node.isLine) stats.lines++;
    if (node.isMesh && node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        stats.materials.add(m.type);
        if (m.isShaderMaterial) unresolved.push(`ShaderMaterial:${node.name || m.type}`);
        if (m.map?.isCanvasTexture) unresolved.push(`CanvasTexture:${node.name || 'unnamed'}`);
        if (m.onBeforeCompile && m.onBeforeCompile.toString() !== DEFAULT_ON_BEFORE_COMPILE) {
          unresolved.push(`onBeforeCompile:${node.name || m.type}`);
        }
      }
    }
  });
  if (stats.skinned) unresolved.push(`skinned-animation-not-exported:${stats.skinned}`);
  return { stats, unresolved: [...new Set(unresolved)] };
}

/**
 * Headless fallback: GLTFExporter needs document/OffscreenCanvas to rasterize
 * CanvasTexture. In Node we keep the REAL geometry and base colours, but must
 * drop texture maps. The count is reported; nothing is silently faked.
 */
function stripTextureMapsForHeadless(owner) {
  let dropped = 0;
  const mapKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap',
    'alphaMap', 'aoMap', 'bumpMap', 'envMap', 'lightMap', 'displacementMap'];
  const clone = (mat) => {
    if (!mat || typeof mat.clone !== 'function') return mat;
    const copy = mat.clone();
    let changed = false;
    for (const key of mapKeys) {
      if (copy[key]) { copy[key] = null; changed++; }
    }
    dropped += changed;
    return changed ? copy : mat;
  };
  owner.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    node.material = Array.isArray(node.material)
      ? node.material.map(clone)
      : clone(node.material);
  });
  return dropped;
}

/** Only explicit builder-provided collision is emitted. Never inferred from a mesh. */
export function extractExplicitCollision(owner, controller, assetId) {
  const sources = [owner.userData, controller?.group?.userData];
  const floors = sources.flatMap((ud) => Array.isArray(ud?.floors) ? ud.floors : []);
  const colliders = sources.flatMap((ud) => Array.isArray(ud?.colliders) ? ud.colliders : []);
  if (!floors.length && !colliders.length) return null;
  return {
    schemaVersion: SCHEMA_VERSION,
    assetId,
    source: 'real-builder-userData',
    note: 'Explicit floors/colliders from legacy builder. No mesh-derived inference.',
    floors,
    colliders,
  };
}

/** Only explicit anchors (controller field or userData.anchorId) are emitted. */
export function extractAnchors(owner, controller, spec) {
  const anchors = [];
  const push = (id, p) => {
    if (!p) return;
    const position = Array.isArray(p)
      ? p.slice(0, 3)
      : Number.isFinite(p.east) && Number.isFinite(p.north)
        ? [p.east, p.north, p.height ?? 0]
        : Number.isFinite(p.x) && Number.isFinite(p.z)
          ? [p.x, p.z, p.y ?? 0]
          : null;
    if (position && position.every(Number.isFinite)) anchors.push({ id, position });
  };
  for (const key of spec.anchorKeys ?? []) {
    if (controller && controller[key]) push(key, controller[key]);
  }
  owner.traverse((node) => {
    const ud = node.userData ?? {};
    if (ud.anchorId && ud.anchorPosition) push(String(ud.anchorId), ud.anchorPosition);
  });
  return anchors.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Export one real legacy asset into a schema-v1 AssetDefinition + InstanceRecord.
 * Geometry is re-centred locally; the original world position becomes the instance
 * transform (E/N/H). Nothing is mounted into the live 3.x world by this adapter.
 */
export async function exportOne(spec, outDir) {
  const { owner, controller, modPath, height } = await invokeBuilder(spec);
  const before = inspect(owner);
  const box = new Box3().setFromObject(owner);
  if (box.isEmpty()) throw new Error('builder produced no geometry');

  const center = box.getCenter(new Vector3());
  const worldBounds = toENHBounds(box);
  owner.position.x -= center.x;
  owner.position.y -= center.y;
  owner.position.z -= center.z;
  owner.updateMatrixWorld(true);
  const localBounds = toENHBounds(new Box3().setFromObject(owner));

  // Extract authoritative-ish data BEFORE scrubbing. GLTFExporter serialises
  // userData into extras; nested Object3D carries a RANDOM uuid which breaks
  // byte determinism and would put state/collision in the visual file.
  const assetId = makeAssetId(spec.domainId, spec.chunkId, spec.semantic, spec.ordinal ?? 1);
  const collisionRaw = extractExplicitCollision(owner, controller, assetId);
  const anchors = extractAnchors(owner, controller, spec);
  owner.traverse((node) => { node.userData = {}; });

  let glb;
  let droppedTextures = 0;
  try {
    glb = await new GLTFExporter().parseAsync(owner, { binary: true, onlyVisible: false });
  } catch (e) {
    const msg = String(e);
    if (!/document is not defined|OffscreenCanvas/.test(msg)) throw e;
    droppedTextures = stripTextureMapsForHeadless(owner);
    glb = await new GLTFExporter().parseAsync(owner, { binary: true, onlyVisible: false });
  }
  const glbBytes = Buffer.from(glb);
  if (glbBytes.subarray(0, 4).toString('ascii') !== 'glTF') throw new Error('exported file is not a GLB');

  const glbDir = join(outDir, 'glb');
  mkdirSync(glbDir, { recursive: true });
  const glbName = `${assetId}.glb`;
  writeFileSync(join(glbDir, glbName), glbBytes);

  let collisionUri;
  if (collisionRaw) {
    const colDir = join(outDir, 'collision');
    mkdirSync(colDir, { recursive: true });
    collisionUri = `collision/${assetId}.collision.json`;
    writeFileSync(join(outDir, collisionUri), JSON.stringify(collisionRaw, null, 2) + '\n');
  } else {
    collisionUri = `unresolved://legacy-collision/${assetId}`;
  }

  const kind = before.stats.skinned
    ? 'dynamic-interactive'
    : before.stats.instanced ? 'repeated-static' : 'fixed-static';
  const materialFamily = [...before.stats.materials].sort().join('+') || 'legacy-unknown';
  const warnings = [...before.unresolved];
  if (droppedTextures) {
    warnings.push(`headless-export: ${droppedTextures} texture map(s) dropped (no canvas in Node); real geometry and base colours preserved`);
  }
  if (spec.note) warnings.push(`spec note: ${spec.note}`);
  if (height.mode === 'zero-stub') warnings.push(height.warning);
  if (!collisionRaw) warnings.push('collision not supplied by builder; unresolved URI (not inferred from mesh)');

  const asset = {
    schemaVersion: SCHEMA_VERSION,
    assetId,
    owner: 'B/legacy-migration',
    revision: sha256(glbBytes).slice(0, 16),
    kind,
    source: {
      path: relative(ROOT, modPath).replace(/\\/g, '/'),
      licenseId: spec.licenseId ?? 'MIT',
      sourceRevision: sha256(readFileSync(modPath)).slice(0, 16),
    },
    visual: {
      lods: [{ level: 0, uri: `glb/${glbName}` }],
      materialFamily,
      bounds: localBounds,
    },
    collision: { uri: collisionUri, supportRequired: true },
    anchors,
    dependencies: [],
  };
  const instance = {
    instanceId: `${assetId}.i01`,
    assetId,
    domainId: spec.domainId,
    chunkId: spec.chunkId,
    transform: {
      position: [center.x, -center.z, center.y],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
  };

  return {
    asset,
    instance,
    worldBounds,
    diagnostics: {
      assetId,
      module: spec.module,
      export: spec.export,
      heightAt: height.mode,
      glbBytes: glbBytes.length,
      nodes: {
        meshes: before.stats.meshes,
        instanced: before.stats.instanced,
        skinned: before.stats.skinned,
        points: before.stats.points,
        lines: before.stats.lines,
      },
      materialFamily,
      collisionSource: collisionRaw ? 'builder-userData' : 'UNRESOLVED',
      anchors: asset.anchors.length,
      warnings,
      live: 'UNVERIFIED',
    },
  };
}

/** Group results into deterministic chunk manifests for A's CLI (--source legacy). */
export function writeChunks(results, outDir) {
  const groups = new Map();
  for (const r of results) {
    const key = `${r.instance.domainId}::${r.instance.chunkId}`;
    if (!groups.has(key)) groups.set(key, { domainId: r.instance.domainId, chunkId: r.instance.chunkId, rows: [] });
    groups.get(key).rows.push(r);
  }
  const written = [];
  for (const { domainId, chunkId, rows } of groups.values()) {
    let bounds = rows[0].worldBounds;
    for (const r of rows.slice(1)) bounds = unionBounds(bounds, r.worldBounds);
    // Merge with any previously written chunk so successive waves accumulate
    // instead of overwriting. New results win on assetId/instanceId, but never
    // silently drop assets whose GLB already exists on disk.
    const path = join(outDir, `${chunkId}.chunk.json`);
    let prevAssets = [];
    let prevInstances = [];
    if (existsSync(path)) {
      try {
        const prev = JSON.parse(readFileSync(path, 'utf8'));
        if (prev.domainId === domainId) {
          prevAssets = Array.isArray(prev.assets) ? prev.assets : [];
          prevInstances = Array.isArray(prev.instances) ? prev.instances : [];
          if (prev.bounds) bounds = unionBounds(bounds, prev.bounds);
        }
      } catch { /* malformed prior manifest: rebuild from current rows only */ }
    }
    // Reject any asset with non-finite bounds (NaN geometry from a wrong call
    // signature must never survive a merge). Drop its instances too.
    const finiteBounds = (b) => b && Array.isArray(b.min) && Array.isArray(b.max)
      && [...b.min, ...b.max].every((v) => typeof v === 'number' && Number.isFinite(v));
    const validPrevAssets = prevAssets.filter((a) => finiteBounds(a?.visual?.bounds));
    const badPrevIds = new Set(prevAssets.filter((a) => !finiteBounds(a?.visual?.bounds)).map((a) => a.assetId));
    const newAssetIds = new Set(rows.map((r) => r.asset.assetId));
    const mergedAssets = [
      ...validPrevAssets.filter((a) => !newAssetIds.has(a.assetId)),
      ...rows.map((r) => r.asset),
    ].sort((a, b) => a.assetId.localeCompare(b.assetId));
    const newInstIds = new Set(rows.map((r) => r.instance.instanceId));
    const mergedInstances = [
      ...prevInstances.filter((i) => !newInstIds.has(i.instanceId) && !badPrevIds.has(i.assetId)),
      ...rows.map((r) => r.instance),
    ].sort((a, b) => a.instanceId.localeCompare(b.instanceId));
    const chunk = {
      schemaVersion: SCHEMA_VERSION,
      chunkId,
      domainId,
      bounds,
      assets: mergedAssets,
      instances: mergedInstances,
    };
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(chunk, null, 2) + '\n');
    written.push({ path: relative(ROOT, path), domainId, assets: chunk.assets.length, instances: chunk.instances.length });
  }
  return written;
}
