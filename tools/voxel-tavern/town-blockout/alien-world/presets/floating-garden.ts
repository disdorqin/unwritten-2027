/**
 * Goal-B's frozen, local-coordinate specification for the two Float-Garden
 * landing rooms. This is data only: terrain sampling, domain registration,
 * transfer authority, and the public viewer remain owned elsewhere.
 */
export type GardenPoint = Readonly<{ east: number; north: number }>;
export type GardenPoi = Readonly<{
  id: string;
  kind: 'entry' | 'return' | 'greenhouse' | 'root-garden' | 'island' | 'glide-ring';
  point: GardenPoint;
  size?: readonly [east: number, north: number];
  note: string;
}>;

export const floatingGardenPreset = Object.freeze({
  planetId: 'floating-garden',
  revision: 'goal-b-r1',
  seed: 20270102,
  boundsMetres: Object.freeze({ east: 512, north: 512, maxRelief: 120 }),
  palette: Object.freeze({
    moss: '#718b68',
    deepMoss: '#4c695b',
    paleStone: '#aeb4a8',
    warmStone: '#8f8978',
    crystal: '#8fd8d0',
    crystalGold: '#d6c58f',
    water: '#5d9fa0',
  }),
  terrainStart: Object.freeze({
    baseHeight: 48,
    fbmScale: 260,
    fbmOctaves: 4,
    fbmAmplitude: 25,
    domainWarpScale: 140,
    domainWarpAmplitude: 18,
    waterHeightCandidate: 24,
  }),
  zones: Object.freeze([
    Object.freeze({
      domainId: 'alien-garden-dome',
      sampleOrigin: Object.freeze({ east: 0, north: 0 }),
      poi: Object.freeze([
        Object.freeze({ id: 'garden-entry', kind: 'entry', point: Object.freeze({ east: 64, north: 64 }), note: '东北朝向；局部域入口。' }),
        Object.freeze({ id: 'garden-return', kind: 'return', point: Object.freeze({ east: 80, north: 64 }), note: '入口旁常驻返航门，保持净空。' }),
        Object.freeze({ id: 'garden-greenhouse', kind: 'greenhouse', point: Object.freeze({ east: 208, north: 192 }), size: [48, 32] as const, note: '玻璃/石框温室；采集权威后接。' }),
        Object.freeze({ id: 'garden-crystal-roots', kind: 'root-garden', point: Object.freeze({ east: 356, north: 340 }), note: '晶根、水池与环径；无敌对战斗。' }),
      ]) as readonly GardenPoi[],
    }),
    Object.freeze({
      domainId: 'alien-garden-isles',
      sampleOrigin: Object.freeze({ east: 768, north: 768 }),
      poi: Object.freeze([
        Object.freeze({ id: 'isles-entry', kind: 'entry', point: Object.freeze({ east: 64, north: 64 }), note: '东北朝向；独立512m落区。' }),
        Object.freeze({ id: 'isles-return', kind: 'return', point: Object.freeze({ east: 80, north: 64 }), note: '入口旁真实返程锚。' }),
        Object.freeze({ id: 'reachable-floating-isle', kind: 'island', point: Object.freeze({ east: 250, north: 280 }), note: '有实体台阶接地的可达岛；本模块提供独立support。' }),
        Object.freeze({ id: 'garden-glide-ring', kind: 'glide-ring', point: Object.freeze({ east: 380, north: 360 }), note: '滑翔环/安全落点候选，飞行输入后续接既有雪翼。' }),
      ]) as readonly GardenPoi[],
    }),
  ]),
  treePrototypes: Object.freeze([
    Object.freeze({ seed: 4101, trunkHeight: 8, canopy: 'blue', branchLevels: 3 }),
    Object.freeze({ seed: 4102, trunkHeight: 14, canopy: 'teal-umbrella', branchLevels: 3 }),
    Object.freeze({ seed: 4103, trunkHeight: 5, canopy: 'pale-gold-crystal', branchLevels: 2 }),
    Object.freeze({ seed: 4104, trunkHeight: 11, canopy: 'silver-bent', branchLevels: 3 }),
  ]),
});

export function gardenZone(domainId: string) {
  return floatingGardenPreset.zones.find(zone => zone.domainId === domainId);
}

export function isInsideFloatingGarden(point: GardenPoint, inset = 0) {
  return Number.isFinite(point.east) && Number.isFinite(point.north) && inset >= 0 &&
    point.east >= inset && point.north >= inset &&
    point.east <= floatingGardenPreset.boundsMetres.east - inset &&
    point.north <= floatingGardenPreset.boundsMetres.north - inset;
}
