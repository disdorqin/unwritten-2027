import { BoxGeometry, DataTexture, Group, InstancedMesh, MeshLambertMaterial, NearestFilter, Object3D, SRGBColorSpace } from 'three';

/** CA01 stone-work sample: a native, voxelized re-authoring of the KayKit arch
 * silhouette for the existing -165m Warrior City route. The imported low-poly
 * atlas did not match this world's hand-built clay-factory pixel stone, so no
 * third-party mesh or texture is shipped. Visual-only; the city shell remains
 * the sole owner of floor support, collision, bounds and doorway authority.
 */
export const warriorCa01ArchSample = Object.freeze({
  id: 'goal-a/warrior-city/ca01-arch-sample',
  source: 'KayKit Dungeon Pack Free 1.1 (CC0) silhouette study; source cache in .evidence/goal-assets/goal-a/os30-kaykit-dungeon',
  derived: 'original Three.js voxel masonry geometry; no third-party mesh/texture copied',
  owner: 'goal-a', domain: 'underground/warrior-city', space: 'main-route/east-43', revision: 'ca01-arch-r1',
  state: 'S0', prototype: 'warrior-stone-arch-voxel-v1', bounds: Object.freeze({ minEast: 42.5, maxEast: 43.5, minNorth: -4.25, maxNorth: 4.25, minY: 0, maxY: 7.5 }),
});

type Block = Readonly<{ family: 'stone' | 'shade' | 'tan'; e: number; y: number; n: number; w: number; h: number; d: number; yaw: number }>;
const blocks: Block[] = [];
const colors = { stone: 0x8a8378, shade: 0x2c3648, tan: 0xa98a56 } as const;

function add(family: Block['family'], e: number, y: number, n: number, w: number, h: number, d: number, yaw = 0) {
  blocks.push(Object.freeze({ family, e, y, n, w, h, d, yaw }));
}

// Two squat segmented piers sit outside the 3.4m contract opening.
for (const side of [-1, 1]) {
  for (let course = 0; course < 8; course++) {
    const y = .36 + course * .42;
    add((course + (side > 0 ? 1 : 0)) % 5 ? 'stone' : 'shade', 43, y, side * 3.73, .98, .39, .72);
    add(course % 3 === 0 ? 'tan' : 'shade', 43, y, side * 3.73, 1.04, .055, .79);
  }
  add('tan', 43, 3.62, side * 3.73, 1.18, .23, .91);
}

// A shallow, individually jointed arch. The central walk lane remains 6.2m
// wide and the lowest voussoir is above 3.2m; actual collision is unchanged.
const radius = 3.48, centerY = 3.65, segments = 13;
for (let i = 0; i < segments; i++) {
  const angle = Math.PI * (i + .5) / segments;
  const z = Math.cos(angle) * radius;
  const y = centerY + Math.sin(angle) * radius;
  const yaw = angle - Math.PI / 2;
  add(i % 4 === 0 ? 'tan' : i % 5 === 0 ? 'shade' : 'stone', 43, y, -z, .88, .66, .78, yaw);
  // Narrow dark joint on the outward face gives the voussoirs readable seams.
  add('shade', 43.402, y, -z, .025, .075, .53, yaw);
}
for (const side of [-1, 1]) {
  for (let i = 0; i < 5; i++) add(i % 2 ? 'stone' : 'tan', 43, 3.67 + i * .32, side * .27, .78, .28, .18);
}

function texture(family: Block['family']) {
  const base = colors[family], accent = family === 'tan' ? colors.stone : family === 'shade' ? colors.tan : colors.shade;
  const rgba = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const seam = x === 0 || y === 0 || (y === 6 && (x < 5 || x > 11));
    const fleck = ((x * 13 + y * 7 + x * y) % 37) < 4;
    const color = seam ? colors.shade : fleck ? accent : base;
    rgba.set([color >>> 16, (color >>> 8) & 255, color & 255, 255], (y * 16 + x) * 4);
  }
  const map = new DataTexture(rgba, 16, 16);
  map.colorSpace = SRGBColorSpace; map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false; map.needsUpdate = true;
  return map;
}

export function mountWarriorCa01ArchSample(parent: Group) {
  const group = new Group(); group.name = warriorCa01ArchSample.id;
  group.userData.assetDescriptor = warriorCa01ArchSample;
  const geometry = new BoxGeometry(1, 1, 1), pose = new Object3D();
  const resources: Array<{ mesh: InstancedMesh; material: MeshLambertMaterial; map: DataTexture }> = [];
  for (const family of Object.keys(colors) as Block['family'][]) {
    const pieces = blocks.filter((part) => part.family === family);
    const map = texture(family), material = new MeshLambertMaterial({ map });
    const mesh = new InstancedMesh(geometry, material, pieces.length);
    mesh.name = `${warriorCa01ArchSample.id}/${family}`;
    pieces.forEach((part, index) => {
      pose.position.set(part.e, part.y, -part.n);
      pose.scale.set(part.w, part.h, part.d);
      pose.rotation.set(part.yaw, 0, 0);
      pose.updateMatrix(); mesh.setMatrixAt(index, pose.matrix);
    });
    mesh.computeBoundingSphere(); group.add(mesh); resources.push({ mesh, material, map });
  }
  parent.add(group);
  let disposed = false;
  return Object.freeze({ group, count: blocks.length, dispose() {
    if (disposed) return;
    disposed = true; group.removeFromParent();
    for (const resource of resources) { resource.mesh.dispose(); resource.material.dispose(); resource.map.dispose(); }
    geometry.dispose(); group.clear();
  } });
}
