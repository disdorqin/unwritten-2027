/**
 * PF06 offline build: compiles a small demonstration room and writes a derived
 * static pack. The runtime never repeats this work — it only loads the bytes.
 *
 *   node --import tsx tools/build-static-pack.mjs
 *
 * The room sits at (32, 32) so every surface falls inside one 64m cell: a
 * single compiled chunk, plus one live instanced batch (crates) and one exempt
 * transparent window that keep their original paths.
 */

import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial} from 'three';
import {compileStaticWorld} from './voxel-tavern/town-blockout/engine-perf/adapters/static-world-compiler.ts';
import {exportStaticPack} from './voxel-tavern/town-blockout/engine-perf/adapters/static-pack-export.ts';
import {addBox, createSetOccupancy} from './voxel-tavern/town-blockout/engine-perf/rendering/voxel-ao.ts';

const ORIGIN_X = 32;
const ORIGIN_Z = 32;

const root = new Group();
root.name = 'static-pack-demo';

const floorMaterial = new MeshStandardMaterial({color: 0xb08d63, roughness: 0.92, metalness: 0});
const wallMaterial = new MeshStandardMaterial({color: 0xd8d2c4, roughness: 0.85, metalness: 0});
const crateMaterial = new MeshStandardMaterial({color: 0x6f8f5a, roughness: 0.7, metalness: 0});

// Floor: 16 separate 3x1x3 tiles (distinct geometries -> merged into one batch).
for (let x = 0; x < 4; x += 1) {
  for (let z = 0; z < 4; z += 1) {
    const tile = new Mesh(new BoxGeometry(3, 1, 3), floorMaterial);
    tile.position.set(ORIGIN_X - 6 + x * 3 + 1.5, -0.5, ORIGIN_Z - 6 + z * 3 + 1.5);
    tile.name = `floor-${x}-${z}`;
    root.add(tile);
  }
}

// Walls: four separate geometries, same material -> merged batch.
const walls = [
  {width: 12, depth: 1, x: 0, z: -6.5},
  {width: 12, depth: 1, x: 0, z: 6.5},
  {width: 1, depth: 12, x: -6.5, z: 0},
  {width: 1, depth: 12, x: 6.5, z: 0},
];
for (const wall of walls) {
  const mesh = new Mesh(new BoxGeometry(wall.width, 4, wall.depth), wallMaterial);
  mesh.position.set(ORIGIN_X + wall.x, 2, ORIGIN_Z + wall.z);
  mesh.name = `wall-${wall.x}-${wall.z}`;
  root.add(mesh);
}

// Crates: one shared geometry in the same cell -> the compiler keeps them as a
// live instanced batch (it must not be baked into the pack).
const crateGeometry = new BoxGeometry(1.2, 1.2, 1.2);
const cratePositions = [
  [0.6, 0.6, 0.6],
  [1.6, 0.6, 0.6],
  [0.6, 0.6, 1.6],
];
for (const [index, [x, y, z]] of cratePositions.entries()) {
  const crate = new Mesh(crateGeometry, crateMaterial);
  crate.position.set(ORIGIN_X + x, y, ORIGIN_Z + z);
  crate.name = `crate-${index}`;
  root.add(crate);
}

// Transparent window: must stay on its original path (exempt).
const windowMesh = new Mesh(new BoxGeometry(0.12, 2.4, 3.2), new MeshStandardMaterial({color: 0x88b6c8, roughness: 0.2, transparent: true, opacity: 0.45}));
windowMesh.position.set(ORIGIN_X + 6.05, 2.2, ORIGIN_Z);
windowMesh.name = 'window';
root.add(windowMesh);

// Voxel occupancy for contact AO: floor slab (y=-1) and wall slabs.
const occupancy = createSetOccupancy();
addBox(occupancy, {minX: ORIGIN_X - 7, maxX: ORIGIN_X + 6, minY: -1, maxY: -1, minZ: ORIGIN_Z - 7, maxZ: ORIGIN_Z + 6});
addBox(occupancy, {minX: ORIGIN_X - 7, maxX: ORIGIN_X + 6, minY: 0, maxY: 4, minZ: ORIGIN_Z - 7, maxZ: ORIGIN_Z - 6});
addBox(occupancy, {minX: ORIGIN_X - 7, maxX: ORIGIN_X + 6, minY: 0, maxY: 4, minZ: ORIGIN_Z + 6, maxZ: ORIGIN_Z + 7});
addBox(occupancy, {minX: ORIGIN_X - 7, maxX: ORIGIN_X - 6, minY: 0, maxY: 4, minZ: ORIGIN_Z - 7, maxZ: ORIGIN_Z + 6});
addBox(occupancy, {minX: ORIGIN_X + 6, maxX: ORIGIN_X + 7, minY: 0, maxY: 4, minZ: ORIGIN_Z - 7, maxZ: ORIGIN_Z + 6});

const compile = compileStaticWorld({
  root,
  owner: 'static-pack-demo',
  domainId: 'demo-town',
  spaceId: 'room-a',
  cellSize: 64,
  version: 'static-pack-demo@1',
  ao: {
    guard: {dynamicSun: false},
    occupancy,
    grid: {cellSize: 1, originX: 0, originY: 0, originZ: 0},
    minBrightness: 0.45,
  },
});

const exported = exportStaticPack({
  compile,
  packId: 'town-demo',
  domainId: 'demo-town',
  scene: 'tools/build-static-pack.mjs (plaza-style room)',
  compiler: 'engine-perf/static-world-compiler',
  notes: ['derived static pack for PF06 runtime loading; source high-precision geometry is not stored', 'instanced crates stay on the live instanced path', 'exempt window keeps its original transparent path'],
});

const outDir = join('assets-source', 'static-packs');
mkdirSync(outDir, {recursive: true});
const packPath = join(outDir, `${exported.manifest.packId}.pack`);
writeFileSync(packPath, exported.buffer);
writeFileSync(join(outDir, `${exported.manifest.packId}.manifest.json`), `${JSON.stringify(exported.manifest, null, 2)}\n`);
writeFileSync(join(outDir, `${exported.manifest.packId}.source.json`), `${JSON.stringify({chunks: compile.chunks.map((chunk) => chunk.chunkId), report: compile.report, exemptions: compile.exemptions.map((entry) => ({id: entry.id, reason: entry.reason}))}, null, 2)}\n`);

process.stdout.write(`${JSON.stringify({
  pack: packPath,
  revision: exported.manifest.revision,
  bytes: exported.buffer.byteLength,
  packChunks: exported.chunks,
  stats: exported.manifest.stats,
  sourceChunks: compile.chunks.length,
  sourceDraws: compile.report.sourceDraws,
  drawsAfter: compile.report.drawsAfter,
  instanceBatches: compile.report.instanceBatches,
  instancedPlacements: compile.report.instancedPlacements,
  exempt: compile.exemptions.length,
  ao: compile.report.ao ?? null,
}, null, 2)}\n`);
