import {
  BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Object3D, OctahedronGeometry, Vector3,
} from 'three';

/** Goal-A's four existing underground layers; this set only adds visual dressing. */
export const GOAL_A_CAVE_DETAIL_LAYERS = Object.freeze([
  Object.freeze({ id: 'crystal-cavern', depth: -90 }),
  Object.freeze({ id: 'deep-mine', depth: -140 }),
  Object.freeze({ id: 'warrior-city', depth: -165 }),
  Object.freeze({ id: 'vault', depth: -190 }),
] as const);

export type GoalACaveDetailLayer = typeof GOAL_A_CAVE_DETAIL_LAYERS[number]['id'];
export type CaveDetailPose = Readonly<{
  /** Position in the existing layer model's local frame, in metres. */
  position: readonly [east: number, height: number, north: number];
  yaw?: number;
  /** A uniform factor applied to the supplied Kenney source models. */
  scale?: number;
}>;
export type GoalACaveDetailMount = Readonly<{
  layer: GoalACaveDetailLayer;
  target: Group;
  pose: CaveDetailPose;
}>;
export type GoalACaveDetailTemplates = Readonly<{
  /** Kenney `template-detail.glb`, loaded by the owning scene adapter. */
  corner: Object3D;
  /** Kenney `template-wall-detail-a.glb`, loaded by the owning scene adapter. */
  wall: Object3D;
}>;

export type GoalACaveDetailResult = Readonly<{
  kind: 'ready';
  mountedLayers: readonly GoalACaveDetailLayer[];
  visualMeshCount: number;
  dispose(): void;
}>;

const layerIds = new Set<string>(GOAL_A_CAVE_DETAIL_LAYERS.map(layer => layer.id));
const crackPaths: readonly (readonly (readonly [number, number])[])[] = [
  [[-.20, .45], [-.12, .32], [-.18, .18], [-.05, .04], [-.10, -.12]],
  [[-.05, .04], [.04, -.04], [.16, -.02], [.24, -.13]],
  [[-.18, .18], [-.29, .10], [-.34, -.02]],
];

function crackGeometry() {
  const positions: number[] = [];
  const indices: number[] = [];
  const halfWidth = .012;
  for (const path of crackPaths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, y0] = path[i]!;
      const [x1, y1] = path[i + 1]!;
      const dx = x1 - x0, dy = y1 - y0;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length * halfWidth, ny = dx / length * halfWidth;
      const base = positions.length / 3;
      positions.push(
        x0 + nx, y0 + ny, 0, x0 - nx, y0 - ny, 0,
        x1 + nx, y1 + ny, 0, x1 - nx, y1 - ny, 0,
      );
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function templateHasVisibleMesh(template: Object3D) {
  let found = false;
  template.traverse(node => {
    if (node instanceof Mesh && node.geometry.getAttribute('position')?.count) found = true;
  });
  return found;
}

function validateMounts(mounts: readonly GoalACaveDetailMount[], requireAllLayers: boolean) {
  if (mounts.length < 1 || mounts.length > GOAL_A_CAVE_DETAIL_LAYERS.length) return false;
  const seen = new Set<string>();
  const targets = new Set<Group>();
  for (const mount of mounts) {
    if (!layerIds.has(mount.layer) || seen.has(mount.layer) || targets.has(mount.target)) return false;
    if (!(mount.target instanceof Group) || !mount.pose || mount.pose.position.length !== 3) return false;
    if (!mount.pose.position.every(Number.isFinite)) return false;
    if (mount.pose.yaw !== undefined && !Number.isFinite(mount.pose.yaw)) return false;
    const scale = mount.pose.scale ?? .18;
    if (!Number.isFinite(scale) || scale < .08 || scale > .35) return false;
    seen.add(mount.layer);
    targets.add(mount.target);
  }
  return seen.size === mounts.length && (!requireAllLayers || seen.size === layerIds.size);
}

/**
 * Mount a single cave-corner/crack/ore dressing set onto each pre-existing
 * Goal-A layer. Supplied Kenney model geometries/materials are shared; only
 * this function's crack/ore geometry and materials are disposed here.
 * Nothing in this module registers physics, collision, mining, or interaction.
 */
export function mountGoalACaveDetailLayers(
  mounts: readonly GoalACaveDetailMount[],
  templates: GoalACaveDetailTemplates,
): GoalACaveDetailResult | { kind: 'unavailable' } {
  if (!validateMounts(mounts, false) || !templateHasVisibleMesh(templates.corner) || !templateHasVisibleMesh(templates.wall))
    return { kind: 'unavailable' };

  const fissure = crackGeometry();
  const fissureMaterial = new MeshStandardMaterial({ color: 0x292722, roughness: 1, metalness: 0 });
  const oreGeometry = new OctahedronGeometry(.075, 0);
  const oreMaterial = new MeshStandardMaterial({ color: 0x9d7656, roughness: .88, metalness: .08 });
  const ownedRoots: Group[] = [];
  const mountedLayers: GoalACaveDetailLayer[] = [];
  const scaleMatrix = new Matrix4();
  let visualMeshCount = 0;

  for (const mount of mounts) {
    const { target, layer, pose } = mount;
    const [east, height, north] = pose.position;
    const scale = pose.scale ?? .18;
    const root = new Group();
    root.name = `goal-a/underground/${layer}/kenney-cave-detail-set`;
    root.position.set(east, height, north);
    root.rotation.y = pose.yaw ?? 0;
    root.userData = { owner: 'goal-a', depth: GOAL_A_CAVE_DETAIL_LAYERS.find(item => item.id === layer)!.depth,
      visualOnly: true, collision: false, interaction: false, assetLicense: 'CC0' };

    const corner = templates.corner.clone(true);
    corner.name = `goal-a/${layer}/cave-corner`;
    corner.scale.setScalar(scale);
    corner.position.set(-.56, 0, 0);
    corner.traverse(node => {
      if (node instanceof Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.userData = { ...node.userData, owner: 'goal-a', visualOnly: true, collision: false };
        visualMeshCount++;
      }
    });
    root.add(corner);

    const wall = templates.wall.clone(true);
    wall.name = `goal-a/${layer}/fractured-wall-detail`;
    wall.scale.setScalar(scale * .74);
    wall.position.set(.48, 0, .22);
    wall.rotation.y = Math.PI;
    wall.traverse(node => {
      if (node instanceof Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.userData = { ...node.userData, owner: 'goal-a', visualOnly: true, collision: false };
        visualMeshCount++;
      }
    });
    root.add(wall);

    const fissureMesh = new Mesh(fissure, fissureMaterial);
    fissureMesh.name = `goal-a/${layer}/rock-fissures`;
    fissureMesh.position.set(.50, .67, .34);
    fissureMesh.userData = { owner: 'goal-a', visualOnly: true, collision: false, interaction: false };
    root.add(fissureMesh);
    visualMeshCount++;

    const ore = new InstancedMesh(oreGeometry, oreMaterial, 3);
    ore.name = `goal-a/${layer}/exposed-ore-flecks`;
    ore.userData = { owner: 'goal-a', visualOnly: true, collision: false, interaction: false };
    const flecks: readonly (readonly [number, number, number, number])[] = [
      [.34, .55, .37, .72], [.48, .48, .37, 1], [.60, .43, .37, .66],
    ];
    flecks.forEach(([x, y, z, size], index) => {
      scaleMatrix.makeScale(size, size * 1.35, size);
      scaleMatrix.setPosition(x, y, z);
      ore.setMatrixAt(index, scaleMatrix);
    });
    ore.instanceMatrix.needsUpdate = true;
    root.add(ore);
    visualMeshCount++;

    target.add(root);
    ownedRoots.push(root);
    mountedLayers.push(layer);
  }

  let disposed = false;
  return Object.freeze({
    kind: 'ready' as const,
    mountedLayers: Object.freeze(mountedLayers),
    visualMeshCount,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const root of ownedRoots) {
        root.traverse(node => { if (node instanceof InstancedMesh) node.dispose(); });
        root.removeFromParent();
        root.clear();
      }
      fissure.dispose();
      fissureMaterial.dispose();
      oreGeometry.dispose();
      oreMaterial.dispose();
    },
  });
}

/** Atomic registration helper for a complete four-layer Goal-A dressing set. */
export function mountGoalACaveDetailSet(
  mounts: readonly GoalACaveDetailMount[],
  templates: GoalACaveDetailTemplates,
): GoalACaveDetailResult | { kind: 'unavailable' } {
  if (!validateMounts(mounts, true)) return { kind: 'unavailable' };
  return mountGoalACaveDetailLayers(mounts, templates);
}
