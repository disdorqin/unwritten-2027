import assert from 'node:assert/strict';
import test from 'node:test';
const gradient = () => ({ addColorStop() {} });
const context = { createRadialGradient: gradient, createLinearGradient: gradient, fillRect() {}, strokeRect() {}, fillText() {}, drawImage() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, translate() {}, rotate() {}, measureText() { return { width: 1 }; } };
Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ getContext: () => context, width: 0, height: 0 }) } });
const { Group, Matrix4, Quaternion, Vector3 } = await import('three');
const terrain = await import('../tools/voxel-tavern/town-blockout/terrain.ts');
const { addScenery } = await import('../tools/voxel-tavern/town-blockout/scenery.ts');
const { addDistrictHousing } = await import('../tools/voxel-tavern/town-blockout/district-layout.ts');
const { createTownRailway } = await import('../tools/voxel-tavern/town-blockout/town-railway.ts');
const { extensionRoadClearance, extensionStreetClearance } = await import('../tools/voxel-tavern/town-blockout/town-extension.ts');
const { mountTownFillNorth, fillNorthClusters, FILL_RADII } = await import('../tools/voxel-tavern/town-blockout/town-fill-north.ts');
const { addForestDensity, forestPanoramaWideAt } = await import('../tools/voxel-tavern/town-blockout/forest-density.ts');
const { isWater } = terrain;

test('fill-north clusters clear the assembled town at their own radii', () => {
  const landscape = new Group();
  const grid = terrain.createTerrainGrid();
  const track = createTownRailway(grid);
  const scenery = addScenery(landscape, grid);
  const district = addDistrictHousing(landscape, grid, scenery.blocked, track.keepClear);
  // Countryside predicates: district.keepClear is an open-space rule for
  // the housing districts and rejects everything outside them, so open
  // ground is checked against roads / rail / scenery / house footprints.
  const sampled = (fn: (x: number, n: number) => boolean, e: number, n: number, r: number) => {
    if (fn(e, n)) return true;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (fn(e + Math.cos(a) * r * .7, n + Math.sin(a) * r * .7)) return true;
    }
    return false;
  };
  const blocked = (e: number, n: number, r: number) =>
    extensionRoadClearance(e, n, r) || extensionStreetClearance(e, n, r)
    || track.keepClear(e, n, r)
    || sampled(scenery.blocked, e, n, r) || sampled(district.blocked, e, n, r);
  for (const cluster of fillNorthClusters) {
    const r = FILL_RADII[cluster.kind];
    assert.equal(blocked(cluster.east, cluster.north, r), false,
      `${cluster.id} blocked at ${cluster.east},${cluster.north} r=${r}`);
    assert.equal(isWater(cluster.east, cluster.north), false, `${cluster.id} in water`);
    assert.notEqual(grid.surfaces[Math.round(cluster.north) * grid.gridWidth + Math.round(cluster.east)], 4,
      `${cluster.id} on a type-4 surface`);
  }
  const parent = new Group();
  const mounted = mountTownFillNorth(parent, (e, n) => grid.heightAt(e, n));
  assert.equal(mounted.placed.length, fillNorthClusters.length);
  // Merged-build discipline: one mesh per palette material, parts preserved.
  assert.ok(mounted.group.children.length <= 11, 'merged draws exceed palette size');
  assert.ok((mounted.group.userData.parts as number) > fillNorthClusters.length, 'parts lost in merge');
  mounted.dispose();
});

test('forest density reserves mounted north-fill footprints', () => {
  const parent = new Group();
  const grid = terrain.createTerrainGrid();
  addForestDensity(parent, grid, () => false);
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const vertical = new Vector3();
  let trunks = 0;
  parent.traverse(node => {
    const mesh = node as any;
    if (!mesh.isInstancedMesh || !mesh.name.startsWith('Forest trunks and branches')) return;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.decompose(position, quaternion, new Vector3());
      // placePine/placeBirch emit a vertical main trunk; branches are excluded
      // so this asserts actual tree trunks against the prop footprints.
      vertical.setFromMatrixColumn(matrix, 1).normalize();
      if (Math.hypot(vertical.x, vertical.z) > .12) continue;
      trunks++;
      const east = position.x, north = -position.z;
      for (const cluster of fillNorthClusters) {
        const clearance = FILL_RADII[cluster.kind] + .7;
        assert.ok(Math.hypot(east - cluster.east, north - cluster.north) >= clearance,
          `${cluster.id} intersects a forest trunk at ${east.toFixed(1)},${north.toFixed(1)}`);
      }
    }
  });
  assert.ok(trunks > 0, 'forest fixture produced no trunk instances');
});

test('forest panorama LOD selects distant views and has a hysteresis band',()=>{
  assert.equal(forestPanoramaWideAt(54,329,false),false,'near a detailed stand stays high detail');
  assert.equal(forestPanoramaWideAt(639,839,false),true,'outside every stand transitions to panorama');
  assert.equal(forestPanoramaWideAt(120,112,true),true,'wide state remains in the hysteresis band');
  assert.equal(forestPanoramaWideAt(120,112,false),false,'detail state remains in the hysteresis band');
});
