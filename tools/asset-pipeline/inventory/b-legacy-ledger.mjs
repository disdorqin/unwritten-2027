/* B-R01: object/region-level migration ledger. Merges the static inventory, the real
   exporter diagnostics and every registered blocked builder with its verified call site.
   Honest states: exported != mounted != traversable != authority != verified. */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const readJSON = path => JSON.parse(readFileSync(path, 'utf8'));
const inventory = readJSON('.evidence/world-v4/legacy/inventory.json');
const report = readJSON('assets-source/world-v4/legacy/b-export-report.json');
const chunkDir = 'assets-source/world-v4/legacy';
const chunks = readdirSync(chunkDir).filter(name => name.endsWith('.chunk.json')).map(name => ({
  file: `${chunkDir}/${name}`, ...readJSON(`${chunkDir}/${name}`),
}));

const diagnostics = new Map(report.diagnostics.map(item => [item.assetId, item]));
const objects = [];
for (const chunk of chunks) {
  for (const asset of chunk.assets) {
    const diagnostic = diagnostics.get(asset.assetId);
    objects.push({
      assetId: asset.assetId,
      domainId: chunk.domainId,
      chunkId: chunk.chunkId,
      kind: asset.kind,
      sourcePath: asset.source?.path,
      sourceRevision: asset.source?.sourceRevision,
      glb: asset.visual?.lods?.[0]?.uri,
      materialFamily: asset.visual?.materialFamily,
      bounds: asset.visual?.bounds,
      collision: asset.collision?.uri,
      supportRequired: asset.collision?.supportRequired,
      anchors: asset.anchors?.length ?? 0,
      nodes: diagnostic?.nodes,
      warnings: diagnostic?.warnings ?? [],
      heightAt: diagnostic?.heightAt,
      exported: true,
      mounted: 'UNKNOWN',
      traversable: 'UNVERIFIED',
      authority: 'UNVERIFIED',
      live: 'UNVERIFIED',
      status: 'exported-not-mounted',
    });
  }
}

// Verified real call sites for every builder registered as blocked. No invented parameters.
const blocked = [
  { module: 'goal-a-cave-detail-host.ts', export: 'createGoalACaveDetailHost', callSite: 'underground-domain-host.ts:467', owner: 'underground domain host', condition: 'explicit mount(layer) with real templates', class: 'dynamic-visual-controller', fix: 'capture mounted cave layer in real underground domain, then split visual from lazy controller' },
  { module: 'town-a31-public-summit.ts', export: 'createA31PublicSummitRoute', callSite: 'viewer.ts:1034', owner: 'cloudRoute / productionRidge', condition: 'domainReady + seam certificate + server accepted', class: 'runtime-certified-route', fix: 'P0-R01 dual certification; do not export as static mesh' },
  { module: 'landmark-tavern.ts', export: 'buildTavernLandmark', callSite: 'viewer.ts:1666', owner: 'TownPlot layout', condition: 'real plot + interior visibility callbacks', class: 'state-variant-visual', fix: 'capture real plot group from mounted tavern, preserve interior state variants' },
  { module: 'town-d-r30-production-ridge.ts', export: 'production ridge builder', callSite: 'viewer.ts:1034 (indirect via cloudRoute)', owner: 'productionRidge', condition: 'P0-R01 seam + authority', class: 'continuous-terrain', fix: 'P0-R01 evidence and double-sided support certification before conversion' },
  { module: 'goal-b-flight-runtime.ts', export: '*Runtime/*Client/*Wing', callSite: 'viewer.ts goal-B host wiring', owner: 'flight/expedition runtime', condition: 'live state machine + authority binding', class: 'dynamic-interactive', fix: 'split visual geometry and state machines; map to A ports in M11' },
  { module: 'goal-b-sky-city-scene.ts', export: 'buildGoalBSkyCityScene', callSite: 'viewer.ts sky-city host wiring', owner: 'GardenArtKit + assembled viewer options', condition: 'real art kit plus live options', class: 'assembled-scene', fix: 'M09 capture real sky-city scene with kit from mounted host' },
  { module: 'tavern-peanut-dish.ts', export: 'mountPeanutDish', callSite: 'landmark-tavern.ts:389', owner: 'tavern dishX/dishY/dishZ', condition: 'real at-point inside tavern layout', class: 'fixed-static-at-point', fix: 'read real at-point from mounted tavern group' },
  { module: 'main-summit-glide-target-visual.ts', export: 'mountSummitGlideTargetVisual', callSite: 'town-d2-r30-summit-facilities.ts:708', owner: 'SummitGlideTarget', condition: 'real glide target from facilities state', class: 'state-variant-visual', fix: 'capture real target from summit facilities capture' },
  { module: 'town-c-r30-lift-presentation.ts', export: 'mountR30LiftPresentation', callSite: 'underground-domain-scene.ts:248', owner: 'shaftFoot/landing/mineYaw/roofY', condition: 'real lift opening geometry', class: 'fixed-static-at-point', fix: 'derive from mounted underground domain scene' },
  { module: 'town-c-r30-lift-presentation.ts', export: 'mountR30LiftWreck', callSite: 'underground-domain-scene.ts:246', owner: 'pool/width/length/depth', condition: 'real lift wreck pool', class: 'fixed-static-at-point', fix: 'derive from mounted underground domain scene' },
  { module: 'town-c-r30-vault-interior.ts', export: 'mountR30VaultInterior', callSite: 'town-c2-r30-palace-shell.ts:243', owner: 'readVaultOpen closure', condition: 'state-bound vault open', class: 'dynamic-interactive', fix: 'capture both open/closed state variants from real palace shell' },
  { module: 'starport-cooperation-staging.ts', export: 'mountStarportCooperationStaging', callSite: 'starport-assembly-site.ts:27', owner: 'AircraftPoint anchor', condition: 'real accepted starport anchor', class: 'fixed-static-at-point', fix: 'capture real anchor from starport assembly host' },
  { module: 'starport-assembly-site.ts', export: 'mountStarportAssemblySite', callSite: 'starport-flight-assembly.ts:14', owner: 'AircraftPoint anchor', condition: 'real anchor; height fn produces NaN', class: 'fixed-static-at-point', fix: 'capture real anchor; never pass a height function' },
  { module: 'town-c-r30-mainline-cargo-art.ts', export: 'mountR30MainlineCargoArt', callSite: 'underground-mainline-scene.ts:370', owner: 'live cargo state on cart.group', condition: 'runtime cargo state', class: 'dynamic-interactive', fix: 'M11 state mapping; no standalone geometry' },
  { module: 'town-c-r30-creature-fragments.ts', export: 'mountR30CreatureFragments', callSite: 'town-c-r30-encounter-art.ts:24', owner: 'now() spawn burst state', condition: 'state-bound instantaneous particles', class: 'continuous-visual', fix: 'capture state variants or map to runtime particles in M11' },
];

const regionMap = {};
for (const object of objects) {
  const region = regionMap[object.domainId] ??= {
    domainId: object.domainId, exported: 0, unresolvedCollision: 0, withAnchors: 0,
    textureWarnings: 0, assets: [],
  };
  region.exported++;
  if (String(object.collision).startsWith('unresolved://')) region.unresolvedCollision++;
  if (object.anchors > 0) region.withAnchors++;
  region.textureWarnings += object.warnings.filter(warning => /texture|贴图/i.test(warning)).length;
  region.assets.push(object.assetId);
}

const runtimeCatalogPath = '.evidence/world-v4/legacy/runtime/scene-catalog.json';
let runtime = null;
if (existsSync(runtimeCatalogPath)) {
  const catalog = readJSON(runtimeCatalogPath);
  runtime = {
    capturedAt: catalog.capturedAt,
    sceneNodes: catalog.catalog?.length ?? 0,
    byKind: catalog.catalog?.reduce((acc, node) => ({ ...acc, [node.type]: (acc[node.type] ?? 0) + 1 }), {}) ?? {},
    canvasTextures: catalog.textures?.filter(texture => texture.dataURL).length ?? 0,
    renderer: catalog.renderer,
  };
}

const payload = {
  schemaVersion: 1,
  adapter: 'b-legacy-ledger',
  generatedAt: new Date().toISOString(),
  baseline: 'integration@53992122f72afcbb0922f275f969bb5f4e229fbf',
  honestyNote: 'exported means a GLB exists. mounted/traversable/authority/live remain UNVERIFIED until real-domain evidence is recorded. No CLI blocked=0 completion claim.',
  totals: {
    inventoryFiles: inventory.entries.length,
    exportedObjects: objects.length,
    regions: Object.keys(regionMap).length,
    blockedBuilders: blocked.length,
    runtime,
  },
  regions: regionMap,
  objects,
  blocked,
};
writeFileSync('assets-source/world-v4/legacy/runtime/object-region-ledger.json', JSON.stringify(payload, null, 2));

const lines = [
  '# 4.0-B R01｜对象/区域级全账与 blocked 真实调用点',
  '',
  `生成：${payload.generatedAt} · 基线 ${payload.baseline}`,
  '',
  '口径：`exported` 仅代表 GLB 已生成；`mounted/traversable/authority/live` 在真实域取证前一律 UNVERIFIED。禁止用 CLI `blocked=0` 报全图完成。',
  '',
  '## 区域汇总',
  '',
  '|域|已导出对象|unresolved 碰撞|带锚点|贴图降级告警|',
  '|---|---:|---:|---:|---:|',
];
for (const region of Object.values(regionMap)) {
  lines.push(`|${region.domainId}|${region.exported}|${region.unresolvedCollision}|${region.withAnchors}|${region.textureWarnings}|`);
}
lines.push('', '## blocked 真实调用点（不伪造参数）', '', '|builder|真实调用点|参数所有者|状态条件|分类|修复路径|', '|---|---|---|---|---|---|');
for (const item of blocked) {
  lines.push(`|${item.export} (${item.module})|${item.callSite}|${item.owner}|${item.condition}|${item.class}|${item.fix}|`);
}
if (runtime) {
  lines.push('', '## 真实消费侧捕获（补充）', '', JSON.stringify(runtime));
}
lines.push('', `机器账：\`assets-source/world-v4/legacy/runtime/object-region-ledger.json\`（${objects.length} 对象逐件状态）。`);
writeFileSync('docs/交流区/现役/4.0-B-R01-对象区域全账与blocked取证.md', lines.join('\n') + '\n');
console.log('B_R01_LEDGER', JSON.stringify({ objects: objects.length, regions: Object.keys(regionMap).length, blocked: blocked.length, runtime }));
