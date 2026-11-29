import {
  Color, DodecahedronGeometry, Group, InstancedMesh, MeshStandardMaterial, Object3D,
} from 'three';

export type GoalBCloudSeaBodyOptions = Readonly<{
  center?: Readonly<{ east: number; north: number }>;
  seed?: number;
  /** A stable sampling pitch. Smaller pitches add clouds without changing the cloud envelope. */
  cellSize?: number;
}>;

export type GoalBCloudBodyLayerId = 'sea' | 'surge' | 'cloud-feet';

export const goalBCloudSeaBodySpec = Object.freeze({
  bandMin: 380,
  bandMax: 560,
  radius: 720,
  defaultCellSize: 80,
  maxPuffsPerLayer: 2_048,
  layerIds: Object.freeze(['sea', 'surge', 'cloud-feet'] as const),
});

type Puff = Readonly<{
  east: number;
  north: number;
  height: number;
  radius: number;
  verticalRadius: number;
  tint: number;
  yaw: number;
}>;

type LayerProfile = Readonly<{
  id: GoalBCloudBodyLayerId;
  baseY: number;
  ySpread: number;
  radiusMin: number;
  radiusMax: number;
  heightScale: number;
  opacity: number;
  colors: readonly number[];
  clusterMin: number;
  clusterMax: number;
  edgeSkip: number;
}>;

const profiles: readonly LayerProfile[] = [
  {
    id: 'sea', baseY: 398, ySpread: 6, radiusMin: 16, radiusMax: 38, heightScale: .25,
    opacity: .74, colors: [0xf0f4f2, 0xe4e9e7, 0xd9e0df], clusterMin: 5, clusterMax: 8, edgeSkip: .56,
  },
  {
    id: 'surge', baseY: 470, ySpread: 22, radiusMin: 13, radiusMax: 35, heightScale: .48,
    opacity: .66, colors: [0xe2e9eb, 0xd2dce0, 0xc4d0d6], clusterMin: 4, clusterMax: 7, edgeSkip: .68,
  },
  {
    id: 'cloud-feet', baseY: 544, ySpread: 13, radiusMin: 10, radiusMax: 29, heightScale: .34,
    opacity: .5, colors: [0xcbd9e3, 0xbacbd8, 0xaec0d0], clusterMin: 3, clusterMax: 6, edgeSkip: .76,
  },
];

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1_664_525) + 1_013_904_223) >>> 0;
    return value / 0x1_0000_0000;
  };
}

function validate(options: GoalBCloudSeaBodyOptions) {
  const east = options.center?.east ?? 0;
  const north = options.center?.north ?? 0;
  const seed = options.seed ?? 0x434c4f55;
  const cellSize = options.cellSize ?? goalBCloudSeaBodySpec.defaultCellSize;
  if (![east, north].every(Number.isFinite)) throw new RangeError('Cloud center must be finite.');
  if (!Number.isSafeInteger(seed)) throw new RangeError('Cloud seed must be a safe integer.');
  if (!Number.isFinite(cellSize) || cellSize < 48 || cellSize > 160) {
    throw new RangeError('Cloud body cellSize must be between 48 m and 160 m.');
  }
  return { east, north, seed: seed >>> 0, cellSize };
}

function createPuffs(profile: LayerProfile, centerEast: number, centerNorth: number, cellSize: number, seed: number) {
  const random = seededRandom(seed ^ Math.imul(profile.id === 'sea' ? 1 : profile.id === 'surge' ? 2 : 3, 0x9e3779b9));
  const puffs: Puff[] = [];
  const cells = Math.ceil(goalBCloudSeaBodySpec.radius / cellSize);
  for (let gridN = -cells; gridN <= cells; gridN++) {
    for (let gridE = -cells; gridE <= cells; gridE++) {
      const anchorEast = centerEast + gridE * cellSize + (random() - .5) * cellSize * .38;
      const anchorNorth = centerNorth + gridN * cellSize + (random() - .5) * cellSize * .38;
      const radial = Math.hypot(anchorEast - centerEast, anchorNorth - centerNorth) / goalBCloudSeaBodySpec.radius;
      if (radial >= 1 || random() < profile.edgeSkip * radial) continue;

      const count = profile.clusterMin + Math.floor(random() * (profile.clusterMax - profile.clusterMin + 1));
      const centerRadius = profile.radiusMin + random() * (profile.radiusMax - profile.radiusMin);
      const clusterY = profile.baseY + (random() - .5) * profile.ySpread;
      for (let index = 0; index < count; index++) {
        // The first puff anchors a softly domed cluster; subsequent puffs overlap it,
        // avoiding the isolated bead/snowball look of evenly spaced particles.
        const angle = random() * Math.PI * 2;
        const ring = index === 0 ? 0 : .27 + random() * .43;
        const radius = centerRadius * (.6 + random() * .58);
        const edgeScale = Math.max(.34, 1 - radial * .48);
        const puff: Puff = {
          east: anchorEast + Math.cos(angle) * centerRadius * ring,
          north: anchorNorth + Math.sin(angle) * centerRadius * ring,
          height: Math.max(goalBCloudSeaBodySpec.bandMin, Math.min(goalBCloudSeaBodySpec.bandMax,
            clusterY + (random() - .5) * profile.ySpread * .42)),
          radius: radius * edgeScale,
          verticalRadius: radius * profile.heightScale * (.72 + random() * .55) * edgeScale,
          tint: profile.colors[Math.floor(random() * profile.colors.length)]!,
          yaw: random() * Math.PI * 2,
        };
        if (puffs.length < goalBCloudSeaBodySpec.maxPuffsPerLayer) puffs.push(puff);
      }
    }
  }
  return puffs;
}

function createCloudFall(centerEast: number, centerNorth: number, seed: number) {
  const random = seededRandom(seed ^ 0x534f5554);
  const puffs: Puff[] = [];
  // Two narrow cloud streams spill from the southern saddle. They remain within
  // the cloud band and are visual flow cues, not a physical waterfall or landing.
  for (const side of [-1, 1]) {
    for (let segment = 0; segment < 9; segment++) {
      const t = segment / 8;
      const centerY = 466 - t * 84;
      const east = centerEast + side * (250 + Math.sin(t * Math.PI) * 35);
      const north = centerNorth - 555 - t * 38;
      const count = 5 + Math.floor(random() * 3);
      for (let index = 0; index < count; index++) {
        const angle = random() * Math.PI * 2;
        const radius = 13 + random() * 19;
        puffs.push({
          east: east + Math.cos(angle) * (12 + random() * 16),
          north: north + Math.sin(angle) * 9,
          height: Math.max(goalBCloudSeaBodySpec.bandMin, centerY + (random() - .5) * 11),
          radius,
          verticalRadius: radius * (.58 + random() * .3),
          tint: random() > .5 ? 0xd8e1e3 : 0xcbd8dd,
          yaw: random() * Math.PI * 2,
        });
      }
    }
  }
  return puffs;
}

function meshForPuffs(
  id: string,
  puffs: readonly Puff[],
  geometry: DodecahedronGeometry,
  opacity: number,
  group: Group,
) {
  const material = new MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, flatShading: true,
    transparent: true, opacity, depthWrite: false, vertexColors: true,
  });
  const mesh = new InstancedMesh(geometry, material, puffs.length);
  mesh.name = `goal-b-cloudsea-${id}`;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.userData = { visualOnly: true, support: false, collision: false, raycast: false, puffCount: puffs.length };
  mesh.raycast = () => undefined;
  const transform = new Object3D();
  const color = new Color();
  puffs.forEach((puff, index) => {
    transform.position.set(puff.east, puff.height, -puff.north);
    transform.rotation.set(0, puff.yaw, 0);
    transform.scale.set(puff.radius, puff.verticalRadius, puff.radius);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, color.setHex(puff.tint));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

/**
 * Low-poly, deterministic 3D cloud pillows for Goal-B's cloud band. Three
 * instanced strata and one southern cascade use shared geometry/material
 * budgets. Every instance is visual-only: it cannot support, block, or raycast.
 */
export function createGoalBCloudSeaBody(options: GoalBCloudSeaBodyOptions = {}) {
  const { east, north, seed, cellSize } = validate(options);
  const group = new Group();
  group.name = 'goal-b-cloudsea-body';
  group.userData = { visualOnly: true, support: false, collision: false, raycast: false };
  const geometry = new DodecahedronGeometry(1, 0);
  const strata = profiles.map(profile => {
    const puffs = createPuffs(profile, east, north, cellSize, seed);
    const mesh = meshForPuffs(profile.id, puffs, geometry, profile.opacity, group);
    return Object.freeze({ id: profile.id, mesh, puffCount: puffs.length });
  });
  const cascadePuffs = createCloudFall(east, north, seed);
  const cascade = meshForPuffs('southern-cloud-fall', cascadePuffs, geometry, .46, group);
  // Keep immutable cascade transforms so the scene can animate the cloud fall
  // without rebuilding its shared mesh/materials or affecting collision.
  const cascadeBase = cascadePuffs.map((puff, index) => Object.freeze({
      east: puff.east, height: puff.height, north: puff.north,
      radius: puff.radius, verticalRadius: puff.verticalRadius,
      phase: (index * 2.399963 + seed * .0001) % (Math.PI * 2),
      drift: .55 + (index % 5) * .17,
    }));
  const meshes = Object.freeze([...strata.map(layer => layer.mesh), cascade]);
  let disposed = false;

  function update(timeSeconds: number) {
    if (disposed || !Number.isFinite(timeSeconds)) return;
    const transform = new Object3D();
    cascadeBase.forEach((puff, index) => {
      const phase = timeSeconds * .19 + puff.phase;
      transform.position.set(
        puff.east + Math.sin(phase) * puff.drift,
        puff.height - ((timeSeconds * .72 + puff.phase) % 7.5) * .08,
        -puff.north + Math.cos(phase * .67) * puff.drift * .38,
      );
      transform.rotation.set(0, phase * .08, Math.sin(phase * .5) * .012);
      transform.scale.set(puff.radius, puff.verticalRadius, puff.radius);
      transform.updateMatrix();
      cascade.setMatrixAt(index, transform.matrix);
    });
    cascade.instanceMatrix.needsUpdate = true;
    cascade.computeBoundingSphere();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    for (const mesh of meshes) mesh.material.dispose();
    geometry.dispose();
    group.clear();
  }

  return Object.freeze({
    group,
    strata: Object.freeze(strata),
    cascade,
    puffCount: strata.reduce((sum, layer) => sum + layer.puffCount, 0) + cascadePuffs.length,
    supportAt: (_east: number, _north: number) => undefined,
    isWalkable: (_east: number, _north: number) => false,
    blocked: (_from: unknown, _to: unknown) => false,
    update,
    dispose,
  });
}
