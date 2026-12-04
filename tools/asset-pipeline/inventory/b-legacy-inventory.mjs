#!/usr/bin/env node
/**
 * B-owned legacy inventory adapter — M01 / P0-R06.
 *
 * Scope: read-only static analysis of the frozen legacy 3.x world source.
 * It does NOT mutate sources, does NOT install anything, and does NOT claim
 * "100% migrated". It produces an evidence ledger with honest status fields:
 *
 *   sourceRevision | modelSource | renderMount | collision | entryReturn |
 *   authority | live | status
 *
 * "imported" is deliberately NOT treated as "mounted", and "mounted" is not
 * treated as "publicly enterable", per 4.0 资产接口 §5 / 引擎规范 §1.
 *
 * Usage:
 *   node tools/asset-pipeline/inventory/b-legacy-inventory.mjs \
 *     [--source tools/voxel-tavern/town-blockout] \
 *     [--entry tools/voxel-tavern/town-blockout/town-entry.ts] \
 *     [--out .evidence/world-v4/legacy/inventory.json]
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, extname, basename, normalize, sep } from 'node:path';

const ARGS = process.argv.slice(2);
function arg(name, fallback) {
  const i = ARGS.indexOf(name);
  return i >= 0 && ARGS[i + 1] ? ARGS[i + 1] : fallback;
}
const ROOT = resolve(arg('--repo', process.cwd()));
const SOURCE = resolve(ROOT, arg('--source', 'tools/voxel-tavern/town-blockout'));
const ENTRY = resolve(ROOT, arg('--entry', 'tools/voxel-tavern/town-blockout/town-entry.ts'));
const OUT = resolve(ROOT, arg('--out', '.evidence/world-v4/legacy/inventory.json'));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const rel = (p) => relative(ROOT, p).split(sep).join('/');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// --- 1. collect source files ------------------------------------------------
const allFiles = walk(SOURCE);
const tsFiles = allFiles.filter((p) => extname(p) === '.ts');
const srcSet = new Set(tsFiles.map((p) => normalize(p)));

// --- 2. static import graph -------------------------------------------------
// Resolve relative imports to real .ts files. Handles './x', '../x', and
// extension-qualified specifiers. Non-relative (three, node:*) are ignored.
const importRe = /(?:from\s*|import\s*\(\s*|import\s*)['"](\.[^'"]+)['"]/g;
function importsOf(p) {
  let text;
  try { text = readFileSync(p, 'utf8'); } catch { return []; }
  const out = [];
  for (const m of text.matchAll(importRe)) {
    let spec = m[1];
    let target = resolve(dirname(p), spec);
    // NodeNext TS sources import with a .js specifier that resolves to .ts.
    if (extname(target) === '.js' || extname(target) === '.mjs' || extname(target) === '.cjs') {
      target = target.slice(0, -extname(target).length) + '.ts';
    } else if (!extname(target)) target += '.ts';
    target = normalize(target);
    if (srcSet.has(target)) out.push(target);
    else if (srcSet.has(normalize(target + '/index.ts'))) out.push(normalize(target + '/index.ts'));
  }
  return out;
}
const graph = new Map();
for (const p of tsFiles) graph.set(normalize(p), importsOf(p));

// reverse graph: who imports me
const reverse = new Map();
for (const [from, tos] of graph) for (const to of tos) {
  if (!reverse.has(to)) reverse.set(to, []);
  reverse.get(to).push(normalize(from));
}

// --- 3. reachability from the real production entry ------------------------
function reachable(entry) {
  const seen = new Set(), stack = [normalize(entry)];
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const n of graph.get(cur) ?? []) if (!seen.has(n)) stack.push(n);
  }
  return seen;
}
const prodReach = reachable(ENTRY);

// test files (outside source tree) that import a builder
const testsDir = resolve(ROOT, 'tests');
const testFiles = existsSync(testsDir) ? walk(testsDir).filter((p) => extname(p) === '.ts') : [];
const testRefs = new Set();
for (const t of testFiles) for (const n of importsOf(t)) testRefs.add(n);

// preview HTML pages outside source tree that reference a builder by name
const previewDir = resolve(ROOT, 'tools/voxel-tavern');
const htmlFiles = walk(previewDir).filter((p) => extname(p) === '.html');
const previewRefNames = new Set();
for (const h of htmlFiles) {
  const text = readFileSync(h, 'utf8');
  for (const m of text.matchAll(/(?:from\s*|import\s*\(|src=["'])['"]?\.?\/?(?:town-blockout\/)?([A-Za-z0-9_.-]+\.ts)/g)) previewRefNames.add(m[1]);
}

// --- 4. signal extraction (heuristics, explicitly labelled) ----------------
function signalsOf(p) {
  let t = '';
  try { t = readFileSync(p, 'utf8'); } catch { return {}; }
  return {
    mountsGroup: /\bowner\.add\(|\bscene\.add\(|\.add\(\w+\.group\)/.test(t),
    exportsGroup: /export\s+(?:function|const)\s+\w*(?:mount|build|create|install|spawn)\w*/.test(t),
    hasCollider: /\bblocked\s*[:(=]|collider|collision|floors?\b|ramps?\b|supportAt\s*[:(=]/.test(t),
    hasAnchor: /anchor|returnTo|entry|exit|spawn|domain|transfer/i.test(t),
    hasActivity: /export\s+(?:function|const)\s+\w*(?:activity|Action|Operation|Ride|Mission)\w*/.test(t),
    hasAuthority: /presence|authority|accepted|serverNow|requestWorldDomainTransfer/i.test(t),
    shaderCallback: /onBeforeCompile|ShaderMaterial|postprocess/i.test(t),
    instance: /InstancedMesh|instanceMatrix|setMatrixAt/i.test(t),
    canvasTexture: /CanvasTexture/.test(t),
    skeletonAnim: /SkinnedMesh|Skeleton|AnimationMixer|AnimationClip/i.test(t),
  };
}

// --- 5. classify -----------------------------------------------------------
const entries = [];
for (const p of tsFiles) {
  const n = normalize(p), b = basename(p);
  const inProd = prodReach.has(n);
  const inTest = testRefs.has(n);
  const inPreview = previewRefNames.has(b);
  const importers = reverse.get(n) ?? [];
  let status;
  if (inProd) status = 'production-import-reachable';
  else if (inPreview) status = 'preview-only';
  else if (inTest) status = 'test-only';
  else if (importers.length) status = 'candidate-branch-or-unwired';
  else status = 'unreferenced';
  const sig = signalsOf(p);
  entries.push({
    assetId: rel(p),
    kind: sig.instance ? 'repeated-static-or-instance' :
          sig.skeletonAnim ? 'dynamic-animated' :
          sig.hasActivity || sig.hasAuthority ? 'dynamic-interactive' :
          sig.shaderCallback ? 'continuous-visual' :
          sig.hasCollider ? 'fixed-static-with-collision' : 'fixed-static-or-unresolved',
    status,
    signals: sig,
    importedByCount: importers.length,
    sourceRevision: sha256(readFileSync(p)),
    renderMount: inProd ? (sig.mountsGroup ? 'mount-call-in-reachable-graph' : 'reachable-no-direct-add') : 'not-in-production-graph',
    collision: sig.hasCollider ? 'declared-in-source' : 'none-declared',
    entryReturn: sig.hasAnchor ? 'declared-in-source' : 'none-declared',
    authority: sig.hasAuthority ? 'authority-refs-present' : 'none-declared',
    live: 'UNVERIFIED', // no browser walk performed by this static adapter
  });
}

// --- 6. GLB/GLTF assets ----------------------------------------------------
const assetFiles = walk(resolve(ROOT, 'assets-source')).concat(walk(resolve(ROOT, 'public/models')))
  .filter((p) => /\.(glb|gltf)$/i.test(p));
const glbEntries = assetFiles.map((p) => ({
  path: rel(p),
  bytes: statSync(p).size,
  sha256: sha256(readFileSync(p)),
  kind: 'glb-source-or-runtime',
  live: 'UNVERIFIED',
}));

// --- 7. report -------------------------------------------------------------
const counts = {};
for (const e of entries) counts[e.status] = (counts[e.status] ?? 0) + 1;
const report = {
  schemaVersion: 1,
  adapter: 'b-legacy-inventory',
  generatedAt: new Date().toISOString(),
  baseline: 'integration@53992122f72afcbb0922f275f969bb5f4e229fbf',
  release: 'release@dbd2c6e018a0fa989d333f3818a748050cdfc37b',
  sourceRoot: rel(SOURCE),
  entry: rel(ENTRY),
  totals: {
    tsFiles: tsFiles.length,
    productionReachable: prodReach.size,
    glbGlftAssets: glbEntries.length,
    statusCounts: counts,
  },
  honestyNote: 'Static import reachability is NOT proof of render mount; mount is NOT proof of public entry. live=UNVERIFIED for every row until a normal-path real walk is recorded by B and countersigned.',
  entries,
  glbAssets: glbEntries,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  out: rel(OUT), totals: report.totals,
  statusCounts: counts,
  glb: glbEntries.length,
}, null, 2));
