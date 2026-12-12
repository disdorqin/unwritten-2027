/** Original 3.6 ridge forest runtime V (town-d-r30-forest.ts), re-expressed in
 * native PlayCanvas. This module does NOT invent tree positions: placements are
 * injected by the host from the authoritative original field (buildFrontRidgeR30Field
 * + planRidgeForest with the production ownership/road clearance). C owns only
 * the V/S expression and the single-owner contract, never the placement source.
 * The far town-skyline and the ridge terrain proxy must never count as trees. */
import { Entity, Mesh, MeshInstance, StandardMaterial, type Application } from 'playcanvas';
import type { SupportSurfaceProvider } from '../physics/support';

type Vec3 = readonly [number, number, number];
export type ForestKind = 'pine' | 'flagpine' | 'shrub' | 'rock';
export type ForestPlacement = {
  east: number; north: number; height: number; kind: ForestKind; scale: number; yaw: number; radius: number;
};
/** Authored box prototype from town-d-r30-forest.ts prototype(): a part is
 * center/size/hex-shade with optional yaw/roll. Kept data-only; the host feeds
 * the same part coordinates the original used. */
export type ForestPart = { center: Vec3; size: Vec3; shade: string; yaw?: number; roll?: number };

// One cube face = two triangles, 24 vertices per box (as light-trail/plaza).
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
  if (hex.length !== 7 || !Number.isFinite(n)) throw Error('forest shade hex');
  return [linear((n >> 16 & 255) / 255), linear((n >> 8 & 255) / 255), linear((n & 255) / 255)];
};
const rotY = ([x, y, z]: Vec3, yaw: number): Vec3 => [x * Math.cos(yaw) + z * Math.sin(yaw), y, -x * Math.sin(yaw) + z * Math.cos(yaw)];
const rotatePart = ([x,y,z]: Vec3, yaw: number, roll: number) => rotY(
  [x*Math.cos(roll)-y*Math.sin(roll), x*Math.sin(roll)+y*Math.cos(roll), z], yaw);

export function forestMeshData(placements: readonly ForestPlacement[], partsFor: (p: ForestPlacement, near: boolean) => readonly ForestPart[], near: boolean) {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const p of placements) {
    if (!(p.kind === 'pine' || p.kind === 'flagpine' || p.kind === 'shrub' || p.kind === 'rock')) throw Error('forest kind');
    if (![p.east, p.north, p.height, p.scale, p.yaw, p.radius].every(Number.isFinite)) throw Error('forest placement');
    for (const part of partsFor(p, near)) {
      const color = rgb(part.shade);
      // Three: parent * T(part) * Ry(part) * Rz(part) * S(part).
      // A branch rotates about its own centre, not about the trunk.
      const yaw = p.yaw + (part.yaw ?? 0), roll = part.roll ?? 0;
      const local = rotY(part.center, p.yaw);
      const centre: Vec3 = [p.east + local[0]! * p.scale, p.height - .14 + local[1]! * p.scale, -p.north + local[2]! * p.scale];
      for (const [normal, vertices] of faces) {
        const k = positions.length / 3;
        const n = rotatePart(normal, yaw, roll);
        for (const v of vertices) {
          const lx = v[0]! * part.size[0]! * p.scale / 2, ly = v[1]! * part.size[1]! * p.scale / 2, lz = v[2]! * part.size[2]! * p.scale / 2;
          const r = rotatePart([lx, ly, lz], yaw, roll);
          positions.push(centre[0]! + r[0]!, centre[1]! + r[1]!, centre[2]! + r[2]!);
          normals.push(n[0]!, n[1]!, n[2]!);
          colors.push(...color, 1);
        }
        indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals),
    colors: new Float32Array(colors), indices: positions.length/3 > 65536 ? new Uint32Array(indices) : new Uint16Array(indices) };
}

/** Trunk/rock core only owns S; shrub and canopy are decorative (original rule). */
export function forestObstacles(placements: readonly ForestPlacement[]): SupportSurfaceProvider[] {
  return placements.filter(p => p.kind !== 'shrub').map(p => {
    const core = (p.kind === 'rock' ? .92 : .30) * p.scale;
    return {
      id: 'original-front-forest:' + p.kind + ':' + p.east.toFixed(2) + ':' + p.north.toFixed(2),
      domainId: 'mountain', obstacleOnly: true, sourceResource: 'inline',
      bounds: { west: p.east - core, east: p.east + core, south: p.north - core, north: p.north + core,
        bottomH: p.height - .6, topH: p.height + (p.kind === 'rock' ? 1.4 : 3.2) * p.scale },
      sample: () => null,
      blocksBody: q => q.standH >= p.height - .6 && q.standH < p.height + (p.kind === 'rock' ? 1.4 : 3.2) * p.scale
        && Math.hypot(q.east - p.east, q.north - p.north) < core + q.radius,
    };
  });
}

/** One owner entity. partsFor must be supplied by the host from the authored
 * town-d-r30-forest.prototype; this module never fabricates geometry. */
export function createOriginalFrontForest(app: Application, placements: readonly ForestPlacement[],
  partsFor: (p: ForestPlacement, near: boolean) => readonly ForestPart[]) {
  const root = new Entity('original-front-forest');
  app.root.addChild(root);
  const material = new StandardMaterial();
  material.name = 'original ridge forest unlit RGB';
  material.useLighting = false;
  material.useSkybox = false;
  material.diffuse.set(0, 0, 0);
  material.emissive.set(1, 1, 1);
  material.emissiveVertexColor = true;
  material.emissiveVertexColorChannel = 'rgb';
  material.vertexColorGamma = false;
  material.update();
  const meshes: Mesh[] = [], entities: Entity[] = [];
  try {
    for (const [near, tag] of [[false, 'far'], [true, 'near']] as const) {
      const data = forestMeshData(placements, partsFor, near);
      if (!data.positions.length) continue;
      const mesh = new Mesh(app.graphicsDevice);
      const entity = new Entity('original-front-forest:' + tag);
      mesh.setPositions(data.positions);
      mesh.setNormals(data.normals);
      mesh.setColors(data.colors);
      mesh.setIndices(data.indices);
      mesh.update();
      entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material, entity)],
        castShadows: false, receiveShadows: false });
      entity.enabled = !near;
      root.addChild(entity);
      meshes.push(mesh); entities.push(entity);
    }
  } catch (err) {
    for (const e of entities) e.destroy();
    for (const m of meshes) m.destroy();
    root.destroy(); material.destroy();
    throw err;
  }
  let disposed = false;
  return {
    obstacles: forestObstacles(placements),
    counts: { placements: placements.length, near: placements.length ? 1 : 0, far: placements.length ? 1 : 0 },
    // LOD is per 64m tile in the original; the host owns that decision and
    // toggles the tier entities directly. C does not fabricate a tile centre.
    tiers: () => ({ near: entities.find(e => e.name.endsWith(':near')), far: entities.find(e => e.name.endsWith(':far')) }),
    setVisible(v: boolean) { if (!disposed) root.enabled = !!v; },
    destroy() {
      if (disposed) return;
      disposed = true;
      for (const e of entities) e.destroy();
      for (const m of meshes) m.destroy();
      root.destroy(); material.destroy();
    },
  };
}
