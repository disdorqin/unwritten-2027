import { BufferGeometry, Color, Float32BufferAttribute, Group, Points, ShaderMaterial, Vector2 } from 'three';

export type GoalBCloudLayerId = 'sea' | 'surge' | 'cloud-feet';
export type GoalBCloudSeaOptions = Readonly<{
  center?: Readonly<{ east: number; north: number }>;
  altitudes?: Readonly<Record<GoalBCloudLayerId, number>>;
  seed?: number;
  cellsPerSide?: number;
}>;
export type GoalBSkyState = Readonly<{ daylight: number; goldenHour?: number }>;

export const goalBCloudSeaSpec = Object.freeze({
  defaultAltitudes: Object.freeze({ sea: 392, surge: 476, 'cloud-feet': 548 }),
  horizontalRadius: 720,
  defaultCellsPerSide: 28,
  maxPointsPerLayer: 1_024,
  maxVisiblePointSize: 128,
  layerOrder: Object.freeze(['sea', 'surge', 'cloud-feet'] as const),
});

const vertexShader = /* glsl */`
  attribute float aSize;
  attribute float aOpacity;
  attribute float aPhase;
  uniform float uTime;
  uniform vec2 uDrift;
  varying float vOpacity;
  void main() {
    vec3 animated = position;
    float phase = aPhase + uTime * 0.07;
    animated.x += uDrift.x * uTime + sin(phase) * 1.8;
    animated.z += uDrift.y * uTime + cos(phase * 0.71) * 1.8;
    animated.y += sin(phase * 0.4) * 1.1;
    vec4 mvPosition = modelViewMatrix * vec4(animated, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(aSize * 260.0 / max(1.0, -mvPosition.z), 1.0, 128.0);
    vOpacity = aOpacity;
  }
`;

const fragmentShader = /* glsl */`
  uniform vec3 uTint;
  uniform float uOpacity;
  varying float vOpacity;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r = length(q);
    float alpha = (1.0 - smoothstep(0.48, 1.0, r)) * vOpacity * uOpacity;
    if (alpha < 0.008) discard;
    float silverEdge = 1.0 - smoothstep(0.25, 0.95, r);
    gl_FragColor = vec4(uTint * (0.9 + silverEdge * 0.16), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

type LayerBuild = Readonly<{
  id: GoalBCloudLayerId;
  altitude: number;
  index: number;
  side: number;
  seed: number;
  centerEast: number;
  centerNorth: number;
}>;

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function positiveFinite(value: number, name: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be finite and > 0`);
}

function makeLayer({ id, altitude, index, side, seed, centerEast, centerNorth }: LayerBuild) {
  const random = seededRandom(seed ^ (index * 0x9e3779b9));
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const opacities = new Float32Array(count);
  const phases = new Float32Array(count);
  const step = goalBCloudSeaSpec.horizontalRadius * 2 / side;
  let cursor = 0;
  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const east = centerEast - goalBCloudSeaSpec.horizontalRadius + (x + 0.2 + random() * 0.6) * step;
      const north = centerNorth - goalBCloudSeaSpec.horizontalRadius + (z + 0.2 + random() * 0.6) * step;
      const radial = Math.hypot(east - centerEast, north - centerNorth) / (goalBCloudSeaSpec.horizontalRadius * 1.42);
      const patch = random();
      const skip = radial > 1 || patch < (index === 0 ? 0.08 : index === 1 ? 0.14 : 0.22);
      positions[cursor * 3] = east;
      positions[cursor * 3 + 1] = Math.max(380, Math.min(560,
        altitude + (random() - 0.5) * (index === 0 ? 5 : 17)));
      positions[cursor * 3 + 2] = -north;
      sizes[cursor] = 28 + random() * (index === 0 ? 52 : 84);
      opacities[cursor] = skip ? 0 : 0.22 + random() * (index === 0 ? 0.34 : 0.55);
      phases[cursor] = random() * Math.PI * 2;
      cursor++;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aOpacity', new Float32BufferAttribute(opacities, 1));
  geometry.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));
  geometry.computeBoundingSphere();
  const uniforms = {
    uTime: { value: 0 },
    uDrift: { value: new Vector2(index === 1 ? -0.35 : 0.28, index === 2 ? -0.16 : 0.1) },
    uTint: { value: new Color(index === 0 ? '#eaf3f4' : index === 1 ? '#d8e5eb' : '#cbdbe6') },
    uOpacity: { value: index === 0 ? 0.62 : 0.78 },
  };
  const material = new ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false,
    depthTest: true, fog: false, toneMapped: true,
  });
  const points = new Points(geometry, material);
  points.name = `goal-b-cloudsea-${id}`;
  points.frustumCulled = false;
  points.renderOrder = 3 + index;
  points.userData = { visualOnly: true, collision: false, support: false, layer: id, pointCount: count };
  // Cloud puffs are visual particles only and must never be raycast as a landing surface.
  points.raycast = () => undefined;
  return { points, uniforms, geometry, material, count };
}

/**
 * Lightweight, non-collidable cloud-sea strata for Goal-B's 380–560 m band.
 * This owns visual particles only: it has no terrain sampler, support surface,
 * collider, authority, or world-generation logic.
 */
export function createGoalBCloudSeaSky(options: GoalBCloudSeaOptions = {}) {
  const side = options.cellsPerSide ?? goalBCloudSeaSpec.defaultCellsPerSide;
  if (!Number.isInteger(side) || side < 4 || side > 32) {
    throw new RangeError('Cloud cellsPerSide must be an integer from 4 through 32.');
  }
  const total = side * side;
  if (total > goalBCloudSeaSpec.maxPointsPerLayer) throw new RangeError('Cloud layer exceeds the bounded point count.');
  const seed = options.seed ?? 0x53454142;
  if (!Number.isSafeInteger(seed)) throw new RangeError('Cloud seed must be a safe integer.');
  const centerEast = options.center?.east ?? 0;
  const centerNorth = options.center?.north ?? 0;
  if (!Number.isFinite(centerEast) || !Number.isFinite(centerNorth)) throw new RangeError('Cloud center must be finite.');
  const altitudes = options.altitudes ?? goalBCloudSeaSpec.defaultAltitudes;
  for (const id of goalBCloudSeaSpec.layerOrder) positiveFinite(altitudes[id], `altitudes.${id}`);
  if (!(altitudes.sea < altitudes.surge && altitudes.surge < altitudes['cloud-feet'])) {
    throw new RangeError('Cloud strata must be vertically ordered from sea to cloud feet.');
  }
  if (altitudes.sea < 380 || altitudes['cloud-feet'] > 560) {
    throw new RangeError('Goal-B cloud strata must remain inside the frozen 380–560 m cloud-sea band.');
  }

  const group = new Group();
  group.name = 'goal-b-cloudsea-sky';
  const layers = goalBCloudSeaSpec.layerOrder.map((id, index) => makeLayer({
    id, altitude: altitudes[id], index, side, seed, centerEast, centerNorth,
  }));
  for (const layer of layers) group.add(layer.points);

  const dayTints = ['#eaf3f4', '#d8e5eb', '#cbdbe6'].map(color => new Color(color));
  const goldTints = ['#f2d3a0', '#d6b988', '#d7c29c'].map(color => new Color(color));
  const nightTints = ['#657c96', '#52677f', '#718198'].map(color => new Color(color));
  let daylight = 1;
  let goldenHour = 0;
  let lastNow: number | undefined;
  let disposed = false;
  const smoothingMs = 12_000;

  function update(nowMs: number, state: GoalBSkyState) {
    if (disposed) throw new Error('Goal-B cloud sea has been disposed.');
    if (!Number.isFinite(nowMs)) throw new RangeError('Cloud time must be finite.');
    if (!Number.isFinite(state.daylight) || state.daylight < 0 || state.daylight > 1) {
      throw new RangeError('Sky daylight must be between 0 and 1.');
    }
    const requestedGolden = state.goldenHour ?? 0;
    if (!Number.isFinite(requestedGolden) || requestedGolden < 0 || requestedGolden > 1) {
      throw new RangeError('Golden-hour blend must be between 0 and 1.');
    }
    const dt = lastNow === undefined ? 0 : Math.max(0, Math.min(5_000, nowMs - lastNow));
    lastNow = nowMs;
    const blend = 1 - Math.exp(-dt / smoothingMs);
    daylight += (state.daylight - daylight) * blend;
    goldenHour += (requestedGolden - goldenHour) * blend;
    for (const [index, layer] of layers.entries()) {
      layer.uniforms.uTime.value = Math.max(0, nowMs) / 1000;
      const color = nightTints[index]!.clone().lerp(dayTints[index]!, daylight)
        .lerp(goldTints[index]!, goldenHour * 0.62);
      layer.uniforms.uTint.value.copy(color);
      layer.uniforms.uOpacity.value = (0.52 + daylight * 0.18 + goldenHour * 0.08) * (index === 0 ? 0.88 : 1);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const layer of layers) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
    group.clear();
  }

  return {
    group,
    layerPointCount: total,
    pointCount: total * layers.length,
    layers: layers.map(({ points, count }) => ({ id: points.userData.layer as GoalBCloudLayerId, count, points })),
    supportAt: (_east: number, _north: number) => undefined,
    isWalkable: (_east: number, _north: number) => false,
    update,
    dispose,
  };
}
