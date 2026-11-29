import { Box3, BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { makeCampGrain } from './town-c-r30-camp-art.js';

type Family = 'wood' | 'iron' | 'rock';
type Part = Readonly<{
  id: string;
  family: Family;
  center: readonly [number, number, number];
  size: readonly [number, number, number];
  color: number;
  solid: boolean;
}>;
type FootSupport = (east: number, north: number, radius: number, height: number) => number | undefined;

/**
 * Small authored static set for an unused edge of the existing first-mine
 * workface. It is presentation only: no ore target, inventory, pick-up, reward,
 * mining authority, transfer or presence state is registered here.
 */
export function mountR30WorkfaceDressing(parent: Group, supportAt: FootSupport) {
  const site = { east: -28.8, north: 79.1 };
  const feet = [
    [-29.38, 79.0], [-28.22, 79.0], [-27.68, 79.0], [-26.88, 79.0],
  ] as const;
  const elevations = feet.map(([east, north]) => supportAt(east, north, .12, 2.2));
  if (elevations.some(value => value === undefined) ||
    elevations.some(value => Math.abs(value! - elevations[0]!) > .025)) {
    return { kind: 'unavailable' as const, reason: 'unsupported-or-uneven-site' as const };
  }
  const floor = elevations[0]!;
  const parts: Part[] = [];
  const put = (id: string, family: Family, x: number, y: number, z: number,
    w: number, h: number, d: number, color: number, solid = false) => {
    parts.push({ id, family, center: [x, floor + y, z], size: [w, h, d], color, solid });
  };

  // A timber-and-iron brace frame, fixed into four surveyed support points.
  for (const x of [-29.36, -28.24]) {
    put(`brace-post-${x}`, 'wood', x, 1.02, 79.0, .15, 2.04, .16, 0x594536, true);
    put(`brace-shoe-${x}`, 'iron', x, .11, 79.0, .24, .12, .25, 0x52616a, true);
    put(`brace-cap-${x}`, 'iron', x, 1.94, 79.0, .20, .09, .22, 0x52616a);
  }
  put('brace-header', 'wood', site.east, 1.91, 79.0, 1.22, .18, .20, 0x70543e, true);
  put('brace-knee-left', 'wood', -29.10, 1.57, 79.0, .62, .12, .14, 0x70543e);
  put('brace-knee-right', 'wood', -28.50, 1.57, 79.0, .62, .12, .14, 0x70543e);
  // Low closed supply chest and the old stone sill below it. This is not a
  // pickup or storage container; it remains inert scenery in all game states.
  put('supply-sill', 'rock', -27.28, .10, 79.0, .92, .20, .78, 0x777d84, true);
  put('supply-chest-core', 'wood', -27.28, .53, 79.0, .72, .66, .58, 0x594536, true);
  for (const z of [78.70, 79.30])
    put(`chest-iron-band-${z}`, 'iron', -27.28, .54, z, .76, .09, .07, 0x52616a);
  put('chest-latch', 'iron', -27.28, .58, 78.665, .13, .14, .04, 0xb39a72);
  // Two empty ore trays and short hand tools show a worked face without
  // inventing collectible mineral, loot, or a new interaction target.
  for (const x of [-27.78, -27.28, -26.78]) {
    put(`tray-foot-${x}`, 'wood', x, .24, 80.0, .11, .28, .12, 0x594536, true);
    put(`tray-foot-back-${x}`, 'wood', x, .24, 80.34, .11, .28, .12, 0x594536, true);
  }
  put('tray-lower-bed', 'wood', -27.28, .40, 80.17, 1.08, .10, .46, 0x70543e, true);
  put('tray-upper-bed', 'wood', -27.28, .94, 80.17, 1.08, .10, .46, 0x70543e, true);
  for (const [index, x] of [-27.62, -27.10].entries()) {
    put(`empty-tray-rib-${index}-a`, 'wood', x, .49, 79.97, .07, .18, .07, 0x594536);
    put(`empty-tray-rib-${index}-b`, 'wood', x, .49, 80.37, .07, .18, .07, 0x594536);
  }
  for (const [index, x] of [-27.64, -27.22, -26.80].entries()) {
    put(`wall-tool-handle-${index}`, 'wood', x, 1.30, 80.57, .075, .53, .075, 0x70543e);
    put(`wall-tool-head-${index}`, 'iron', x, 1.57, 80.57, index === 1 ? .38 : .24, .10, .12, 0x52616a);
  }

  const root = new Group();
  root.name = 'goal-a/underground/mine/workface-repair-niche';
  root.userData = {
    owner: 'goal-a', domainId: 'underground/mine', spaceId: 'first-mine/workface/repair-niche',
    assetId: 'ga-workface-repair-niche', revision: 'r1', kind: 'static',
    source: 'project-authored-three-geometry', derived: false,
    interaction: false, collisionOwner: 'underground-domain-host',
  };

  const cube = new BoxGeometry(1, 1, 1);
  const rows = new Map<Family, Part[]>();
  for (const part of parts) rows.set(part.family, [...(rows.get(part.family) ?? []), part]);
  const resources: { mesh: InstancedMesh; material: MeshLambertMaterial; map: ReturnType<typeof makeCampGrain> }[] = [];
  const matrix = new Matrix4(), color = new Color(), rotation = new Quaternion();
  for (const family of ['wood', 'iron', 'rock'] as const) {
    const batch = rows.get(family)!;
    if (!batch.length) continue;
    const map = makeCampGrain(family);
    const material = new MeshLambertMaterial({ map });
    const mesh = new InstancedMesh(cube, material, batch.length);
    mesh.name = `goal-a/workface/${family}-instances`;
    batch.forEach((part, index) => {
      matrix.compose(new Vector3(...part.center), rotation, new Vector3(...part.size));
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHex(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.userData = { owner: 'goal-a', assetId: `ga-workface-${family}`, kind: 'instance',
      domainId: 'underground/mine', spaceId: 'first-mine/workface/repair-niche', revision: 'r1' };
    root.add(mesh);
    resources.push({ mesh, material, map });
  }

  const solids = parts.filter(part => part.solid).map(part =>
    new Box3(new Vector3(...part.size).multiplyScalar(-.5), new Vector3(...part.size).multiplyScalar(.5))
      .applyMatrix4(matrix.compose(new Vector3(...part.center), rotation, new Vector3(...part.size))));
  parent.add(root);
  let disposed = false;
  return Object.freeze({
    kind: 'ready' as const,
    group: root,
    site: Object.freeze({ ...site, floor }),
    parts: Object.freeze(parts),
    solids: Object.freeze(solids),
    blocks(east: number, north: number, footHeight: number, radius: number, bodyHeight: number) {
      if (disposed || ![east, north, footHeight, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight <= 0) return false;
      return solids.some(box => {
        if (box.max.y <= footHeight + .025 || box.min.y >= footHeight + bodyHeight) return false;
        const dx = Math.max(box.min.x - east, 0, east - box.max.x);
        const dz = Math.max(box.min.z - north, 0, north - box.max.z);
        return Math.hypot(dx, dz) < radius;
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      for (const resource of resources) {
        resource.mesh.dispose(); resource.material.dispose(); resource.map.dispose();
      }
      cube.dispose(); root.clear();
    },
  });
}

