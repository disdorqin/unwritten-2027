import assert from 'node:assert/strict';
import test from 'node:test';
const gradient = () => ({ addColorStop() {} });
const context = { createRadialGradient: gradient, createLinearGradient: gradient, fillRect() {}, strokeRect() {}, fillText() {}, drawImage() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, translate() {}, rotate() {}, measureText() { return { width: 1 }; } };
Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ getContext: () => context, width: 0, height: 0 }) } });
const { Group } = await import('three');
const terrain = await import('../tools/voxel-tavern/town-blockout/terrain.ts');
const { addScenery } = await import('../tools/voxel-tavern/town-blockout/scenery.ts');
const { addDistrictHousing } = await import('../tools/voxel-tavern/town-blockout/district-layout.ts');
const { createTownRailway } = await import('../tools/voxel-tavern/town-blockout/town-railway.ts');
const { extensionRoadClearance, extensionStreetClearance } = await import('../tools/voxel-tavern/town-blockout/town-extension.ts');
const { mountTownFillPlumSlope, fillPlumSlopeClusters, PLUM_SLOPE_RADII } = await import('../tools/voxel-tavern/town-blockout/town-fill-plum-slope.ts');
const { isWater } = terrain;
const { buildExtensionStreets } = await import('../tools/voxel-tavern/town-blockout/extension-streets.ts');

test('fill-plum-slope clusters clear the assembled town at their own radii', () => {
  const landscape = new Group();
  const grid = terrain.createTerrainGrid();
  const track = createTownRailway(grid);
  const scenery = addScenery(landscape, grid);
  const district = addDistrictHousing(landscape, grid, scenery.blocked, track.keepClear);
  const streets = buildExtensionStreets(grid, track.keepClear, district.keepClear);
  const colliders = streets.group.userData.colliders as {min: number[]; max: number[]}[];
  const extensionBlocked = (e:number,n:number,r:number) => colliders.some(b => e > b.min[0]-r-.75 && e < b.max[0]+r+.75 && -n > b.min[2]-r-.75 && -n < b.max[2]+r+.75);
  assert.ok(streets.sites.some(s => s.x===586 && s.n===136), 'real lakeside residence must be mounted');
  assert.equal(extensionBlocked(585,138,.5),true, 'old review foot was inside the actual residence');
  assert.equal(extensionBlocked(592,146,.5),false, 'new review foot must clear late-mounted solids');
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
  for (const cluster of fillPlumSlopeClusters) {
    const r = PLUM_SLOPE_RADII[cluster.kind];
    assert.equal(blocked(cluster.east, cluster.north, r), false,
      `${cluster.id} blocked at ${cluster.east},${cluster.north} r=${r}`);
    assert.equal(extensionBlocked(cluster.east,cluster.north,r),false,`${cluster.id} overlaps extension solids/eaves`);
    assert.equal(isWater(cluster.east, cluster.north), false, `${cluster.id} in water`);
    assert.notEqual(grid.surfaces[Math.round(cluster.north) * grid.gridWidth + Math.round(cluster.east)], 4,
      `${cluster.id} on a type-4 surface`);
  }
  const parent = new Group();
  const mounted = mountTownFillPlumSlope(parent, (e, n) => grid.heightAt(e, n));
  assert.equal(mounted.placed.length, fillPlumSlopeClusters.length);
  assert.equal(mounted.group.children.length, fillPlumSlopeClusters.length);
  mounted.dispose();
});
