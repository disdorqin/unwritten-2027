#!/usr/bin/env node
/**
 * B-owned legacy exporter adapter — M03.
 *
 * Calls a REAL legacy builder offline in Node and emits a deterministic GLB
 * plus a provisional sidecar manifest (schema-v1 DRAFT, A's core may revise).
 * Honest by construction:
 *   - visual mesh -> GLB (GLTFExporter)
 *   - colliders/floors/ramps/anchors -> sidecar, NEVER invented from the mesh
 *   - onBeforeCompile/ShaderMaterial/CanvasTexture/JS callbacks -> unresolved
 *
 * This is an ADAPTER, not A's core tool. It does not install anything, does
 * not touch the production source, and does not claim integration.
 *
 * Usage:
 *   node tools/asset-pipeline/export-legacy/b-legacy-export.mjs \
 *     --module ../tools/voxel-tavern/town-blockout/town-fill-north.ts \
 *     --export mountTownFillNorth --assetId uw.legacy.town.fill-north.v1 \
 *     --domain town --out .evidence/world-v4/legacy/export
 *
 * Note: FileReader shim is required for GLTFExporter binary path in Node.
 */
import { writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ARGS = process.argv.slice(2);
const arg = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? ARGS[i + 1] : d; };
const ROOT = process.cwd();

// --- minimal FileReader shim for GLTFExporter binary output in Node ---------
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    result = null; onloadend = null; onerror = null;
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((ab) => { this.result = ab; this.onloadend?.(); }).catch((e) => { this.onerror?.(e); });
    }
  };
}

const MODULE = arg('--module', '');
const EXPORT = arg('--export', '');
const ASSET_ID = arg('--assetId', '');
const DOMAIN = arg('--domain', 'town');
const OUT_DIR = resolve(ROOT, arg('--out', '.evidence/world-v4/legacy/export'));

if (!MODULE || !EXPORT || !ASSET_ID) {
  console.error('requires --module, --export, --assetId');
  process.exit(2);
}

const modPath = resolve(ROOT, MODULE);
if (!existsSync(modPath)) { console.error('module not found: ' + modPath); process.exit(2); }

const { Group, MeshLambertMaterial } = await import('three');
const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
// three.js ships a default no-op onBeforeCompile on every Material; compare
// against it so we only flag genuinely overridden shader callbacks.
const DEFAULT_ON_BEFORE_COMPILE = new MeshLambertMaterial().onBeforeCompile.toString();
const mod = await import(pathToFileURL(modPath).href);
if (typeof mod[EXPORT] !== 'function') {
  console.error(`export ${EXPORT} not a function in ${MODULE}; available: ${Object.keys(mod).slice(0, 20).join(',')}`);
  process.exit(2);
}

// --- call the real builder -------------------------------------------------
const owner = new Group();
let built;
try {
  // Mount builders take (owner, heightAt) or (scene, heightAt). A zero-height
  // sampler keeps this offline sample deterministic; real coordinate heights
  // are a dedicated follow-up, not silently invented here.
  built = mod[EXPORT](owner, () => 0);
} catch (e) {
  console.error('builder call failed: ' + (e instanceof Error ? e.message : String(e)));
  process.exit(3);
}

// --- inspect what the builder produced ------------------------------------
let meshes = 0, instanced = 0, skinned = 0, materials = new Set(), unresolved = [];
owner.traverse((node) => {
  if (node.isInstancedMesh) instanced++;
  else if (node.isSkinnedMesh) skinned++;
  else if (node.isMesh) meshes++;
  if (node.isMesh && node.material) {
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      materials.add(m.type);
      if (m.onBeforeCompile && m.onBeforeCompile !== undefined && m.onBeforeCompile.toString() !== DEFAULT_ON_BEFORE_COMPILE) unresolved.push('onBeforeCompile:' + (node.name || m.type));
      if (m.isShaderMaterial) unresolved.push('ShaderMaterial:' + (node.name || 'unnamed'));
      if (m.map?.isCanvasTexture) unresolved.push('CanvasTexture:' + (node.name || 'unnamed'));
    }
  }
});

let glb;
try {
  glb = await new GLTFExporter().parseAsync(owner, { binary: true, onlyVisible: false });
} catch (e) {
  console.error('GLB export failed: ' + (e instanceof Error ? e.message : String(e)));
  process.exit(4);
}

const hash = (b) => createHash('sha256').update(Buffer.from(b)).digest('hex');
mkdirSync(OUT_DIR, { recursive: true });
const glbPath = join(OUT_DIR, ASSET_ID.replace(/[^\w.-]/g, '_') + '.glb');
writeFileSync(glbPath, Buffer.from(glb));

const sidecar = {
  schemaVersion: 1,
  assetId: ASSET_ID,
  domainId: DOMAIN,
  revision: hash(glb).slice(0, 16),
  kind: instanced ? 'repeated-static' : skinned ? 'dynamic-animated' : 'fixed-static',
  source: { path: MODULE, export: EXPORT, sourceRevision: hash(modPath) },
  visual: { lods: [{ level: 0, uri: basename(glbPath) }], materialFamilies: [...materials], nodeCount: meshes + instanced + skinned },
  collision: { uri: null, supportRequired: null, note: 'NOT exported by this adapter: read canonical colliders/floors/ramps from A core, do not infer from mesh.' },
  anchors: [],
  unresolved: [...new Set(unresolved)],
  status: 'exported-provisional',
  live: 'UNVERIFIED',
  honestyNote: 'GLB carries visual mesh only. Collision/anchors/state/shader callbacks are NOT in GLB and must be supplied by A-contract sidecar before import.',
};
const sidePath = join(OUT_DIR, ASSET_ID.replace(/[^\w.-]/g, '_') + '.sidecar.json');
writeFileSync(sidePath, JSON.stringify(sidecar, null, 2) + '\n');

console.log(JSON.stringify({
  glb: glbPath, bytes: statSync(glbPath).size, sidecar: sidePath,
  nodes: { meshes, instanced, skinned }, materials: [...materials],
  unresolved, note: 'provisional; not imported, not mounted, live=UNVERIFIED',
}, null, 2));
