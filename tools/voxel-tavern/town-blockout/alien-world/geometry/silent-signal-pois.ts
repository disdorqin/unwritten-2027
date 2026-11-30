import {
  Box3, BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, TorusGeometry, Vector3,
} from 'three';
import {industrialSurface} from './industrial-surface.js';
import {createKenneyStationKit} from './kenney-station-kit.js';

export interface SilentSize { readonly east: number; readonly height: number; readonly north: number }

/** Axis-aligned solid used by the host adapter; center is local E/Y/-N metres. */
export interface SilentCollisionBox {
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  /** Optional local Y rotation for faceted/rotated structural walls. */
  readonly yaw?: number;
  readonly role: 'support' | 'blocker';
}

export interface SilentPoiAsset {
  readonly id: string;
  /** Group origin is the asset's ground-plane center; units are metres, Y up, Z = -north. */
  readonly group: Group;
  readonly size: SilentSize;
  readonly collision: readonly SilentCollisionBox[];
  /** For bowl/ramp assets, this exact visible triangulation is the support/collision authority. */
  readonly supportGeometry?: BufferGeometry;
  dispose(): void;
}

export interface CraterTerrainContext {
  readonly centerEast: number;
  readonly centerNorth: number;
  readonly sampleHeight: (east: number, north: number) => number;
}

const MAT = {
  basalt: new MeshStandardMaterial({ color: '#414d59', roughness: 0.94, flatShading: true }),
  shadow: new MeshStandardMaterial({ color: '#2b3541', roughness: 0.91, flatShading: true }),
  silver: new MeshStandardMaterial({ color: '#929ba7', metalness: 0.48, roughness: 0.57, flatShading: true }),
  pale: new MeshStandardMaterial({ color: '#bdc5ce', metalness: 0.36, roughness: 0.64, flatShading: true }),
  cold: new MeshStandardMaterial({ color: '#69c8d9', emissive: '#174552', emissiveIntensity: 0.42, metalness: 0.2, roughness: 0.38 }),
  darkGlass: new MeshStandardMaterial({ color: '#101e28', emissive: '#092c39', emissiveIntensity: 0.22, metalness: 0.5, roughness: 0.2 }),
};

function mesh<T extends BufferGeometry>(geometry: T, material: MeshStandardMaterial, at: readonly [number, number, number]): Mesh<T, MeshStandardMaterial> {
  const m = new Mesh(geometry, material);
  m.position.set(...at);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function box(group: Group, material: MeshStandardMaterial, at: readonly [number, number, number], size: readonly [number, number, number], rotationY = 0): void {
  const m = mesh(new BoxGeometry(...size), material, at);
  m.rotation.y = rotationY;
  group.add(m);
}

function cylinder(
  group: Group, material: MeshStandardMaterial, at: readonly [number, number, number],
  radiusTop: number, radiusBottom: number, height: number, sides = 8, rotation: readonly [number, number, number] = [0, 0, 0],
): void {
  const m = mesh(new CylinderGeometry(radiusTop, radiusBottom, height, sides, 1, false), material, at);
  m.rotation.set(...rotation);
  group.add(m);
}

function cone(group: Group, material: MeshStandardMaterial, at: readonly [number, number, number], radius: number, height: number, sides = 8): void {
  group.add(mesh(new ConeGeometry(radius, height, sides), material, at));
}

/** Small faceted radio dish: visible concave reflector, perimeter rib, feed arms, and receiver. */
function radioDish(
  group: Group, at: readonly [number, number, number], radius: number, direction = -Math.PI / 4,
): void {
  const radialSteps = 4, segments = 12, depth = radius * 0.26;
  const positions: number[] = [], indices: number[] = [],uv:number[]=[];
  for (let ring = 0; ring <= radialSteps; ring++) {
    const r = ring / radialSteps;
    for (let side = 0; side <= segments; side++) {
      const a = side / segments * Math.PI * 2;
      positions.push(Math.cos(a) * radius * r, Math.sin(a) * radius * r, depth * r * r);
      uv.push(.5+.5*Math.cos(a)*r,.5+.5*Math.sin(a)*r);
    }
  }
  const row = segments + 1;
  for (let ring = 0; ring < radialSteps; ring++) for (let side = 0; side < segments; side++) {
    const a = ring * row + side, b = a + 1, c = a + row, d = c + 1;
    // Reflector points along local +Z; keep the front-face winding toward the feed arms.
    // Omit zero-radius degenerate centre triangles; face the feed arms.
    if(ring>0)indices.push(a,c,b);
    indices.push(b,c,d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const reflector = mesh(geometry, MAT.pale, at);
  reflector.name='goal-a/silent-radio/concave-reflector';
  reflector.rotation.x = direction;
  group.add(reflector);
  const rim = mesh(new TorusGeometry(radius, 0.07, 4, segments), MAT.silver, at);
  rim.rotation.x = direction;
  group.add(rim);
  const origin = new Vector3(...at);
  const tilt = new Vector3(0, -Math.sin(direction), Math.cos(direction)).normalize();
  const focal = origin.clone().add(new Vector3(0, 0, depth + radius * 0.32).applyAxisAngle(new Vector3(1, 0, 0), direction));
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const edge = origin.clone().add(new Vector3(Math.cos(a) * radius * 0.84, Math.sin(a) * radius * 0.84, 0)
      .applyAxisAngle(new Vector3(1, 0, 0), direction));
    segment(group, MAT.silver, edge, focal, 0.045);
  }
  const receiver = mesh(new CylinderGeometry(radius * 0.07, radius * 0.09, radius * 0.4, 6), MAT.cold, [0, 0, 0]);
  receiver.position.copy(focal);
  receiver.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tilt);
  group.add(receiver);
}

function segment(group: Group, material: MeshStandardMaterial, start: Vector3, end: Vector3, thickness: number): void {
  const delta = end.clone().sub(start);
  const beam = mesh(new CylinderGeometry(thickness, thickness, delta.length(), 6), material, [0, 0, 0]);
  beam.position.copy(start).add(end).multiplyScalar(0.5);
  beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  group.add(beam);
}

function collider(
  center: readonly [number, number, number], size: readonly [number, number, number],
  role: SilentCollisionBox['role'], yaw?: number,
): SilentCollisionBox {
  return Object.freeze({ center, size, role, ...(yaw === undefined ? {} : { yaw }) });
}

function asset(
  id: string, group: Group, size: SilentSize, collision: SilentCollisionBox[], supportGeometry?: BufferGeometry,
): SilentPoiAsset {
  let disposed = false;
  return Object.freeze({
    id, group, size: Object.freeze(size), collision: Object.freeze(collision), supportGeometry,
    dispose() {
      if (disposed) return;
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<MeshStandardMaterial>();
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        geometries.add(object.geometry);
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => { if (entry instanceof MeshStandardMaterial) materials.add(entry); });
        else if (material instanceof MeshStandardMaterial) materials.add(material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      const maps=new Set<NonNullable<MeshStandardMaterial['map']>>();
      materials.forEach((material) => {
        if (Object.values(MAT).includes(material)) return;
        if(material.map)maps.add(material.map);material.dispose();
      });
      maps.forEach(map=>map.dispose());
      disposed = true;
    },
  });
}

function createFootPlatform(group: Group, width: number, depth: number): void {
  // Center deck plus four flush extension plates creates an actual, walkable 90%-footprint pad.
  box(group, MAT.shadow, [0, 0.14, 0], [width * 0.58, 0.28, depth * 0.58]);
  box(group, MAT.silver, [0, 0.31, 0], [width * 0.42, 0.08, depth * 0.42]);
  box(group, MAT.basalt, [-width * 0.38, 0.12, 0], [width * 0.22, 0.24, depth * 0.56]);
  box(group, MAT.basalt, [width * 0.38, 0.12, 0], [width * 0.22, 0.24, depth * 0.56]);
  box(group, MAT.basalt, [0, 0.12, -depth * 0.38], [width * 0.56, 0.24, depth * 0.22]);
  box(group, MAT.basalt, [0, 0.12, depth * 0.38], [width * 0.56, 0.24, depth * 0.22]);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const x = Math.cos(a) * width * 0.35;
    const z = Math.sin(a) * depth * 0.35;
    box(group, MAT.basalt, [x, 0.11, z], [width * 0.12, 0.22, depth * 0.12], a);
  }
}

/** 24×24m relay station, centered on the frozen E376/N340 anchor. */
export function createSilentRelayStation(): SilentPoiAsset {
  const group = new Group();
  group.name = 'goal-a:silent-signal:relay-station';
  createFootPlatform(group, 24, 24);
  // Six-piece hex shell. The north-facing door aperture is genuinely open, not a glass panel hidden behind a blocker.
  const wallCollision: SilentCollisionBox[] = [];
  const apothem = 4.42, wallWidth = 5.1, wallHeight = 3.5, wallThickness = 0.34;
  for (let side = 0; side < 6; side++) {
    const angle = -Math.PI / 2 + side * Math.PI / 3;
    const cx = Math.cos(angle) * apothem, cz = Math.sin(angle) * apothem;
    const yaw = angle + Math.PI / 2;
    if (side === 0) {
      const opening = 2.4, panelWidth = (wallWidth - opening) / 2;
      const offset = opening / 2 + panelWidth / 2;
      for (const direction of [-1, 1]) {
        const tangent = offset * direction;
        const center: [number, number, number] = [cx - Math.sin(angle) * tangent, wallHeight / 2, cz + Math.cos(angle) * tangent];
        box(group, MAT.basalt, center, [panelWidth, wallHeight, wallThickness], yaw);
        wallCollision.push(collider(center, [panelWidth, wallHeight, wallThickness], 'blocker', yaw));
      }
      const headerY = 0.35 + 3.15 + 0.35;
      const headerCenter: [number, number, number] = [cx, headerY, cz];
      box(group, MAT.basalt, headerCenter, [opening, 0.7, wallThickness], yaw);
      wallCollision.push(collider(headerCenter, [opening, 0.7, wallThickness], 'blocker', yaw));
      // Visible jambs and active status bar frame a person-sized clear ingress.
      for (const x of [-1.18, 1.18]) {
        const post: [number, number, number] = [cx - Math.sin(angle) * x, 1.68, cz + Math.cos(angle) * x];
        box(group, MAT.silver, post, [0.13, 3.1, 0.16], yaw);
      }
      const doorSignal: [number, number, number] = [cx, 3.28, cz];
      box(group, MAT.cold, doorSignal, [2.2, 0.14, 0.18], yaw);
      const threshold: [number, number, number] = [cx, 0.36, cz];
      box(group, MAT.pale, threshold, [2.4, 0.12, 0.6], yaw);
      wallCollision.push(collider(threshold, [2.4, 0.12, 0.6], 'support', yaw));
    } else {
      const center: [number, number, number] = [cx, wallHeight / 2, cz];
      box(group, MAT.basalt, center, [wallWidth, wallHeight, wallThickness], yaw);
      wallCollision.push(collider(center, [wallWidth, wallHeight, wallThickness], 'blocker', yaw));
    }
  }
  // Shallow segmented roof crown leaves the door clear below its lintel.
  cylinder(group, MAT.shadow, [0, 4.15, 0], 4.9, 5.1, 0.8, 6);
  // Physical north approach stair: the raised service deck was previously
  // reachable only by an oversized 0.82m step-up. Six authored 0.14m risers
  // bridge the terrain-to-deck difference; each visible tread is also a
  // support collider, so the player remains on ordinary step-up limits.
  const stairCollision: SilentCollisionBox[] = [];
  const stairBase = -0.56, stairTop = 0.28, stairCount = 6, riser = (stairTop - stairBase) / stairCount;
  for (let i = 0; i < stairCount; i++) {
    const top = stairBase + riser * (i + 1), bottom = stairBase + riser * i;
    const center: [number, number, number] = [0, (top + bottom) / 2, -13.73 + i * .34];
    const size: [number, number, number] = [2.4, top - bottom, .5];
    box(group, i % 2 ? MAT.silver : MAT.basalt, center, size);
    const tread = group.children[group.children.length - 1]!;
    tread.name = `goal-a:silent-signal:relay-entry-stair-${i + 1}`;
    tread.userData.assetDescriptor = Object.freeze({ owner: 'goal-a', assetId: `goal-a/silent-relay/entry-stair-${i + 1}`,
      domainId: 'alien-signal-relay', spaceId: 'relay-station/north-entry', geometryRev: 'relay-entry-stairs-r1',
      coordinateFrame: 'relay-station-local-E-Y-minusN', renderClass: 'S0', collision: true,
      collisionOwner: 'existing-signal-relay-station', resourceOwner: 'goal-a/silent-relay-station' });
    stairCollision.push(collider(center, size, 'support'));
  }
  // Tower, ring braces, three radial booms and segmented dish.
  cylinder(group, MAT.silver, [0, 6.7, 0], 0.42, 0.68, 5.6, 8);
  cylinder(group, MAT.cold, [0, 8.6, 0], 1.3, 1.3, 0.22, 12);
  cylinder(group, MAT.silver, [0, 9.45, 0], 1.65, 0.24, 1.35, 12);
  radioDish(group, [0, 10.1, 0], 1.8, -Math.PI / 3.2);
  const solarMaterial=new MeshStandardMaterial({map:industrialSurface('solar'),color:0xe0e6f0,roughness:.55,metalness:.25});
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3);
    const x = Math.cos(a), z = Math.sin(a);
    segment(group, MAT.pale, new Vector3(x * 0.5, 4.9, z * 0.5), new Vector3(x * 4.6, 7.1, z * 4.6), 0.12);
    box(group, solarMaterial, [x * 5.3, 5.7, z * 5.3], [3.4, 0.16, 2.0], -a);
    const panel=group.children.at(-1)!;
    panel.name='goal-a/silent-relay/solar-panel-'+i;
    panel.userData.assetDescriptor={owner:'goal-a',assetId:panel.name,domainId:'alien-signal-relay',spaceId:'relay-station/array',prototypeId:'goal-a/solar-cell-panel',renderClass:'S0',geometryRev:'solar-panel-r1',materialRev:'solar-cell-atlas-r1',collisionOwner:'existing-signal-relay-station',resourceOwner:'goal-a/silent-relay-station'};
    box(group, MAT.silver, [x * 5.3, 5.85, z * 5.3], [3.4, 0.08, 0.12], -a);
  }
  // Calibration console / tactile service box and illuminated status bar.
  // Place the complete original service console inside the hex shell, clear of the north aisle.
  const consoleEast=2.3;
  box(group, MAT.basalt, [consoleEast, 0.85, -2.2], [2.4, 1.5, 1.4], -0.2);
  box(group, MAT.cold, [consoleEast, 1.22, -2.94], [1.2, 0.24, 0.06], -0.2);
  // On the rear half of the existing console, clear of the three live controls.
  const kit=createKenneyStationKit(group,'alien-signal-relay',0xb5d2df);
  kit.place('wide','kenney-relay-spectrum-monitor',[consoleEast,1.6,-1.93],[1.24,.70,.53],Math.PI-.2);
  // AX07 tactile frequency controls: three guarded rotary knobs and independently
  // addressable lamps. They are visual-only parts of the existing console envelope.
  const tuneGroup = new Group();
  tuneGroup.name = 'goal-a:silent-signal:relay-calibration-controls';
  tuneGroup.userData = { owner: 'goal-a', domainId: 'alien-signal-relay', assetId: 'goal-a/silent-relay/ax07-controls',
    partId: 'calibration-controls', spaceId: 'relay-station/service-console', geometryRev: 'ax07-controls-r1',
    materialRev: 'silent-relay-palette-r1', transformRev: 'console-local-fixed-r1', renderClass: 'S2',
    stateGroup: 'alien-signal-relay/ax07-frequency-state', states: ['idle', 'active', 'success'],
    coordinateFrame: 'relay-station-local-E-Y-minusN', coverageRequired: true,
    prototypeIds: ['silent-relay/guarded-frequency-control', 'silent-relay/rotary-frequency-knob', 'silent-relay/frequency-status-lamp'],
    resourceOwner: 'goal-a/silent-relay-station', collisionOwner: 'existing-signal-relay-station' };
  const knobMaterial = new MeshStandardMaterial({ color: '#8997a0', metalness: 0.62, roughness: 0.36, flatShading: true });
  const lampMaterials = ['#61727b', '#61727b', '#61727b'].map((color) => new MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.12, metalness: 0.12, roughness: 0.34,
  }));
  for (let i = 0; i < 3; i++) {
    const x = consoleEast-.65+i*.65;
    const guard = mesh(new CylinderGeometry(0.19, 0.22, 0.14, 8), MAT.silver, [x, 1.47, -2.56]);
    guard.userData.assetDescriptor = Object.freeze({ id: `goal-a/silent-relay/ax07-guard-${i}`, owner: 'goal-a', domainId: 'alien-signal-relay', spaceId: 'relay-station/service-console', state: 'S0', prototypeId: 'silent-relay/guarded-frequency-control', kind: 'static', resourceOwner: 'goal-a/silent-relay-station' });
    tuneGroup.add(guard);
    const knob = mesh(new CylinderGeometry(0.115, 0.14, 0.19, 6), knobMaterial, [x, 1.63, -2.56]);
    knob.name = `relay-frequency-knob-${i}`;
    knob.userData.assetDescriptor = Object.freeze({ id: `goal-a/silent-relay/ax07-knob-${i}`, owner: 'goal-a', domainId: 'alien-signal-relay', spaceId: 'relay-station/service-console', state: 'S0-SX', prototypeId: 'silent-relay/rotary-frequency-knob', kind: 'discrete-visual', states: ['idle', 'selected', 'locked'], resourceOwner: 'goal-a/silent-relay-station' });
    tuneGroup.add(knob);
    const lamp = mesh(new BoxGeometry(0.28, 0.16, 0.07), lampMaterials[i]!, [x, 1.25, -2.94]);
    lamp.name = `relay-frequency-lamp-${i}`;
    lamp.userData.assetDescriptor = Object.freeze({ id: `goal-a/silent-relay/ax07-lamp-${i}`, owner: 'goal-a', domainId: 'alien-signal-relay', spaceId: 'relay-station/service-console', state: 'S0-SX', prototypeId: 'silent-relay/frequency-status-lamp', kind: 'discrete-visual', states: ['off', 'selected', 'locked'], resourceOwner: 'goal-a/silent-relay-station' });
    tuneGroup.add(lamp);
  }
  const sequence = mesh(new BoxGeometry(1.9, 0.08, 0.055), MAT.cold, [consoleEast, 1.03, -2.94]);
  sequence.name = 'relay-calibration-status-strip';
  tuneGroup.add(sequence);
  group.add(tuneGroup);
  for (let i = 0; i < 4; i++) cylinder(group, MAT.silver, [-5 + i * 3.3, 0.72, 5.7], 0.19, 0.25, 0.9, 6);
  const collision = [
    collider([0, 0.14, 0], [13.92, 0.28, 13.92], 'support'),
    collider([0, 0.31, 0], [10.08, 0.08, 10.08], 'support'),
    collider([-9.12, 0.12, 0], [5.28, 0.24, 13.44], 'support'),
    collider([9.12, 0.12, 0], [5.28, 0.24, 13.44], 'support'),
    collider([0, 0.12, -9.12], [13.44, 0.24, 5.28], 'support'),
    collider([0, 0.12, 9.12], [13.44, 0.24, 5.28], 'support'),
    ...wallCollision, ...stairCollision,
    collider([0, 6.7, 0], [1.2, 5.6, 1.2], 'blocker'),
    collider([0, 10.2, 0], [4.1, 2.5, 4.1], 'blocker'),
    collider([consoleEast, 0.85, -2.2], [2.4, 1.5, 1.4], 'blocker',-.2),
  ];
  group.updateMatrixWorld(true);
  const localBounds = new Box3().setFromObject(group);
  const controlsBounds = new Box3().setFromObject(tuneGroup);
  tuneGroup.userData.bounds = { min: controlsBounds.min.toArray(), max: controlsBounds.max.toArray() };
  group.userData.assetDescriptor = Object.freeze({ owner: 'goal-a', domainId: 'alien-signal-relay',
    assetId: 'goal-a/silent-relay-station', partId: 'station-root', geometryRev: 'silent-relay-station-r4-console-internal',
    materialRev: 'silent-relay-palette-r1', transformRev: 'poi-anchor-fixed-r1',
    bounds: { min: localBounds.min.toArray(), max: localBounds.max.toArray() }, coordinateFrame: 'relay-station-local-E-Y-minusN',
    spaceId: 'relay-station', renderClass: 'S0-container', coverageRequired: true,
    prototypeIds: ['silent-relay/basalt-shell', 'silent-relay/hex-roof', 'silent-relay/dish-array', 'goal-a/silent-relay/ax07-controls'],
    resourceOwner: 'goal-a/silent-relay-station', collisionOwner: 'existing-signal-relay-station',
    collisionCount: collision.length, sourceResource: 'project-authored-native-geometry', sourceLicense: 'project MIT' });
  return asset('signal-relay-station', group, { east: 24, height: 11, north: 28 }, collision);
}

/** 40×32m observatory with segmented array and an accessible central floor. */
export function createSilentObservationCenter(): SilentPoiAsset {
  const group = new Group();
  group.name = 'goal-a:silent-signal:observation-center';
  createFootPlatform(group, 40, 32);
  // Four low octagonal rooms around a central instrument atrium leave a 4m entry lane.
  box(group, MAT.basalt, [-8, 1.8, -4], [11, 3.2, 10]);
  box(group, MAT.basalt, [8, 1.8, -4], [11, 3.2, 10]);
  box(group, MAT.shadow, [-8, 1.8, 7], [11, 3.2, 8]);
  box(group, MAT.shadow, [8, 1.8, 7], [11, 3.2, 8]);
  // Sloped roof ribs, cut-out lightwell and colored observation glazing.
  for (const x of [-13, -3, 3, 13]) {
    segment(group, MAT.silver, new Vector3(x, 3.35, -8.8), new Vector3(x * 0.72, 5.2, -0.5), 0.18);
    segment(group, MAT.silver, new Vector3(x * 0.72, 5.2, -0.5), new Vector3(x, 3.35, 8.8), 0.18);
  }
  box(group, MAT.darkGlass, [0, 3.3, -4.1], [5.5, 0.08, 2.4]);
  box(group, MAT.cold, [0, 2.5, -9.18], [5.2, 0.26, 0.08]);
  box(group, MAT.cold, [0, 2.5, 9.18], [5.2, 0.26, 0.08]);
  // Central map table, three instrument pedestals, and a segmented long-baseline array.
  cylinder(group, MAT.shadow, [0, 0.8, 0], 2.6, 2.9, 1.6, 8);
  cylinder(group, MAT.cold, [0, 1.68, 0], 2.2, 2.2, 0.14, 12);
  // Readable chart on the existing instrument, not a new task surface.
  const chartMaterial=new MeshStandardMaterial({map:industrialSurface('star-chart'),color:0xe2eef2,emissive:'#153743',emissiveIntensity:.48,roughness:.82});
  const chart=mesh(new CircleGeometry(2.12,12),chartMaterial,[0,1.753,0]);
  chart.rotation.x=-Math.PI/2;chart.name='goal-a/silent-observatory/star-chart-surface';
  chart.userData.assetDescriptor={owner:'goal-a',assetId:chart.name,domainId:'alien-signal-observatory',spaceId:'observation-center/chart-table',renderClass:'S0',geometryRev:'chart-disk-r1',materialRev:'star-chart-pixel-r1',collisionOwner:'original-chart-table',resourceOwner:'observation-center-array'};
  group.add(chart);
  const instrumentCollisions: SilentCollisionBox[] = [];
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 - Math.PI / 2;
    const x = Math.cos(a) * 12.5, z = Math.sin(a) * 9;
    cylinder(group, MAT.silver, [x, 1.25, z], 0.72, 0.95, 2.5, 8);
    cylinder(group, MAT.darkGlass, [x, 2.58, z], 1.05, 0.28, 0.45, 8);
    radioDish(group, [x, 3.05, z], 0.8, -Math.PI / 3.5);
    instrumentCollisions.push(collider([x, 3.25, z], [1.8, 1.6, 1.8], 'blocker'));
  }
  // CA03: accessible fixed calibration marks on the public star-chart table.
  // Keep these on the existing central instrument rather than in the four
  // peripheral room cells; the original room blockers make those backsides
  // non-walkable. The marks add no collision, interaction, light, or authority.
  const serviceMarks = new Group();
  serviceMarks.name = 'goal-a:silent-signal:ca03-observatory-chart-marks';
  serviceMarks.userData.assetDescriptor = Object.freeze({ owner: 'goal-a', assetId: 'goal-a/silent-observatory/ca03-chart-marks',
    domainId: 'alien-signal-observatory', spaceId: 'observation-center/chart-table-alignment',
    geometryRev: 'ca03-observatory-chart-marks-r1', materialRev: 'silent-signal-poi-palette-r1',
    transformRev: 'observatory-local-fixed-r1', coordinateFrame: 'observatory-local-E-Y-minusN',
    renderClass: 'S0', stateGroup: undefined, collision: false, interaction: false,
    collisionOwner: 'existing-observation-center', resourceOwner: 'observation-center-array',
    prototypeIds: ['silent-observatory/chart-bearing-mark', 'silent-observatory/chart-secondary-tick'],
    sourceResource: 'project-authored-native-geometry', sourceLicense: 'project MIT' });
  const markNames: string[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    for (const [kind, radius, width, depth, material] of [
      ['bearing', 2.35, 0.42, 0.14, i % 2 ? MAT.silver : MAT.cold],
      ['tick', 1.95, 0.2, 0.1, MAT.pale],
    ] as const) {
      const mark = mesh(new BoxGeometry(width, depth, 0.12), material,
        [Math.cos(angle) * radius, 2.12, Math.sin(angle) * radius]);
      mark.rotation.y = -angle;
      mark.name = `ca03-observatory-chart-${kind}-${i}`;
      mark.userData.assetId = `goal-a/silent-observatory/ca03-chart-${kind}-${i}`;
      mark.userData.prototypeId = kind === 'bearing' ? 'silent-observatory/chart-bearing-mark' : 'silent-observatory/chart-secondary-tick';
      mark.userData.renderClass = 'S0';
      mark.userData.collision = false;
      mark.userData.resourceOwner = 'observation-center-array';
      markNames.push(mark.name);
      serviceMarks.add(mark);
    }
  }
  serviceMarks.userData.componentIds = Object.freeze(markNames);
  group.add(serviceMarks);
  for (let i = 0; i < 5; i++) {
    const x = -16 + i * 8;
    box(group, MAT.silver, [x, 0.45, 12], [3.4, 0.7, 1.2]);
    box(group, MAT.darkGlass, [x, 1.05, 12], [2.6, 0.5, 0.8], -0.18);
  }
  box(group, MAT.basalt, [0, 0.58, -12], [4.2, 1.16, 2.4]);
  box(group, MAT.cold, [0, 1.15, -13.24], [2.2, 0.18, 0.08]);
  const collision = [
    collider([0, 0.14, 0], [23.2, 0.28, 18.56], 'support'),
    collider([-15.2, 0.12, 0], [8.8, 0.24, 17.92], 'support'),
    collider([15.2, 0.12, 0], [8.8, 0.24, 17.92], 'support'),
    collider([0, 0.12, -12.16], [22.4, 0.24, 7.04], 'support'),
    collider([0, 0.12, 12.16], [22.4, 0.24, 7.04], 'support'),
    collider([-8, 1.8, -4], [11, 3.2, 10], 'blocker'),
    collider([8, 1.8, -4], [11, 3.2, 10], 'blocker'),
    collider([-8, 1.8, 7], [11, 3.2, 8], 'blocker'),
    collider([8, 1.8, 7], [11, 3.2, 8], 'blocker'),
    collider([0, 0.8, 0], [5.8, 1.6, 5.8], 'blocker'),
    ...instrumentCollisions,
  ];
  return asset('observation-center-array', group, { east: 40, height: 5.6, north: 32 }, collision);
}

/** 48×32m open-air star platform: real pad, tripod instruments, safe low rails. */
export function createSilentStargazingPlatform(
  terrainHeightAt: (localEast: number, localNorth: number) => number = () => 0,
): SilentPoiAsset {
  const group = new Group();
  group.name = 'goal-a:silent-signal:stargazing-platform';
  // Octagonal pad, central star chart, four arc railings with intentional 4m openings.
  const pad = mesh(new CylinderGeometry(15.6, 16, 0.36, 8), MAT.basalt, [0, 0.18, 0]);
  pad.scale.x = 1.5;
  group.add(pad);
  const inlay = mesh(new CylinderGeometry(12.9, 12.9, 0.08, 8), MAT.silver, [0, 0.39, 0]);
  inlay.scale.x = 1.5;
  group.add(inlay);
  cylinder(group, MAT.darkGlass, [0, 0.49, 0], 5.2, 5.2, 0.12, 12);
  cylinder(group, MAT.cold, [0, 0.58, 0], 4.5, 4.5, 0.08, 12);
  const chartRing = mesh(new TorusGeometry(3.7, 0.055, 4, 24), MAT.pale, [0, 0.67, 0]);
  chartRing.rotation.x = Math.PI / 2;
  group.add(chartRing);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const x = Math.cos(a), z = Math.sin(a);
    box(group, i % 2 === 0 ? MAT.pale : MAT.cold, [x * 2.35, 0.68, z * 2.35], [0.65, 0.05, 0.07], -a);
    cylinder(group, MAT.cold, [x * 4.95, 0.58, z * 4.95], 0.16, 0.16, 0.08, 6);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 13.4, z = sz * 13.4;
    for (let n = 0; n < 4; n++) {
      const px = x + sx * (n - 1.5) * 0.75;
      const pz = z + sz * (n - 1.5) * 0.75;
      cylinder(group, MAT.silver, [px, 0.9, pz], 0.08, 0.08, 1.05, 6);
    }
    box(group, MAT.silver, [x, 1.34, z], [4.3, 0.08, 0.08], Math.atan2(sz, sx));
  }
  // Three readable low-tech telescope gimbals, all within footprint.
  for (let i = 0; i < 3; i++) {
    const x = -7 + i * 7, z = -5;
    cylinder(group, MAT.shadow, [x, 0.84, z], 0.9, 1.15, 1.3, 8);
    segment(group, MAT.pale, new Vector3(x, 1.35, z), new Vector3(x - 0.9, 3.25, z - 1.4), 0.12);
    segment(group, MAT.pale, new Vector3(x, 1.35, z), new Vector3(x + 0.9, 3.25, z - 1.4), 0.12);
    segment(group, MAT.silver, new Vector3(x, 1.35, z), new Vector3(x, 3.25, z + 1.2), 0.1);
    cylinder(group, MAT.silver, [x, 3.6, z - 1.5], 0.44, 0.44, 2.5, 8, [Math.PI / 2.3, 0, 0]);
    cylinder(group, MAT.cold, [x, 3.6, z - 2.78], 0.28, 0.28, 0.12, 8, [Math.PI / 2.3, 0, 0]);
  }
  // Low, segmented information kiosk.
  box(group, MAT.shadow, [8.3, 0.88, 3.4], [2.4, 1.5, 1.6], -0.1);
  box(group, MAT.cold, [8.3, 1.28, 2.56], [1.2, 0.28, 0.07], -0.1);
  const centerTerrainHeight = terrainHeightAt(0, 0);
  const stairStartHeight = terrainHeightAt(-30, 0);
  if (![centerTerrainHeight, stairStartHeight].every(Number.isFinite))
    throw new RangeError('stargazing platform terrain samples must be finite');
  const platformTop = 0.36;
  const stairStartEast = -30, stairEndEast = -23.4, stairCount = 16;
  const stairWidth = (stairEndEast - stairStartEast) / stairCount;
  const collision: SilentCollisionBox[] = [
    collider([0, 0.18, 0], [46.8, 0.36, 31.2], 'support'),
    collider([0, 0.49, 0], [7.36, 0.12, 7.36], 'blocker'),
    collider([8.3, 0.88, 3.4], [2.4, 1.5, 1.6], 'blocker'),
    collider([-7, 2.1, -5], [2.2, 3.2, 2.2], 'blocker'),
    collider([0, 2.1, -5], [2.2, 3.2, 2.2], 'blocker'),
    collider([7, 2.1, -5], [2.2, 3.2, 2.2], 'blocker'),
  ];
  // The actual frozen terrain-to-deck rise is approximately 3.98m.
  // Sixteen real stone treads keep each riser below the ordinary 0.32m limit while preserving
  // the platform's surveyed footprint and deck elevation.
  for (let step = 0; step < stairCount; step++) {
    const t = (step + 1) / stairCount;
    const east = stairStartEast + (step + 0.5) * stairWidth;
    const topWorld = stairStartHeight + (centerTerrainHeight + platformTop - stairStartHeight) * t;
    const topLocal = topWorld - centerTerrainHeight;
    const width = stairWidth + 0.1;
    box(group, step % 2 === 0 ? MAT.basalt : MAT.shadow,
      [east, topLocal - 0.06, 0], [width, 0.12, 3.2]);
    collision.push(collider([east, topLocal - 0.04, 0], [width, 0.08, 3.2], 'support'));
  }
  return asset('silent-stargazing-platform', group, { east: 60.6, height: 5, north: 32 }, collision);
}

/** Crater bowl/rim mesh for the frozen 60–90m impact-crater ring POI. */
export function createSilentImpactCrater(
  radius = 75, depth = 16, rimHeight = 5, terrain?: CraterTerrainContext,
): SilentPoiAsset {
  if (![radius, depth, rimHeight].every(Number.isFinite) || radius < 60 || radius > 90 || depth < 8 || depth > 20 || rimHeight < 3 || rimHeight > 8)
    throw new RangeError('crater dimensions must stay inside the frozen domain range');
  if (terrain && (![terrain.centerEast, terrain.centerNorth].every(Number.isFinite) || typeof terrain.sampleHeight !== 'function'))
    throw new RangeError('crater terrain context must include finite center coordinates and a height sampler');
  const group = new Group();
  group.name = 'goal-a:silent-signal:impact-crater';
  const segments = 128, rings = 24;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const floorColor = new Color('#151d26'), wallColor = new Color('#303943');
  const rimColor = new Color('#69727d'), edgeColor = new Color('#514c45');
  const centerHeight = terrain?.sampleHeight(terrain.centerEast, terrain.centerNorth) ?? 0;
  if (!Number.isFinite(centerHeight)) throw new RangeError('crater center terrain height must be finite');
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const radial = radius * t;
    const bowl = t <= 0.72 ? -depth * (1 - smooth(t / 0.72)) : 0;
    const lip = t <= 0.72 ? 0 : t <= 0.82
      ? rimHeight * smooth((t - 0.72) / 0.10)
      : rimHeight * (1 - smooth((t - 0.82) / 0.18));
    const color = t < 0.34 ? floorColor.clone().lerp(wallColor, smooth(t / 0.34))
      : t < 0.72 ? wallColor.clone().lerp(rimColor, smooth((t - 0.34) / 0.38))
      : t < 0.88 ? rimColor.clone().lerp(edgeColor, smooth((t - 0.72) / 0.16))
      : edgeColor.clone().lerp(edgeColor, smooth((t - 0.88) / 0.12));
    for (let side = 0; side <= segments; side++) {
      const angle = side / segments * Math.PI * 2;
      const roughness = 1 + 0.012 * Math.sin(angle * 11) + 0.007 * Math.sin(angle * 23 + 0.6);
      const eastOffset = Math.cos(angle) * radial * roughness;
      const northOffset = Math.sin(angle) * radial * roughness;
      const terrainDelta = terrain
        ? terrain.sampleHeight(terrain.centerEast + eastOffset, terrain.centerNorth + northOffset) - centerHeight
        : 0;
      if (!Number.isFinite(terrainDelta)) throw new RangeError('crater terrain sampler returned a non-finite height');
      const angularRelief = (0.42 * Math.sin(angle * 7 + t * 5) + 0.18 * Math.sin(angle * 19 - t * 8)) * Math.sin(Math.PI * t);
      const tone = (0.5 * Math.sin(angle * 9 + t * 3) + 0.5 * Math.sin(angle * 17 - t * 7)) * 0.045;
      // With a terrain context the landform has already been sampled into the canonical surface:
      // use those exact vertices (no second crater displacement). Without one, retain the standalone sculpted sample.
      const localHeight = terrain ? terrainDelta : bowl + lip + angularRelief;
      positions.push(eastOffset, localHeight, -northOffset);
      colors.push(
        Math.max(0, Math.min(1, color.r + tone)),
        Math.max(0, Math.min(1, color.g + tone)),
        Math.max(0, Math.min(1, color.b + tone)),
      );
    }
  }
  const row = segments + 1;
  for (let ring = 0; ring < rings; ring++) for (let side = 0; side < segments; side++) {
    const a = ring * row + side, b = a + 1, c = a + row, d = c + 1;
    // Local Z is -north; reverse the radial winding so computed geometric normals face +Y.
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const surfaceMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.98, flatShading: true });
  const bowl = mesh(geometry, surfaceMaterial, [0, 0, 0]);
  group.add(bowl);
  const shardCollision: SilentCollisionBox[] = [];
  // Six isolated hexagonal basalt shards on the rim; leave the crater-ring walk line broad.
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.25) * Math.PI / 3;
    const x = Math.cos(a) * radius * 0.87, z = Math.sin(a) * radius * 0.87;
    const height = 2.4 + (i % 3) * 1.1;
    cylinder(group, MAT.basalt, [x, height / 2, z], 1.25, 1.8, height, 6, [0, a, 0]);
    cone(group, MAT.silver, [x, height + 0.6, z], 1.0, 1.2, 6);
    shardCollision.push(collider([x, (height + 1.2) / 2, z], [3.6, height + 1.2, 3.6], 'blocker'));
  }
  return asset('impact-crater-ring', group, { east: radius * 2, height: depth + rimHeight + 4, north: radius * 2 }, shardCollision, geometry);
}

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

