/** Original 3.6 tavern NPC visuals (town-blockout dbd2c6e01), not a replacement
 * actor system. Reuses the exact 22 voxel-person parts and the two authored
 * innkeeper role kits (palette/costume/stroll) from town-npc.ts and
 * tavern-waiter.ts. Visual-only V: no support surface, no shared new actor,
 * no Presence/quest state. The public host owns one create() call; dialogue,
 * snowfight and door anchors stay in the public host. Diagnostic frames prove
 * the roles are drawn, never a natural walk-in (that waits for the stair fix). */
import { Entity, Mesh, MeshInstance, StandardMaterial, type Application } from 'playcanvas';
import { voxelPersonParts as commonParts, type VoxelPersonPart as Part } from '../../../../tools/voxel-tavern/town-blockout/town-voxel-person';

type Vec3 = readonly [number, number, number];
export type TavernNpcRole = {
  name: string;
  job: string;
  home: readonly [number, number];
  stroll: readonly [number, number];
  floor: number;
  palette: readonly string[];
  costume: readonly Part[];
};

// Authored role rows copied verbatim from town-npc.ts roles[] and tavern-waiter.ts.
export const tavernNpcRoles: readonly TavernNpcRole[] = [
  { name: '罗大江', job: '酒馆老板', home: [157.75, 230.46], stroll: [157.8, 230.5], floor: 16.9,
    palette: ['#e3ad7b', '#5a3431', '#913b38', '#e0c6a4', '#503c42', '#db7943', '#f1c774', '#8e5837'],
    costume: [
      [[0, .98, .197], [.40, .47, .055], 3],
      [[0, .705, .191], [.52, .35, .06], 3],
      [[0, .87, .227], [.53, .060, .032], 7],
      [[-.135, 1.252, .211], [.054, .145, .026], 3],
      [[.135, 1.252, .211], [.054, .145, .026], 3],
      [[.135, .78, .239], [.135, .224, .035], 6],
      [[-.427, .764, .282], [.185, .227, .184], 7],
      [[-.427, .872, .282], [.203, .048, .204], 6],
      [[-.555, .781, .282], [.049, .145, .066], 5],
      [[-.514, .832, .282], [.058, .045, .066], 5],
      [[-.514, .730, .282], [.058, .045, .066], 5],
    ] },
  { name: '田小勤', job: '酒馆跑堂', home: [159.35, 231.10], stroll: [159.65, 231.10], floor: 16.9,
    palette: ['#eeb587', '#39282b', '#426d62', '#ead3a4', '#614b3b', '#bd5944', '#f5d68b', '#75462f'],
    costume: [
      [[0, .96, .228], [.44, .54, .064], 3],
      [[.14, .86, .265], [.148, .154, .045], 5],
      [[.34, .98, .29], [.47, .073, .31], 7],
      [[.28, 1.053, .291], [.126, .095, .129], 6],
      [[.45, 1.044, .29], [.115, .08, .108], 6],
    ] },
];

// facing[i] in town-npc.ts update(): atan2(stroll.east-home.east, home.north-stroll.north).
export function tavernNpcYaw(role: TavernNpcRole): number {
  return Math.atan2(role.stroll[0] - role.home[0], role.home[1] - role.stroll[1]);
}

export type NpcPiece = { center: Vec3; size: Vec3; color: string };
/** Full idle kit = 22 common parts + the role costume, mapped through the role
 * palette and the authored yaw. This is the 4.0 V twin of town-npc.ts pose()
 * at gait 0 (no snowfight/dialogue motion). */
export function tavernNpcPieces(role: TavernNpcRole): NpcPiece[] {
  const yaw = tavernNpcYaw(role), c = Math.cos(yaw), s = Math.sin(yaw);
  const [homeE, homeN] = role.home;
  const kit: readonly Part[] = [...commonParts, ...role.costume];
  return kit.map(([[x, y, z], [w, h, d], mat]) => ({
    center: [homeE + x * c + z * s, role.floor + y, -homeN - x * s + z * c],
    size: [w, h, d],
    color: role.palette[mat]!,
  }));
}

// A cube face emits exactly two outward triangles; keep 24 vertices per box.
const faces = [
  [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
  [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
  [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
  [[0, 0, 1], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]]],
  [[0, 0, -1], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]],
] as const;
const linear = (x: number) => x <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4);
const rgb = (hex: string): Vec3 => {
  const n = parseInt(hex.slice(1), 16);
  if (hex.length !== 7 || !Number.isFinite(n)) throw Error('npc palette hex');
  return [linear((n >> 16 & 255) / 255), linear((n >> 8 & 255) / 255), linear((n & 255) / 255)];
};

/** Native PC mesh data: native cube transforms, sRGB->linear vertex RGB. */
export function tavernNpcMeshData(role: TavernNpcRole) {
  const yaw = tavernNpcYaw(role), c = Math.cos(yaw), s = Math.sin(yaw);
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const piece of tavernNpcPieces(role)) {
    const color = rgb(piece.color);
    for (const [normal, vertices] of faces) {
      const k = positions.length / 3;
      for (const v of vertices) {
        // Scale the box, then apply the authored Y yaw, then translate to world.
        const lx = v[0]! * piece.size[0]! / 2, ly = v[1]! * piece.size[1]! / 2, lz = v[2]! * piece.size[2]! / 2;
        positions.push(piece.center[0]! + lx * c + lz * s, piece.center[1]! + ly, piece.center[2]! - lx * s + lz * c);
        normals.push(normal[0]! * c + normal[2]! * s, normal[1]!, -normal[0]! * s + normal[2]! * c);
        colors.push(...color, 1);
      }
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals),
    colors: new Float32Array(colors), indices: new Uint16Array(indices) };
}

/** One owner entity per host, pure visual V. No support registration. */
export function createOriginalTavernNpc(app: Application) {
  const root = new Entity('original-town-npc');
  app.root.addChild(root);
  const material = new StandardMaterial();
  material.name = 'original town npc unlit RGB';
  material.useLighting = false;
  material.useSkybox = false;
  material.diffuse.set(0, 0, 0);
  material.emissive.set(1, 1, 1);
  material.emissiveVertexColor = true;
  material.emissiveVertexColorChannel = 'rgb';
  material.vertexColorGamma = false;
  material.update();
  const meshes: Mesh[] = [];
  const entities: Entity[] = [];
  for (const role of tavernNpcRoles) {
    const data = tavernNpcMeshData(role);
    const mesh = new Mesh(app.graphicsDevice);
    const entity = new Entity('original-town-npc:' + role.name);
    try {
      mesh.setPositions(data.positions);
      mesh.setNormals(data.normals);
      mesh.setColors(data.colors);
      mesh.setIndices(data.indices);
      mesh.update();
      entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material, entity)],
        castShadows: false, receiveShadows: false });
      root.addChild(entity);
      meshes.push(mesh);
      entities.push(entity);
    } catch (err) {
      entity.destroy();
      mesh.destroy();
      throw err;
    }
  }
  let disposed = false;
  return {
    roles: tavernNpcRoles.map(r => ({ name: r.name, home: r.home, floor: r.floor, yaw: tavernNpcYaw(r) })),
    pieceCount: tavernNpcRoles.map(r => tavernNpcPieces(r).length),
    setVisible(visible: boolean) { if (!disposed) root.enabled = !!visible; },
    destroy() {
      if (disposed) return;
      disposed = true;
      for (const e of entities) e.destroy();
      for (const m of meshes) m.destroy();
      root.destroy();
      material.destroy();
    },
  };
}
