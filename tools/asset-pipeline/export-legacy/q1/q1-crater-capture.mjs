/** Q1 crater-region first piece.
 *
 * Mounts the original crater complex in Node (no browser, no authority):
 *   mountWestCraterRoad -> surface + mouth/outer works + camp + rim + ejecta
 *   buildCraterRailExtension -> crater belt railway and its surveys
 *   mountCraterWorkstations -> the five workshop sites
 * Then captures the complete real V baked into crater-anchor-local ENH and
 * tiled by 64 m cells with three LODs, the exact canonical walk-mesh triangles
 * as S plus the builder's explicit floors/colliders, dynamic sources,
 * activities, entry/return, railway clearance surveys and the interior
 * classification. Candidate only: no terrain, collider, permission or entry is
 * created or granted here.
 *
 * Usage: node --import tsx tools/asset-pipeline/export-legacy/q1/q1-crater-capture.mjs [--write]
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BufferGeometry, Color, Float32BufferAttribute, Matrix3, Matrix4, SRGBColorSpace, Vector3 } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { buildCraterRailExtension } from '../../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import { createTownRailway } from '../../../voxel-tavern/town-blockout/town-railway.ts';
import { mountCraterWorkstations } from '../../../voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts';
import { createMeteorCrater, meteorCraterFixturePlan } from '../../../voxel-tavern/town-blockout/meteor-crater.ts';
import { craterBeltTrackCorridor } from '../../../voxel-tavern/town-blockout/town-crater-outer-works.ts';

await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const ROOT = new URL('../../../../', import.meta.url);
const SOURCE = 'assets-source/world-v4/legacy/q1/crater/';
const PUBLIC = 'public/models/world-v4/legacy/q1/crater/';
const CELL = 64, LOD_RATIO = [1, .55, .22];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d || 0;
const encoded = (value) => Buffer.from(JSON.stringify(value) + '\n');

// ---- offline GLB writer (POSITION/NORMAL/COLOR_0, no textures) -------------
function encodeGlb(geometry, name) {
  const p = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), color = geometry.getAttribute('color');
  if (!p || !normal || !color) throw Error('Crater GLB needs position/normal/color');
  const pieces = [], views = [], accessors = []; let offset = 0;
  function append(array, componentType, type, count, target, min, max, normalized = false) {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    const accessor = { bufferView: views.length - 1, componentType, count, type };
    if (normalized) accessor.normalized = true;
    if (min) accessor.min = min; if (max) accessor.max = max;
    accessors.push(accessor); pieces.push(bytes); offset += bytes.length;
    const pad = (4 - offset % 4) % 4; if (pad) { pieces.push(Buffer.alloc(pad)); offset += pad; }
    return accessors.length - 1;
  }
  geometry.computeBoundingBox(); const b = geometry.boundingBox;
  const positions = new Float32Array(p.count * 3), normals = new Int8Array(normal.count * 3), colors = new Uint8Array(color.count * 3);
  for (let i = 0; i < p.count; i++) {
    positions.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    normals.set([Math.round(Math.max(-1, Math.min(1, normal.getX(i))) * 127), Math.round(Math.max(-1, Math.min(1, normal.getY(i))) * 127), Math.round(Math.max(-1, Math.min(1, normal.getZ(i))) * 127)], i * 3);
    colors.set([Math.round(Math.max(0, Math.min(1, color.getX(i))) * 255), Math.round(Math.max(0, Math.min(1, color.getY(i))) * 255), Math.round(Math.max(0, Math.min(1, color.getZ(i))) * 255)], i * 3);
  }
  const attributes = {
    POSITION: append(positions, 5126, 'VEC3', p.count, 34962, b.min.toArray(), b.max.toArray()),
    NORMAL: append(normals, 5120, 'VEC3', normal.count, 34962, undefined, undefined, true),
    COLOR_0: append(colors, 5121, 'VEC3', color.count, 34962, undefined, undefined, true),
  };
  const indices = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  const index = append(indices, 5125, 'SCALAR', indices.length, 34963, [0], [p.count - 1]);
  const binary = Buffer.concat(pieces);
  const json = {
    asset: { version: '2.0', generator: 'UNWRITTEN-Q1 crater capture compiler' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    materials: [{ name: 'q1-crater-vertex-color', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: false }],
    meshes: [{ name, primitives: [{ attributes, indices: index, material: 0, mode: 4 }] }], buffers: [{ byteLength: binary.length }], bufferViews: views, accessors,
  };
  let text = Buffer.from(JSON.stringify(json)); const pad = (4 - text.length % 4) % 4; if (pad) text = Buffer.concat([text, Buffer.alloc(pad, 32)]);
  const length = 12 + 8 + text.length + 8 + binary.length, header = Buffer.alloc(12), jsonHeader = Buffer.alloc(8), binHeader = Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(length, 8);
  jsonHeader.writeUInt32LE(text.length, 0); jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  binHeader.writeUInt32LE(binary.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, text, binHeader, binary]);
}

// ---- colour-preserving decimation (position/colour attributes) -------------
function decimate(original, ratio) {
  const source = original.index ? original.toNonIndexed() : original;
  const p = source.getAttribute('position'), color = source.getAttribute('color');
  const keys = new Map(), positions = [], colors = [], indices = [];
  for (let i = 0; i < p.count; i++) {
    const point = [p.getX(i), p.getY(i), p.getZ(i)];
    const key = [...point, color.getX(i), color.getY(i), color.getZ(i)].map((v) => v.toFixed(6)).join(',');
    let vertex = keys.get(key);
    if (vertex === undefined) { vertex = keys.size; keys.set(key, vertex); positions.push(...point); colors.push(color.getX(i), color.getY(i), color.getZ(i)); }
    indices.push(vertex);
  }
  if (source !== original) source.dispose();
  const input = new Uint32Array(indices), positionData = new Float32Array(positions), colorData = new Float32Array(colors);
  let [simplified] = MeshoptSimplifier.simplifyWithAttributes(input, positionData, 3, colorData, 3, [.2, .2, .2], null,
    Math.max(3, Math.floor(indices.length * ratio / 3) * 3), ratio > .3 ? .15 : .2, ['Prune']);
  if (!simplified.length) [simplified] = MeshoptSimplifier.simplifyWithAttributes(input, positionData, 3, colorData, 3, [.2, .2, .2], null,
    Math.max(3, Math.floor(indices.length * ratio / 3) * 3), .15, ['Prune']);
  if (!simplified.length) throw Error('Crater LOD decimation removed every triangle');
  const compact = new Map(), outP = [], outC = [], outI = [];
  for (const vertex of simplified) {
    let target = compact.get(vertex);
    if (target === undefined) { target = compact.size; compact.set(vertex, target); outP.push(...positions.slice(vertex * 3, vertex * 3 + 3)); outC.push(...colors.slice(vertex * 3, vertex * 3 + 3)); }
    outI.push(target);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(outP, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(outC, 3));
  geometry.setIndex(outI); geometry.computeVertexNormals();
  return geometry;
}

// ---- texture sampling ------------------------------------------------------
const textureLuts = new Map();
function lutFor(texture) {
  if (textureLuts.has(texture.uuid)) return textureLuts.get(texture.uuid);
  const { width, height, data } = texture.image ?? {};
  if (!width || !height || !data) throw Error('Crater texture has no CPU image data');
  const channels = data.length / (width * height), lut = new Float32Array(width * height * 3), color = new Color();
  if (channels < 3) throw Error('Crater texture channels unsupported: ' + channels);
  for (let i = 0; i < width * height; i++) {
    color.setRGB(data[i * channels] / 255, data[i * channels + 1] / 255, data[i * channels + 2] / 255, SRGBColorSpace);
    lut[i * 3] = color.r; lut[i * 3 + 1] = color.g; lut[i * 3 + 2] = color.b;
  }
  const entry = { width, height, lut }; textureLuts.set(texture.uuid, entry); return entry;
}

// ---- mount the original crater in Node -------------------------------------
const grid = createTerrainGrid();
const road = mountWestCraterRoad(worldBounds.depth, (n) => grid.groundHeightAt(0, n));
const railway = createTownRailway(grid, () => 0);
const rail = buildCraterRailExtension(grid, road, railway.route.points);
const workstations = mountCraterWorkstations(road.group, road, rail);
// The rail extension is a separate world-space group; attach it so the
// complete crater-edge railway is part of the captured V, not just its survey.
if (!rail.group.parent) road.group.add(rail.group);
road.group.updateMatrixWorld(true);

const surfaceGroup = road.group.getObjectByName('meteor-crater-surface');
if (!surfaceGroup) throw Error('Original crater surface group missing');
const rootWorld = surfaceGroup.matrixWorld.clone(), invRoot = rootWorld.clone().invert();
const anchor = road.anchor, cosYaw = Math.cos(anchor.yaw), sinYaw = Math.sin(anchor.yaw);
const rootTransform = {
  position: [round(anchor.east), round(anchor.north), round(anchor.rimHeight)],
  rotation: [0, 0, round(-Math.sin(anchor.yaw / 2), 6), round(Math.cos(anchor.yaw / 2), 6)],
  scale: [1, 1, 1],
};

// world ENH -> crater-anchor-local ENH
const toLocal = (east, north, height) => {
  const dE = east - anchor.east, dN = north - anchor.north;
  return [cosYaw * dE - sinYaw * dN, sinYaw * dE + cosYaw * dN, height - anchor.rimHeight];
};
const trianglePoint = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];

// ---- bake the complete V into 64 m local ENH cells -------------------------
const cells = new Map();
function cellFor(east, north) {
  const key = `${Math.floor(east / CELL)}:${Math.floor(north / CELL)}`;
  let cell = cells.get(key);
  if (!cell) { cell = { key, position: [], normal: [], color: [], triangles: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; cells.set(key, cell); }
  return cell;
}
const smoothstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const grainHash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
function vertexColors(geometry, material) {
  const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), attr = geometry.getAttribute('color');
  const colors = new Float32Array(p.count * 3);
  const base = material?.color ?? new Color(1, 1, 1);
  const lut = material?.map ? lutFor(material.map) : undefined;
  // The crater ground is authored by an onBeforeCompile shader (strata,
  // geology, haul road, workface and foot wear). Reproduce its colour chain at
  // the vertices so the delivered GLB keeps the real material read, not just
  // the snow/rock base attribute.
  const strata = geometry.getAttribute('aCraterStrata'), geology = geometry.getAttribute('aCraterGeology');
  const workface = geometry.getAttribute('aCraterWorkface'), moundWear = geometry.getAttribute('aCraterMoundWear');
  const craterGround = !!(strata && geology && workface && moundWear);
  const nrm = geometry.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    let r = base.r, g = base.g, b = base.b;
    if (lut && uv) {
      const u = ((uv.getX(i) % 1) + 1) % 1, v = ((uv.getY(i) % 1) + 1) % 1;
      const x = Math.min(lut.width - 1, Math.floor(u * lut.width)), y = Math.min(lut.height - 1, Math.floor(v * lut.height));
      const o = (y * lut.width + x) * 3;
      r *= lut.lut[o]; g *= lut.lut[o + 1]; b *= lut.lut[o + 2];
    }
    if (attr && material?.vertexColors !== false) { r *= attr.getX(i); g *= attr.getY(i); b *= attr.getZ(i); }
    if (craterGround) {
      const e = p.getX(i), n = -p.getZ(i), h = p.getY(i), up = Math.max(0, Math.min(1, nrm ? nrm.getY(i) : 1));
      const grain = grainHash(Math.floor(e * 9), Math.floor(-n * 9));
      const chunk = grainHash(Math.floor(e * 1.8), Math.floor(-n * 1.8));
      const radial = Math.hypot(e, n);
      const edgeFade = 1 - smoothstep(51, 55, radial);
      const steep = 1 - smoothstep(.38, .82, up);
      const gx = geology.getX(i), gy = geology.getY(i), gz = geology.getZ(i);
      const wx = workface.getX(i), wz = workface.getZ(i);
      const wear = moundWear.getX(i);
      r *= strata.getX(i); g *= strata.getX(i); b *= strata.getX(i);
      const mix = (mr, mg, mb, t) => { t = Math.max(0, Math.min(1, t)); r += (mr - r) * t; g += (mg - g) * t; b += (mb - b) * t; };
      mix(.115, .086, .064, gz * .68);
      mix(.215, .171, .124, gx * .82);
      const wall = smoothstep(20, 24, radial) * edgeFade * (1 - gx);
      const dip = h + .11 * e + .075 * -n + .38 * Math.sin(e * .29 + -n * .17);
      const lamina = smoothstep(.61, .84, .5 + .5 * Math.sin(dip * 3.15));
      const stone = [0.105 + (.285 - .105) * (lamina * .64 + chunk * .28), 0.094 + (.227 - .094) * (lamina * .64 + chunk * .28), 0.084 + (.171 - .084) * (lamina * .64 + chunk * .28)];
      const snowHold = smoothstep(.61, .93, up) * (.25 + .75 * smoothstep(.27, .74, chunk));
      mix(stone[0], stone[1], stone[2], wall * (.48 + .45 * steep));
      const snowShade = .90 + .10 * grain;
      mix(.52 * snowShade, .60 * snowShade, .68 * snowShade, wall * snowHold * .46);
      const packed = [0.15 + (.24 - .15) * chunk, 0.118 + (.195 - .118) * chunk, 0.085 + (.135 - .085) * chunk].map((v) => v * (.91 + .16 * grain));
      const rut = 1 - smoothstep(.10, .24, Math.abs(Math.abs(gy) - .54));
      const haul = [0.16 + (.28 - .16) * chunk, 0.135 + (.245 - .135) * chunk, 0.111 + (.204 - .111) * chunk].map((v) => v * (.90 + .16 * grain) * (1 - .22 * rut));
      mix(haul[0], haul[1], haul[2], gx * .82);
      mix(packed[0], packed[1], packed[2], wx * .73);
      const wf = .9 + .2 * grain;
      mix(.12 * wf, .115 * wf, .11 * wf, wz * .32);
      const foot = [0.17 + (.31 - .17) * chunk, 0.13 + (.25 - .13) * chunk, 0.095 + (.18 - .095) * chunk].map((v) => v * (.93 + .14 * grain));
      mix(foot[0], foot[1], foot[2], wear * .70);
    }
    colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b;
  }
  return colors;
}
let sourceTriangles = 0, bakedTriangles = 0, skipped = 0;
const world = new Matrix4(), local = new Matrix4(), normalMatrix = new Matrix3();
const position = [0, 0, 0], normal = [0, 0, 0], centroid = [0, 0, 0];
road.group.traverse((mesh) => {
  if (!mesh.isMesh || !mesh.material || mesh.isPoints || mesh.isLine) return;
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!material || material.isShaderMaterial) { skipped++; return; }
  const geometry = mesh.geometry, pos = geometry.getAttribute('position'), nrm = geometry.getAttribute('normal');
  if (!pos) { skipped++; return; }
  const index = geometry.index, perVertex = vertexColors(geometry, material);
  const instances = mesh.isInstancedMesh ? mesh.count : 1;
  for (let instance = 0; instance < instances; instance++) {
    world.copy(mesh.matrixWorld);
    if (mesh.isInstancedMesh) { mesh.getMatrixAt(instance, local); world.multiply(local); }
    local.multiplyMatrices(invRoot, world);
    normalMatrix.getNormalMatrix(local);
    const triCount = index ? index.count / 3 : pos.count / 3;
    sourceTriangles += triCount;
    for (let t = 0; t < triCount; t++) {
      const ids = [index ? index.getX(t * 3) : t * 3, index ? index.getX(t * 3 + 1) : t * 3 + 1, index ? index.getX(t * 3 + 2) : t * 3 + 2];
      centroid[0] = 0; centroid[1] = 0; centroid[2] = 0;
      const corners = [];
      for (const id of ids) {
        position[0] = pos.getX(id); position[1] = pos.getY(id); position[2] = pos.getZ(id);
        const m = local.elements;
        const x = m[0] * position[0] + m[4] * position[1] + m[8] * position[2] + m[12];
        const y = m[1] * position[0] + m[5] * position[1] + m[9] * position[2] + m[13];
        const z = m[2] * position[0] + m[6] * position[1] + m[10] * position[2] + m[14];
        centroid[0] += x / 3; centroid[1] += y / 3; centroid[2] += z / 3;
        if (nrm) { normal[0] = nrm.getX(id); normal[1] = nrm.getY(id); normal[2] = nrm.getZ(id); }
        else { normal[0] = 0; normal[1] = 1; normal[2] = 0; }
        const nx = normalMatrix.elements[0] * normal[0] + normalMatrix.elements[3] * normal[1] + normalMatrix.elements[6] * normal[2];
        const ny = normalMatrix.elements[1] * normal[0] + normalMatrix.elements[4] * normal[1] + normalMatrix.elements[7] * normal[2];
        const nz = normalMatrix.elements[2] * normal[0] + normalMatrix.elements[5] * normal[1] + normalMatrix.elements[8] * normal[2];
        corners.push({ x, y, z, nx, ny, nz, r: perVertex[id * 3], g: perVertex[id * 3 + 1], b: perVertex[id * 3 + 2] });
      }
      const cell = cellFor(centroid[0], -centroid[2]);
      for (const c of corners) {
        cell.position.push(round(c.x), round(-c.z), round(c.y));
        cell.normal.push(round(c.nx), round(-c.nz), round(c.ny));
        cell.color.push(round(c.r, 5), round(c.g, 5), round(c.b, 5));
        for (let a = 0; a < 3; a++) {
          const v = [c.x, -c.z, c.y][a];
          cell.min[a] = Math.min(cell.min[a], v); cell.max[a] = Math.max(cell.max[a], v);
        }
      }
      cell.triangles++; bakedTriangles++;
    }
  }
});

// ---- canonical S: exact walk-mesh triangles + explicit floors/colliders ----
const walkMesh = road.group.getObjectByName('meteor-crater-walk-mesh');
if (!walkMesh?.isMesh) throw Error('Canonical walk mesh missing');
walkMesh.updateWorldMatrix(true, false);
const walkLocal = new Matrix4().multiplyMatrices(invRoot, walkMesh.matrixWorld);
const walkPos = walkMesh.geometry.getAttribute('position'), walkIndex = walkMesh.geometry.index;
// Export only the existing authored ground attributes for the independent
// fragment-colour bake. This branch never writes/re-pins any Q1 donor V or S.
const detailArg=process.argv.indexOf('--ground-source');
if(detailArg>=0){
  const dst=process.argv[detailArg+1];if(!dst)throw Error('ground source output path required');
  const g=walkMesh.geometry,attrs={};
  for(const key of ['position','normal','color','aCraterStrata','aCraterGeology','aCraterWorkface','aCraterMoundWear'])attrs[key]=Array.from(g.getAttribute(key).array);
  const lp=[],w=new Vector3();for(let i=0;i<walkPos.count;i++){w.fromBufferAttribute(walkPos,i).applyMatrix4(walkLocal);lp.push(round(w.x),round(-w.z),round(w.y));}
  writeFileSync(resolve(dst),JSON.stringify({attrs,local:lp,indices:Array.from(walkIndex.array),matrix:walkLocal.elements,meshName:walkMesh.name}));
  console.log(JSON.stringify({groundVertices:walkPos.count,groundTriangles:walkIndex.count/3,output:dst}));process.exit(0);
}
const surfaceCells = new Map();
const walkWorldLocal = [];
for (let i = 0; i < walkPos.count; i++) {
  position[0] = walkPos.getX(i); position[1] = walkPos.getY(i); position[2] = walkPos.getZ(i);
  const m = walkLocal.elements;
  const x = m[0] * position[0] + m[4] * position[1] + m[8] * position[2] + m[12];
  const y = m[1] * position[0] + m[5] * position[1] + m[9] * position[2] + m[13];
  const z = m[2] * position[0] + m[6] * position[1] + m[10] * position[2] + m[14];
  const point = [round(x), round(-z), round(y)];
  walkWorldLocal.push(point);
}
const walkTriangles = [];
for (let t = 0; t < (walkIndex ? walkIndex.count / 3 : walkPos.count / 3); t++) {
  const ids = [walkIndex ? walkIndex.getX(t * 3) : t * 3, walkIndex ? walkIndex.getX(t * 3 + 1) : t * 3 + 1, walkIndex ? walkIndex.getX(t * 3 + 2) : t * 3 + 2];
  walkTriangles.push(ids);
  const c = [0, 1, 2].map((a) => (walkWorldLocal[ids[0]][a] + walkWorldLocal[ids[1]][a] + walkWorldLocal[ids[2]][a]) / 3);
  const key = `${Math.floor(c[0] / CELL)}:${Math.floor(c[1] / CELL)}`;
  let cell = surfaceCells.get(key);
  if (!cell) { cell = { surfaces: [], triangleCount: 0 }; surfaceCells.set(key, cell); }
  cell.surfaces.push(ids); cell.triangleCount++;
}
const floors = (road.group.userData.floors ?? []).map((b) => ({ min: b.min.slice(), max: b.max.slice() }));
const colliders = (road.group.userData.colliders ?? []).map((b) => ({ min: b.min.slice(), max: b.max.slice() }));
function boxToLocal(box) {
  const a = toLocal(box.min[0], -box.min[2], box.min[1]);
  const b = toLocal(box.max[0], -box.max[2], box.max[1]);
  const e = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const n = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const h = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
  return { min: [e[0], h[0], -n[1]], max: [e[1], h[1], -n[0]] };
}
const localFloors = floors.map(boxToLocal), localColliders = colliders.map(boxToLocal);
function boxesFor(centerE, centerN, boxes) {
  return boxes.filter((b) => {
    const e = (b.min[0] + b.max[0]) / 2, n = -(b.min[2] + b.max[2]) / 2;
    return Math.floor(e / CELL) === Math.floor(centerE / CELL) && Math.floor(n / CELL) === Math.floor(centerN / CELL);
  });
}

// ---- entry / return / routes ----------------------------------------------
const craterFixture = createMeteorCrater(meteorCraterFixturePlan);
const trail = [];
for (let i = 0; i <= 50; i++) {
  const p = craterFixture.mainTrailPoint(i / 50);
  const east = anchor.east + p.east * cosYaw + p.north * sinYaw;
  const north = anchor.north + p.north * cosYaw - p.east * sinYaw;
  const height = road.heightAt(east, north);
  if (height !== undefined) trail.push({ progress: round(i / 50, 3), east: round(east), north: round(north), height: round(height) });
}
const sealedWell = walkMesh.parent?.getObjectByName('meteor-crater-sealed-well');
const wellWorld = sealedWell ? (() => { const v = sealedWell.getWorldPosition(new Vector3()); return { east: round(v.x), north: round(-v.z), height: round(v.y) }; })() : null;

// ---- dynamic sources -------------------------------------------------------
const pointLights = [];
road.group.traverse((o) => {
  if (!o.isPointLight) return;
  const v = o.getWorldPosition(new Vector3());
  pointLights.push({ name: o.name || null, east: round(v.x), north: round(-v.z), height: round(v.y), intensity: o.intensity, distance: o.distance, color: '#' + o.color.getHexString() });
});
const warmNodes = road.warmLightChain.data.nodes.map((n) => ({ id: n.id, role: n.role, east: round(n.east), north: round(n.north), footHeight: round(n.footHeight), bulbHeight: round(n.bulbHeight) }));
const workstationSites = workstations.sites.map((s) => ({ id: s.id, label: s.label, parentSite: s.parentSite, center: { east: round(s.center.east), north: round(s.center.north), height: round(s.center.height) }, foot: { east: round(s.foot.east), north: round(s.foot.north), height: round(s.foot.height) }, yaw: round(s.yaw), railClearance: round(s.railClearance), bodyClearance: round(s.bodyClearance), routeClearance: s.routeClearance === undefined ? null : round(s.routeClearance) }));

// ---- interior classification ----------------------------------------------
const dressing = road.group.getObjectByName('c3-crater-interior-dressing-visual-only');
const interiorParts = [];
if (dressing) dressing.traverse((o) => {
  if (!o.isMesh) return;
  const v = o.getWorldPosition(new Vector3());
  const ground = road.heightAt(v.x, -v.z);
  o.geometry.computeBoundingBox();
  const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
  const base = Math.min(box.min.y, box.max.y);
  const clearance = ground === undefined ? null : base - ground;
  interiorParts.push({ name: o.name || null, triangles: (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3, baseHeight: round(base), groundHeight: ground === undefined ? null : round(ground), baseClearance: clearance === null ? null : round(clearance), disposition: clearance !== null && clearance <= .05 ? 'support-required' : 'visual-only' });
});
const interiorSummary = {
  source: 'tools/voxel-tavern/town-blockout/meteor-crater-interior-dressing.ts',
  root: 'c3-crater-interior-dressing-visual-only',
  mountedParts: interiorParts.length,
  parts: interiorParts,
  visualOnly: interiorParts.filter((p) => p.disposition === 'visual-only').length,
  supportRequired: interiorParts.filter((p) => p.disposition === 'support-required').length,
  currentDisposition: interiorParts.length === 0 ? 'not-mounted-decorative-array-superseded' : 'classified',
  note: 'R30 naturalRelief intentionally mounts no concentric visual-only interior arrays: the real geology, S5 outcrops and the shaft installation replace them. The historical uw.crater.meteor-crater.interior-dressing.01 GLB is therefore a superseded fixture, not a current crater layer; do not mount it over this package. This is new Q1 evidence and does not overwrite the historical registry review.',
};

// ---- S verification against the host authority -----------------------------
const walkBins = new Map();
for (const ids of walkTriangles) {
  const c = [0, 1, 2].map((a) => (walkWorldLocal[ids[0]][a] + walkWorldLocal[ids[1]][a] + walkWorldLocal[ids[2]][a]) / 3);
  const key = `${Math.floor(c[0] / 32)}:${Math.floor(c[1] / 32)}`;
  const list = walkBins.get(key) ?? []; list.push(ids); walkBins.set(key, list);
}
function surfaceHeightAt(east, north) {
  const bx = Math.floor(east / 32), by = Math.floor(north / 32);
  for (let x = bx - 1; x <= bx + 1; x++) for (let y = by - 1; y <= by + 1; y++) for (const ids of walkBins.get(x + ':' + y) ?? []) {
    const a = walkWorldLocal[ids[0]], b = walkWorldLocal[ids[1]], c = walkWorldLocal[ids[2]];
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((b[1] - c[1]) * (east - c[0]) + (c[0] - b[0]) * (north - c[1])) / det;
    const v = ((c[1] - a[1]) * (east - c[0]) + (a[0] - c[0]) * (north - c[1])) / det;
    const w = 1 - u - v;
    if (Math.min(u, v, w) >= -1e-7) return u * a[2] + v * b[2] + w * c[2];
  }
}
let maxSurfaceDelta = 0, surfaceSamples = 0;
for (let i = 0; i < 1500; i++) {
  const angle = (i * 2.399963229728653) % (Math.PI * 2), radius = 3 + (i % 37) * 1.45;
  const worldE = anchor.east + Math.sin(angle) * radius, worldN = anchor.north + Math.cos(angle) * radius;
  const host = road.heightAt(worldE, worldN);
  if (host === undefined) continue;
  const [e, n, h] = toLocal(worldE, worldN, host);
  const sampled = surfaceHeightAt(e, n);
  if (sampled === undefined) continue;
  surfaceSamples++;
  maxSurfaceDelta = Math.max(maxSurfaceDelta, Math.abs(sampled - h));
}

// ---- write the package -----------------------------------------------------
const outputs = new Map();
const chunks = [];
const resources = new Map();
for (const cell of [...cells.values()].sort((a, b) => a.key.localeCompare(b.key))) {
  const [cx, cy] = cell.key.split(':').map(Number);
  const chunkId = `q1-crater/${cx}:${cy}`;
  const fileBase = `q1-crater.${cx}.${cy}`;
  const assetId = `uw.crater.q1-crater.region.${cx}.${cy}`;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(cell.position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(cell.normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(cell.color, 3));
  geometry.computeBoundingBox();
  const lods = [];
  for (let lod = 0; lod < 3; lod++) {
    const target = lod === 0 ? geometry : decimate(geometry, LOD_RATIO[lod]);
    const name = `${fileBase}.lod${lod}`;
    const bytes = encodeGlb(target, name);
    const file = PUBLIC + `${fileBase}.lod${lod}.glb`;
    outputs.set(file, bytes);
    const uri = '/' + file.slice('public/'.length);
    resources.set(uri, { uri, kind: 'V', sha256: sha(bytes), bytes: bytes.length });
    target.computeBoundingBox();
    lods.push({ level: lod, uri, sha256: sha(bytes), bytes: bytes.length, triangles: (target.index?.count ?? target.getAttribute('position').count) / 3, bounds: { min: target.boundingBox.min.toArray().map((v) => round(v)), max: target.boundingBox.max.toArray().map((v) => round(v)) } });
    if (target !== geometry) target.dispose();
  }
  geometry.dispose();
  const surface = surfaceCells.get(cell.key);
  const cellFloors = boxesFor((cell.min[0] + cell.max[0]) / 2, (cell.min[1] + cell.max[1]) / 2, localFloors);
  const cellColliders = boxesFor((cell.min[0] + cell.max[0]) / 2, (cell.min[1] + cell.max[1]) / 2, localColliders);
  const surfaceVertices = [], surfaceIndices = [], seen = new Map();
  if (surface) for (const ids of surface.surfaces) {
    const triangle = ids.map((id) => {
      let mapped = seen.get(id);
      if (mapped === undefined) { mapped = surfaceVertices.length; seen.set(id, mapped); surfaceVertices.push(walkWorldLocal[id]); }
      return mapped;
    });
    surfaceIndices.push(triangle);
  }
  const collision = {
    schemaVersion: 2, assetId: assetId + '.ground', source: 'exact original meteor-crater walk-mesh triangles plus builder-provided floors/colliders',
    frame: { space: 'crater-anchor-local ENH', axes: 'E,N,H' },
    floors: cellFloors, colliders: cellColliders,
    surfaces: surface ? [{ id: 'exact-walk-mesh', vertices: surfaceVertices, triangles: surfaceIndices }] : [],
  };
  const collisionBytes = encoded(collision);
  const collisionFile = PUBLIC + fileBase + '.collision.json';
  outputs.set(collisionFile, collisionBytes);
  const collisionUri = '/' + collisionFile.slice('public/'.length);
  resources.set(collisionUri, { uri: collisionUri, kind: 'S', sha256: sha(collisionBytes), bytes: collisionBytes.length });
  // placed bounds: local AABB rotated by the anchor yaw
  const worldBoundsCorners = [];
  for (const e of [cell.min[0], cell.max[0]]) for (const n of [cell.min[1], cell.max[1]]) {
    const dE = cosYaw * e + sinYaw * n, dN = -sinYaw * e + cosYaw * n;
    worldBoundsCorners.push([anchor.east + dE, anchor.north + dN, anchor.rimHeight + cell.min[2]], [anchor.east + dE, anchor.north + dN, anchor.rimHeight + cell.max[2]]);
  }
  const bounds = { min: [0, 1, 2].map((a) => round(Math.min(...worldBoundsCorners.map((c) => c[a])))), max: [0, 1, 2].map((a) => round(Math.max(...worldBoundsCorners.map((c) => c[a])))) };
  chunks.push({ chunkId, domainId: 'crater', assetId, bounds, triangles: cell.triangles, lodTriangles: lods.map((l) => l.triangles), lods, collision: { uri: collisionUri, sha256: sha(collisionBytes), bytes: collisionBytes.length, floors: cellFloors.length, colliders: cellColliders.length, surfaceTriangles: surface?.triangleCount ?? 0 } });
}

const registry = {
  schemaVersion: 1, domainId: 'crater',
  chunks: chunks.map((c) => ({
    chunkId: c.chunkId, domainId: 'crater', bounds: c.bounds, assetIds: [c.assetId],
    instances: [{ instanceId: c.chunkId + '.root', assetId: c.assetId, domainId: 'crater', chunkId: c.chunkId, transform: rootTransform }],
  })),
  sharedAssets: Object.fromEntries(chunks.map((c) => [c.assetId, {
    assetId: c.assetId, revision: c.lods[0].sha256.slice(0, 16), kind: 'static',
    visual: { materialFamily: 'q1-crater-vertex-color', lods: c.lods.map(({ level, uri, sha256, bytes }) => ({ level, uri, sha256, byteLength: bytes })), bounds: { min: [c.bounds.min[0], c.bounds.min[2], -c.bounds.max[1]], max: [c.bounds.max[0], c.bounds.max[2], -c.bounds.min[1]] } },
    collision: { uri: c.collision.uri, supportRequired: false, byteLength: c.collision.bytes, sha256: c.collision.sha256 },
  }])),
};
const registryBytes = encoded(registry);
const registryFile = PUBLIC + 'q1-crater.registry.json';
outputs.set(registryFile, registryBytes);
const registryUri = '/' + registryFile.slice('public/'.length);
const envelope = {
  schemaVersion: 1, selectionId: 'q1-crater', candidateOnly: true, authority: 'none', scope: 'indexed-review-only', entryAllowed: false, openApertures: false,
  domainId: 'crater', frame: { space: 'crater-anchor-local ENH', root: rootTransform, sourceWorldAnchor: { east: round(anchor.east), north: round(anchor.north), rimHeight: round(anchor.rimHeight), yaw: round(anchor.yaw, 6) } },
  registryUri, registrySha256: sha(registryBytes), registryBytes: registryBytes.length,
  chunkIds: chunks.map((c) => c.chunkId), domains: ['crater'],
  counts: { chunks: chunks.length, instances: chunks.length, assets: chunks.length, resources: resources.size },
  resources: [...resources.values()].sort((a, b) => a.uri.localeCompare(b.uri)),
};
const envelopeBytes = encoded(envelope);
const envelopeFile = PUBLIC + 'q1-crater.envelope.json';
outputs.set(envelopeFile, envelopeBytes);

const packageManifest = {
  schemaVersion: 1, candidateOnly: true, mountAllowed: false, authority: 'none',
  scope: 'complete crater-region V + exact canonical walk S + explicit floors/colliders, dynamic sources, activities, entry/return, railway surveys and interior classification. No terrain, permission or entry is created.',
  frame: envelope.frame,
  sourceAnchor: { east: anchor.east, north: anchor.north, rimHeight: anchor.rimHeight, yaw: anchor.yaw },
  lip: { east: round(road.lip.east), north: round(road.lip.north), height: round(road.lip.height) },
  entry: { kind: 'original crater rim trail start', east: round(road.lip.east), north: round(road.lip.north), height: round(road.lip.height), returnAuthority: 'same trail back to the rim' },
  return: { kind: 'original trail return', trail, note: 'The floor well head is original underground transport and stays sealed/closed; no underground authority is granted here.' },
  sealedWell: wellWorld ? { ...wellWorld, closed: true, authority: 'underground-domain' } : null,
  routes: { mainTrail: trail },
  activities: road.craterActions.actions.map((a) => ({ id: a.id, label: a.label, east: round(a.east), north: round(a.north), height: round(a.height), range: round(a.range) })),
  dynamics: {
    warmLightChain: { nodes: warmNodes, lights: pointLights, note: 'Original C2 warm/floor light chain; night switch remains the road.setNight authority owned by the host.' },
    workstations: workstationSites,
    storyDressing: (() => { const g = road.group.getObjectByName('za36-crater-story-dressing'); let meshes = 0, triangles = 0; g?.traverse((o) => { if (o.isMesh) { meshes++; triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3; } }); return { meshes, triangles }; })(),
    moltenBeads: { meshes: (() => { let n = 0; road.group.getObjectByName('c2-crater-molten-beads')?.traverse((o) => { if (o.isMesh) n++; }); return n; })() },
  },
  railway: {
    corridor: craterBeltTrackCorridor,
    defectSummary: (() => {
      const survey = rail.verticalSurvey, runs = [];
      let run = null;
      for (const v of survey.violations) {
        if (run && v.index === run.to + 1) { run.to = v.index; run.maxGrade = Math.max(run.maxGrade, v.grade); run.points++; }
        else { run = { from: v.index, to: v.index, maxGrade: v.grade, points: 1, east: v.east, north: v.north }; runs.push(run); }
      }
      return {
        gradeLimit: survey.limit, violations: survey.violations.length,
        worstGrade: survey.violations.reduce((m, v) => Math.max(m, v.grade), 0),
        runs: runs.map((r) => ({ fromIndex: r.from, toIndex: r.to, points: r.points, maxGrade: round(r.maxGrade, 4), east: round(r.east), north: round(r.north) })),
        junctionConnectionMatches: rail.junctionAudit?.connectionMatches ?? null,
        serviceGeometryReady: rail.serviceGeometryReady,
        note: 'Original builder survey: the crater belt grade and junction are not legal yet. Q1 does not repair the rail or lower the limit; C must compile a legal profile and D must certify transport.',
      };
    })(),
    alignment: rail.alignment, samples: rail.samples.length, narrowSamples: rail.narrowSamples.length, sidingSamples: rail.sidingSamples.length,
    verticalSurvey: rail.verticalSurvey, junctionAudit: rail.junctionAudit, serviceGeometryReady: rail.serviceGeometryReady,
    closedHead: rail.closedHead, valleyRepair: rail.valleyRepair, eastValleyRepair: rail.eastValleyRepair,
    northRampEnvelope: rail.northRampEnvelope, stationWalkRoutes: rail.stationWalkRoutes, timetableReads: rail.timetableReads,
    note: 'Original source survey only; C must compile the real support surface and D must certify player transport.',
  },
  interior: interiorSummary,
  surface: { tiles: chunks.filter((c) => c.collision.surfaceTriangles > 0).length, triangles: walkTriangles.length, vertices: walkPos.count, floors: localFloors.length, colliders: localColliders.length },
  legacyPins: [
    { assetId: 'uw.crater.meteor-crater.floor-worklight.01', glb: 'assets-source/world-v4/legacy/glb/uw.crater.meteor-crater.floor-worklight.01.glb', glbSha256: sha(readFileSync(resolve(ROOT.pathname.slice(1), 'assets-source/world-v4/legacy/glb/uw.crater.meteor-crater.floor-worklight.01.glb'))), collision: 'assets-source/world-v4/legacy/q1/collision/uw.crater.meteor-crater.floor-worklight.01.collision.json', collisionSha256: sha(readFileSync(resolve(ROOT.pathname.slice(1), 'assets-source/world-v4/legacy/q1/collision/uw.crater.meteor-crater.floor-worklight.01.collision.json')), ), envelopes: 18 },
    { assetId: 'uw.crater.meteor-crater.interior-dressing.01', glb: 'assets-source/world-v4/legacy/glb/uw.crater.meteor-crater.interior-dressing.01.glb', glbSha256: sha(readFileSync(resolve(ROOT.pathname.slice(1), 'assets-source/world-v4/legacy/glb/uw.crater.meteor-crater.interior-dressing.01.glb'))), collision: null, collisionSha256: null, envelopes: 0 },
  ],
  chunks,
  counts: { chunks: chunks.length, sourceTriangles: Math.round(sourceTriangles), bakedTriangles, skipped, resources: resources.size, bytes: [...outputs.values()].reduce((n, b) => n + b.length, 0) },
  verification: { surfaceSamples, maxSurfaceDelta: round(maxSurfaceDelta, 6), dynamicSources: pointLights.length + warmNodes.length + workstationSites.length },
  licenses: { 'project-original': { id: 'MIT', file: 'LICENSE', sha256LF: sha(Buffer.from(readFileSync(resolve(ROOT.pathname.slice(1), 'LICENSE'), 'utf8').replaceAll('\r\n', '\n'))) } },
  sources: ['tools/voxel-tavern/town-blockout/meteor-crater.ts', 'tools/voxel-tavern/town-blockout/meteor-crater-surface.ts', 'tools/voxel-tavern/town-blockout/town-za22-crater-road.ts', 'tools/voxel-tavern/town-blockout/town-r30-crater-perf.ts', 'tools/voxel-tavern/town-blockout/town-crater-rail-extension.ts', 'tools/voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts', 'tools/voxel-tavern/town-blockout/town-crater-colliders.ts'],
  pending: ['C compiles the real support/obstacle provider and streaming scope', 'D mounts at the ordinary v4-slice entry and certifies entry/return/activities', 'Q2 measures the actual crater scene (this package, not the two legacy GLBs)'],
};
const manifestBytes = encoded(packageManifest);
outputs.set(SOURCE + 'q1-crater-package.json', manifestBytes);

const source = process.argv.includes('--write');
for (const [path, bytes] of outputs) {
  const absolute = resolve(ROOT.pathname.slice(1), path);
  if (source) { mkdirSync(resolve(absolute, '..'), { recursive: true }); writeFileSync(absolute, bytes); }
  else { const previous = readFileSync(absolute); if (!previous.equals(bytes)) throw Error('crater package changed: ' + path); }
}
console.log(JSON.stringify({ chunks: chunks.length, sourceTriangles: Math.round(sourceTriangles), bakedTriangles, resources: resources.size, bytes: packageManifest.counts.bytes, surfaceSamples, maxSurfaceDelta: packageManifest.verification.maxSurfaceDelta, floorBoxes: localFloors.length, colliderBoxes: localColliders.length, activities: packageManifest.activities.length, lights: pointLights.length, workstations: workstationSites.length, railReady: rail.serviceGeometryReady }));
