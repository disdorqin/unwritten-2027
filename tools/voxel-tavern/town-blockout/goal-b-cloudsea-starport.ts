import {
  BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, type Material,
} from 'three';

export type GoalBStarportSupportSampler = (east: number, north: number) => number | undefined;
export type GoalBStarportOptions = Readonly<{
  /** Exact existing cloud-sea station anchor supplied by the host; never guessed by this module. */
  center: Readonly<{ east: number; north: number }>;
  supportAt: GoalBStarportSupportSampler;
  maxSlopeDegrees?: number;
}>;

export const goalBStarportSpec = Object.freeze({
  width: 64,
  depth: 64,
  runwayLength: 40,
  runwayWidth: 4,
  /** Preserve the surveyed north-terrace flight axis relative to the 320/670 apron anchor. */
  runwayStartEastOffset: 10,
  runwayEndEastOffset: -30,
  runwayNorthOffset: -8,
  supportSampleSpacing: 1,
  defaultMaxSlopeDegrees: 6,
  parts: Object.freeze(['snow-wing', 'booster', 'navigation-core'] as const),
});

export type GoalBStarportAssemblyPart = typeof goalBStarportSpec.parts[number];
export type GoalBStarportMarkerId = 'wind-sock' | 'rest-point' | 'wing-rack' | 'assembly' | 'viewing' | 'return';

const half = goalBStarportSpec.width / 2;
const runwayHalfWidth = goalBStarportSpec.runwayWidth / 2;

function finite(value: number, name: string) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite.`);
}

function slopeAt(sampler: GoalBStarportSupportSampler, east: number, north: number) {
  const west = sampler(east - .5, north);
  const eastHeight = sampler(east + .5, north);
  const south = sampler(east, north - .5);
  const northHeight = sampler(east, north + .5);
  if (![west, eastHeight, south, northHeight].every(Number.isFinite)) return Number.POSITIVE_INFINITY;
  const riseEast = eastHeight! - west!;
  const riseNorth = northHeight! - south!;
  return Math.atan(Math.hypot(riseEast, riseNorth)) * 180 / Math.PI;
}

/**
 * GB03 local 64×64 m cloud-sea apron. The canonical Goal-A sampler is the only
 * source of elevation; this object creates no terrain engine, transfer, or
 * resource authority. Its 40×4 m runway is centered and stays unobstructed.
 */
export function createGoalBCloudSeaStarport(options: GoalBStarportOptions) {
  if (!options || typeof options.supportAt !== 'function') throw new TypeError('Goal-A supportAt sampler is required.');
  const center = options.center;
  if (!center) throw new TypeError('The frozen Goal-B starport center must be supplied by the host.');
  finite(center.east, 'center.east'); finite(center.north, 'center.north');
  const maxSlope = options.maxSlopeDegrees ?? goalBStarportSpec.defaultMaxSlopeDegrees;
  if (!Number.isFinite(maxSlope) || maxSlope <= 0 || maxSlope > 20) throw new RangeError('maxSlopeDegrees must be in (0, 20].');

  // Sample every metre across the complete footprint. Missing or discontinuous
  // Goal-A support fails closed before any mesh or walkability contract exists.
  const side = goalBStarportSpec.width / goalBStarportSpec.supportSampleSpacing + 1;
  const heights = new Float32Array(side * side);
  const at = (i: number, j: number) => j * side + i;
  for (let j = 0; j < side; j++) {
    const north = center.north - half + j * goalBStarportSpec.supportSampleSpacing;
    for (let i = 0; i < side; i++) {
      const east = center.east - half + i * goalBStarportSpec.supportSampleSpacing;
      const y = options.supportAt(east, north);
      if (!Number.isFinite(y)) throw new Error(`Canonical terrain support missing at apron sample (${east}, ${north}).`);
      heights[at(i, j)] = y!;
    }
  }
  const maxLocalSlope = Math.tan(maxSlope * Math.PI / 180);
  let sampledMaxSlope = 0;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    if (i + 1 < side && Math.abs(heights[at(i + 1, j)]! - heights[at(i, j)]!) > maxLocalSlope * goalBStarportSpec.supportSampleSpacing) {
      throw new Error(`Canonical terrain grade exceeds ${maxSlope}° across apron east-west at grid (${i}, ${j}).`);
    }
    if (j + 1 < side && Math.abs(heights[at(i, j + 1)]! - heights[at(i, j)]!) > maxLocalSlope * goalBStarportSpec.supportSampleSpacing) {
      throw new Error(`Canonical terrain grade exceeds ${maxSlope}° across apron north-south at grid (${i}, ${j}).`);
    }
    if (i + 1 < side) sampledMaxSlope = Math.max(sampledMaxSlope,
      Math.atan(Math.abs(heights[at(i + 1, j)]! - heights[at(i, j)]!) / goalBStarportSpec.supportSampleSpacing) * 180 / Math.PI);
    if (j + 1 < side) sampledMaxSlope = Math.max(sampledMaxSlope,
      Math.atan(Math.abs(heights[at(i, j + 1)]! - heights[at(i, j)]!) / goalBStarportSpec.supportSampleSpacing) * 180 / Math.PI);
  }

  const group = new Group();
  group.name = 'goal-b-cloudsea-starport-apron';
  group.position.set(center.east, 0, -center.north);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const ground = new BufferGeometry();
  geometries.add(ground);
  const positions = new Float32Array(side * side * 3);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const index = at(i, j);
    positions[index * 3] = -half + i;
    positions[index * 3 + 1] = heights[index]!;
    positions[index * 3 + 2] = half - j;
  }
  const indices: number[] = [];
  for (let j = 0; j < side - 1; j++) for (let i = 0; i < side - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    indices.push(a, c, b, b, c, d);
  }
  ground.setAttribute('position', new Float32BufferAttribute(positions, 3));
  ground.setIndex(indices);
  ground.computeVertexNormals();
  const groundMaterial = new MeshStandardMaterial({ color: 0x777f78, roughness: .96, metalness: .02, side: 2 });
  materials.add(groundMaterial);
  const groundMesh = new Mesh(ground, groundMaterial);
  groundMesh.name = 'goal-b-starport-sampled-ground';
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const runwayMaterial = new MeshStandardMaterial({ color: 0x33434a, roughness: .88, metalness: .16 });
  const markingMaterial = new MeshStandardMaterial({ color: 0xd9cda7, roughness: .9, emissive: 0x17130b });
  const markerMaterial = new MeshStandardMaterial({ color: 0x748188, roughness: .86, metalness: .2 });
  const brassMaterial = new MeshStandardMaterial({ color: 0xa88a58, roughness: .7, metalness: .38 });
  const restMaterial = new MeshStandardMaterial({ color: 0x7e7a70, roughness: .93 });
  for (const material of [runwayMaterial, markingMaterial, markerMaterial, brassMaterial, restMaterial]) materials.add(material);

  const sample = (east: number, north: number) => {
    const height = options.supportAt(east, north);
    return Number.isFinite(height) ? height! : undefined;
  };
  const localSample = (east: number, north: number) => sample(center.east + east, center.north + north);
  const runway = new Mesh(new BufferGeometry(), runwayMaterial);
  geometries.add(runway.geometry);
  const runwayPositions = new Float32Array(41 * 2 * 3);
  const runwayIndices: number[] = [];
  const runwayStartEast = goalBStarportSpec.runwayStartEastOffset;
  const runwayEndEast = goalBStarportSpec.runwayEndEastOffset;
  const runwayNorth = goalBStarportSpec.runwayNorthOffset;
  for (let i = 0; i <= 40; i++) {
    const east = runwayStartEast + (runwayEndEast - runwayStartEast) * i / 40;
    const north = runwayNorth;
    const left = localSample(east, north - runwayHalfWidth);
    const right = localSample(east, north + runwayHalfWidth);
    if (left === undefined || right === undefined) throw new Error(`Canonical support missing across runway at east=${east}.`);
    // Surface matches the same 1 m sampled mesh edge; slight offset avoids z-fighting.
    const index = i * 6;
    runwayPositions[index] = east; runwayPositions[index + 1] = left + .015; runwayPositions[index + 2] = -(north - runwayHalfWidth);
    runwayPositions[index + 3] = east; runwayPositions[index + 4] = right + .015; runwayPositions[index + 5] = -(north + runwayHalfWidth);
    if (i < 40) runwayIndices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  runway.geometry.setAttribute('position', new Float32BufferAttribute(runwayPositions, 3));
  runway.geometry.setIndex(runwayIndices);
  runway.geometry.computeVertexNormals();
  runway.name = 'goal-b-starport-runway-40x4';
  group.add(runway);

  // Dashed center line: one instanced draw call, sampled exactly along the apron.
  const dashGeometry = new CylinderGeometry(.045, .045, .018, 6);
  geometries.add(dashGeometry);
  const dashes = new InstancedMesh(dashGeometry, markingMaterial, 16);
  dashes.name = 'goal-b-starport-runway-center-dashes';
  const transform = new Object3D();
  for (let i = 0; i < 16; i++) {
    const fraction = (i + 1) / 17;
    const east = runwayStartEast + (runwayEndEast - runwayStartEast) * fraction;
    const y = localSample(east, runwayNorth);
    if (y === undefined) throw new Error(`Canonical runway support missing below dash ${i}.`);
    transform.position.set(east, y + .035, -runwayNorth);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    dashes.setMatrixAt(i, transform.matrix);
  }
  dashes.instanceMatrix.needsUpdate = true;
  group.add(dashes);

  const unit = new Mesh(new CylinderGeometry(.12, .17, 1, 8), markerMaterial);
  geometries.add(unit.geometry);
  const addPost = (name: string, east: number, north: number, height: number, material = markerMaterial) => {
    const y = localSample(east, north);
    if (y === undefined) throw new Error(`Canonical support missing below ${name}.`);
    const mesh = new Mesh(unit.geometry, material);
    mesh.name = name;
    mesh.scale.y = height;
    mesh.position.set(east, y + height / 2, -north);
    group.add(mesh);
    return mesh;
  };
  const localMarkers: ReadonlyArray<{ id: GoalBStarportMarkerId; east: number; north: number; label: string }> = [
    { id: 'wind-sock', east: 0, north: 23, label: '风袋' },
    { id: 'rest-point', east: -23, north: -20, label: '休整等候点' },
    { id: 'wing-rack', east: -23, north: 20, label: '雪翼架' },
    { id: 'assembly', east: 21, north: 19, label: '三件装配台' },
    { id: 'viewing', east: 23, north: -20, label: '围观位' },
    { id: 'return', east: -25, north: -27, label: '回程落点标记' },
  ];
  const markers: ReadonlyArray<{ id: GoalBStarportMarkerId; east: number; north: number; label: string }> =
    localMarkers.map(marker => Object.freeze({ ...marker, east: center.east + marker.east, north: center.north + marker.north }));
  for (const marker of markers) {
    const e = marker.east - center.east, n = marker.north - center.north;
    const y = localSample(e, n);
    if (y === undefined) throw new Error(`Canonical support missing below marker ${marker.id}.`);
    if (marker.id === 'wind-sock') {
      addPost('goal-b-starport-wind-sock-mast', e, n, 4.2, brassMaterial);
      const sock = new Mesh(new CylinderGeometry(.025, .08, 1.6, 5), markingMaterial);
      geometries.add(sock.geometry); sock.name = 'goal-b-starport-wind-sock-cloth';
      sock.rotation.z = Math.PI / 2; sock.position.set(e + .8, y + 4.0, -n); group.add(sock);
    } else if (marker.id === 'rest-point' || marker.id === 'viewing') {
      const bench = new Mesh(new CylinderGeometry(.32, .36, .42, 8), restMaterial);
      geometries.add(bench.geometry); bench.name = `goal-b-starport-${marker.id}-seat`;
      bench.position.set(e, y + .21, -n); group.add(bench);
    } else if (marker.id === 'wing-rack') {
      addPost('goal-b-starport-snow-wing-rack-post-a', e - 1.2, n, 2.1, markerMaterial);
      addPost('goal-b-starport-snow-wing-rack-post-b', e + 1.2, n, 2.1, markerMaterial);
    } else if (marker.id === 'assembly') {
      const slotGeometry = new CylinderGeometry(.46, .5, .08, 12);
      geometries.add(slotGeometry);
      for (let i = 0; i < goalBStarportSpec.parts.length; i++) {
        const part = goalBStarportSpec.parts[i]!;
        const slot = new Mesh(slotGeometry, brassMaterial);
        slot.name = `goal-b-starport-assembly-slot-${part}`;
        slot.position.set(e - 1.2 + i * 1.2, y + .04, -n);
        group.add(slot);
      }
    } else {
      const returnMarker = new Mesh(new CylinderGeometry(.75, .9, .12, 12), brassMaterial);
      geometries.add(returnMarker.geometry); returnMarker.name = 'goal-b-starport-return-marker-visual-only';
      returnMarker.position.set(e, y + .06, -n); group.add(returnMarker);
    }
    const pin = new Mesh(new CylinderGeometry(.08, .11, .42, 6), markerMaterial);
    geometries.add(pin.geometry); pin.name = `goal-b-starport-marker-${marker.id}`;
    pin.position.set(e, y + .21, -n); group.add(pin);
  }

  let disposed = false;
  function supportAt(east: number, north: number) {
    if (disposed || !Number.isFinite(east) || !Number.isFinite(north)) return undefined;
    const dx = east - center.east, dn = north - center.north;
    if (Math.abs(dx) > half || Math.abs(dn) > half) return undefined;
    const height = options.supportAt(east, north);
    if (!Number.isFinite(height)) return undefined;
    return height;
  }
  function isWalkable(east: number, north: number, radius = .27) {
    if (!Number.isFinite(radius) || radius < 0) return false;
    const dx = east - center.east, dn = north - center.north;
    if (Math.abs(dx) + radius > half || Math.abs(dn) + radius > half) return false;
    const height = supportAt(east, north);
    return height !== undefined && slopeAt(options.supportAt, east, north) <= maxSlope;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometries.clear(); materials.clear();
  }

  return {
    group,
    center: Object.freeze({ ...center }),
    markers,
    runway: Object.freeze({ length: goalBStarportSpec.runwayLength, width: goalBStarportSpec.runwayWidth,
      start: Object.freeze({ east: center.east + goalBStarportSpec.runwayStartEastOffset,
        north: center.north + goalBStarportSpec.runwayNorthOffset }),
      end: Object.freeze({ east: center.east + goalBStarportSpec.runwayEndEastOffset,
        north: center.north + goalBStarportSpec.runwayNorthOffset }) }),
    parts: goalBStarportSpec.parts,
    supportAt,
    isWalkable,
    maxTerrainSlopeDegrees: sampledMaxSlope,
    dispose,
  };
}
