import * as THREE from 'three';
import {industrialSurface} from './industrial-surface.js';
import {createKenneyStationKit} from './kenney-station-kit.js';

export interface StaticPoiCollider {
  readonly center: THREE.Vector3;
  readonly halfExtents: THREE.Vector3;
}

export interface StaticPoiSupportSurface {
  readonly sourceMeshName: string;
  /** Walkable rectangle in the same local metres and ground-centred pivot as the mesh. */
  readonly centerEast: number;
  readonly centerNorth: number;
  readonly height: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
}

export interface RedGravelPoiModel {
  readonly id: 'landing-station' | 'quarry-power-station' | 'quarry-conveyor';
  readonly group: THREE.Group;
  /** Model origin is the footprint center on the local ground plane; units are metres. */
  readonly pivot: 'footprint-center-ground';
  readonly footprint: Readonly<{ width: number; depth: number }>;
  readonly nominalHeight: number;
  readonly colliders: readonly StaticPoiCollider[];
  readonly supportSurfaces: readonly StaticPoiSupportSurface[];
  supportAt(east: number, north: number): number | undefined;
  isDisposed(): boolean;
  dispose(): void;
}

type Palette = ReturnType<typeof createPalette>;
function createPalette() {
  const stone=industrialSurface('stone'),paint=industrialSurface('paint'),metal=industrialSurface('metal');
  return {
    rock: new THREE.MeshStandardMaterial({ color: '#4b4138', map:stone, roughness: 0.96, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: '#272a2a', map:metal, roughness: 0.86, flatShading: true }),
    rusty: new THREE.MeshStandardMaterial({ color: '#714132', map:paint, roughness: 0.82, flatShading: true }),
    oxide: new THREE.MeshStandardMaterial({ color: '#a65c38', map:paint, roughness: 0.8, flatShading: true }),
    ochre: new THREE.MeshStandardMaterial({ color: '#c4854d', map:paint, roughness: 0.8, flatShading: true }),
    metal: new THREE.MeshStandardMaterial({ color: '#555957', map:metal, metalness: 0.56, roughness: 0.52, flatShading: true }),
    light: new THREE.MeshStandardMaterial({ color: '#e0a65b', emissive: '#4a2510', roughness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: '#90a8a4', emissive: '#172725', roughness: 0.28, metalness: 0.28 }),
  };
}

function createModel(
  id: RedGravelPoiModel['id'], width: number, depth: number, nominalHeight: number,
): RedGravelPoiModel & {
  group: THREE.Group;
  palette: Palette;
  mutableColliders: StaticPoiCollider[];
  mutableSupports: StaticPoiSupportSurface[];
} {
  const group = new THREE.Group();
  group.name = id;
  const palette = createPalette();
  const mutableColliders: StaticPoiCollider[] = [];
  const mutableSupports: StaticPoiSupportSurface[] = [];
  let disposed = false;
  const model = {
    id, group, pivot: 'footprint-center-ground' as const,
    footprint: Object.freeze({ width, depth }), nominalHeight,
    colliders: mutableColliders,
    supportSurfaces: mutableSupports,
    palette, mutableColliders,
    mutableSupports,
    supportAt: (east: number, north: number) => {
      if (!Number.isFinite(east) || !Number.isFinite(north) || disposed) return undefined;
      let support: number | undefined;
      for (const surface of mutableSupports) {
        if (Math.abs(east - surface.centerEast) <= surface.halfWidth &&
          Math.abs(north - surface.centerNorth) <= surface.halfDepth)
          support = Math.max(support ?? Number.NEGATIVE_INFINITY, surface.height);
      }
      return support;
    },
    isDisposed: () => disposed,
    dispose: () => {
      if (disposed) return;
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(Object.values(palette)),maps=new Set<THREE.Texture>();
      group.traverse(node=>{
        if(node instanceof THREE.Mesh){geometries.add(node.geometry);for(const material of Array.isArray(node.material)?node.material:[node.material])materials.add(material)}
      });
      for(const geometry of geometries)geometry.dispose();
      for(const material of materials){if(material instanceof THREE.MeshStandardMaterial&&material.map)maps.add(material.map);material.dispose()}
      for(const map of maps)map.dispose();
      group.clear();
      disposed = true;
    },
  };
  return model;
}

function box(
  model: ReturnType<typeof createModel>, name: string, size: readonly [number, number, number],
  position: readonly [number, number, number], material: THREE.Material, blocks = true,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(...size);
  // The six faces repeat at a physical 2.4m panel scale instead of
  // stretching one 64px plate across a 25m building wall.
  if(material instanceof THREE.MeshStandardMaterial&&material.map){
    const uv=geometry.getAttribute('uv');
    const axes=[[size[2],size[1]],[size[2],size[1]],[size[0],size[2]],[size[0],size[2]],[size[0],size[1]],[size[0],size[1]]];
    for(let f=0;f<6;f++)for(let j=0;j<4;j++){
      const i=f*4+j,[w,h]=axes[f]!;
      uv.setXY(i,uv.getX(i)*Math.max(1,w!/2.4),uv.getY(i)*Math.max(1,h!/2.4));
    }
    uv.needsUpdate=true;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  model.group.add(mesh);
  if (blocks) model.mutableColliders.push(Object.freeze({
    center: new THREE.Vector3(...position),
    halfExtents: new THREE.Vector3(size[0] / 2, size[1] / 2, size[2] / 2),
  }));
  return mesh;
}

function support(
  model: ReturnType<typeof createModel>, sourceMeshName: string,
  east: number, north: number, height: number, width: number, depth: number,
): void {
  model.mutableSupports.push(Object.freeze({
    sourceMeshName,
    centerEast: east, centerNorth: north, height, halfWidth: width / 2, halfDepth: depth / 2,
  }));
}

function beam(
  model: ReturnType<typeof createModel>, name: string,
  start: THREE.Vector3, end: THREE.Vector3, thickness: number, material: THREE.Material,
): THREE.Mesh {
  const delta = end.clone().sub(start);
  const mesh = box(model, name, [thickness, delta.length(), thickness], [0, 0, 0], material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  // Replace the helper's axis-aligned approximation with a conservative world-aligned envelope
  // around the same beam segment. The collision data remains derived from actual structural bars.
  model.mutableColliders.pop();
  const half = thickness / 2;
  model.mutableColliders.push(Object.freeze({
    center: mesh.position.clone(),
    halfExtents: new THREE.Vector3(
      Math.abs(end.x - start.x) / 2 + half,
      Math.abs(end.y - start.y) / 2 + half,
      Math.abs(end.z - start.z) / 2 + half,
    ),
  }));
  return mesh;
}

function cylinder(
  model: ReturnType<typeof createModel>, name: string, radiusTop: number, radiusBottom: number,
  height: number, position: readonly [number, number, number], material: THREE.Material, radialSegments = 8,
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  model.group.add(mesh);
  model.mutableColliders.push(Object.freeze({
    center: new THREE.Vector3(...position), halfExtents: new THREE.Vector3(radiusBottom, height / 2, radiusBottom),
  }));
  return mesh;
}

function finish(model: ReturnType<typeof createModel>): RedGravelPoiModel {
  if (model.id === 'quarry-power-station') {
    model.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model.group);
    const components: string[] = [];
    model.group.traverse((node) => {
      if (!node.name.startsWith('ca03-')) return;
      components.push(node.name);
      node.userData = { owner: 'goal-a', assetId: `goal-a/red-quarry/${node.name}`, partId: node.name,
        domainId: 'alien-red-quarry', spaceId: 'power-station/west-service-bay',
        geometryRev: 'ca03-power-station-dressing-r1', materialRev: 'red-gravel-poi-palette-r1',
        transformRev: 'station-local-fixed-r1', renderClass: 'S0', stateGroup: undefined,
        collisionOwner: 'red-quarry-power-station', resourceOwner: 'quarry-power-station',
        prototypeId: node.name.includes('pipe') || node.name.includes('conduit') ? 'red-industrial/pipe-bracket'
          : node.name.includes('rack') || node.name.includes('insulator') ? 'red-industrial/material-rack'
            : 'red-industrial/maintenance-bench', sourceResource: 'project-authored-native-geometry' };
    });
    model.group.userData.assetDescriptor = Object.freeze({ owner: 'goal-a', assetId: 'goal-a/red-quarry/power-station',
      domainId: 'alien-red-quarry', spaceId: 'power-station', geometryRev: 'goal-a-power-station-ca03-r1',
      materialRev: 'red-gravel-poi-palette-r1', transformRev: 'poi-anchor-fixed-r1',
      coordinateFrame: 'station-local-E-Y-minusN', renderClass: 'S0-container', coverageRequired: true,
      bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, components: Object.freeze(components),
      supportOwner: 'goal-a-region/supportAtRegion', collisionOwner: 'goal-a-region/domain-colliders',
      resourceOwner: 'quarry-power-station', sourceResource: 'project-authored-native-geometry', sourceLicense: 'project MIT' });
  }
  return Object.freeze({
    ...model,
    colliders: Object.freeze(model.mutableColliders.slice()),
    supportSurfaces: Object.freeze(model.mutableSupports.slice()),
  });
}

/** 36×28m landing/return station. +Z is the entrance side; pivot is its ground-plane center. */
export function createRedGravelLandingStation(): RedGravelPoiModel {
  const m = createModel('landing-station', 36, 28, 14.3);
  const p = m.palette;
  // Split basalt pad and inset service tracks; the foundation is visible but not a wall collider.
  box(m, 'basalt-foundation', [35, 0.8, 21], [0, 0.4, -2], p.rock, false);
  support(m, 'basalt-foundation', 0, -2, 0.8, 35, 21);
  box(m, 'west-apron', [8, 0.18, 5], [-13, 0.09, 10.5], p.dark, false);
  box(m, 'east-apron', [8, 0.18, 5], [13, 0.09, 10.5], p.dark, false);
  support(m, 'west-apron', -13, 10.5, 0.18, 8, 5);
  support(m, 'east-apron', 13, 10.5, 0.18, 8, 5);
  for (const x of [-16, -8, 0, 8, 16]) box(m, `apron-stripe-${x}`, [0.22, 0.03, 4.2], [x, 0.2, 10.5], p.ochre, false);
  // Main 25×17m operations hall, with a 4m clear front opening and a lintel above it.
  const wallY = 4.0, wallH = 6.0;
  box(m, 'hall-west-wall', [0.8, wallH, 17], [-12.2, wallY, 0], p.rusty);
  box(m, 'hall-east-wall', [0.8, wallH, 17], [12.2, wallY, 0], p.rusty);
  box(m, 'hall-back-wall', [24.4, wallH, 0.8], [0, wallY, -8.2], p.rusty);
  box(m, 'hall-front-left', [10.2, wallH, 0.8], [-7.1, wallY, 8.2], p.rusty);
  box(m, 'hall-front-right', [10.2, wallH, 0.8], [7.1, wallY, 8.2], p.rusty);
  box(m, 'hall-door-lintel', [4, 1.2, 1], [0, 7.4, 8.2], p.dark);
  box(m, 'hall-flat-roof', [25.8, 1.0, 18.6], [0, 7.5, 0], p.dark);
  box(m, 'operations-hall-floor', [24, 0.25, 16.5], [0, 0.875, 0], p.dark, false);
  support(m, 'operations-hall-floor', 0, 0, 1.0, 24, 16.5);
  box(m, 'entry-threshold', [4, 0.25, 1.8], [0, 0.875, 8.9], p.rock, false);
  support(m, 'entry-threshold', 0, 8.9, 1.0, 4, 1.8);
  for (const x of [-11.5, -6, 6, 11.5]) {
    box(m, `corner-pillar-${x}`, [0.75, 6.8, 0.75], [x, 4.5, -8.6], p.metal);
    box(m, `roof-rib-${x}`, [0.35, 0.35, 17], [x, 8.2, 0], p.oxide, false);
  }
  // Three recessed oxidized window bays, each protected by a sill and an angled sun hood.
  for (const x of [-8, 0, 8]) {
    box(m, `hall-window-${x}`, [3.4, 1.55, 0.16], [x, 5.2, 8.66], p.glass, false);
    box(m, `window-sill-${x}`, [3.8, 0.22, 0.45], [x, 4.3, 8.75], p.ochre, false);
    box(m, `window-hood-${x}`, [4, 0.18, 0.9], [x, 6.25, 8.98], p.dark, false);
  }
  // Side workshop and instrument tower; non-uniform roof heights break the silhouette.
  box(m, 'west-workshop', [8, 4.2, 7], [-13.2, 2.9, -8], p.oxide);
  box(m, 'west-workshop-roof', [8.5, 0.55, 7.5], [-13.2, 5.25, -8], p.dark);
  box(m, 'east-instrument-room', [7, 5.1, 8], [13.1, 3.35, -7], p.rusty);
  box(m, 'instrument-room-roof', [7.6, 0.55, 8.6], [13.1, 6.15, -7], p.dark);
  for (let z = -10; z <= -5; z += 1.25) box(m, `instrument-vent-${z}`, [7.8, 0.16, 0.25], [13.1, 4.35, z], p.metal, false);
  // Mast, dish, beacon and rooftop maintenance cage.
  cylinder(m, 'mast-foot', 0.65, 0.9, 0.7, [-8.7, 8.3, -4], p.metal);
  cylinder(m, 'telemetry-mast', 0.18, 0.25, 4.8, [-8.7, 10.8, -4], p.oxide, 6);
  const dish = cylinder(m, 'telemetry-dish', 1.8, 0.2, 0.35, [-8.7, 12.5, -4], p.ochre, 10);
  dish.rotation.x = Math.PI / 2.7;
  cylinder(m, 'landing-beacon', 0.34, 0.42, 1.2, [8.8, 9.0, -5.6], p.light, 6);
  for (const x of [7.5, 10.1]) {
    box(m, `roof-cage-post-${x}`, [0.15, 1.4, 0.15], [x, 8.7, -1.5], p.metal, false);
  }
  box(m, 'roof-cage-rail', [2.8, 0.12, 0.14], [8.8, 9.25, -1.5], p.ochre, false);
  // A short stair and handrails connect the apron to the unobstructed 4m door.
  box(m, 'entry-outer-walk', [4, 0.16, 1.6], [0, 0.08, 12.8], p.rock, false);
  support(m, 'entry-outer-walk', 0, 12.8, 0.16, 4, 1.6);
  for (let step = 0; step < 4; step++) {
    const top = 0.2 + step * 0.2;
    const z = 12 - step * 0.8;
    box(m, `entry-step-${step}`, [4, 0.2, 0.9], [0, top - 0.1, z], p.rock, false);
    support(m, `entry-step-${step}`, 0, z, top, 4, 0.9);
  }
  for (const x of [-2.3, 2.3]) {
    beam(m, `entry-handrail-${x}`, new THREE.Vector3(x, 0.35, 13.2), new THREE.Vector3(x, 1.15, 9.8), 0.14, p.ochre);
    for (let i = 1; i <= 3; i++) box(m, `entry-baluster-${x}-${i}`, [0.12, 0.9, 0.12], [x, 0.55 + i * 0.16, 12.9 - i * 0.8], p.metal, false);
  }
  // Interior map/controls and service racks leave a continuous 4m central walk lane from the door.
  box(m, 'survey-map-table-base', [3.6, 1.25, 1.8], [-7.8, 1.65, 2.2], p.dark);
  box(m, 'survey-map-tabletop', [4.1, 0.22, 2.3], [-7.8, 2.38, 2.2], p.ochre, false);
  const survey=box(m, 'survey-map-slate', [3.3, 0.08, 1.6], [-7.8, 2.53, 2.2], p.glass, false);
  survey.material=new THREE.MeshStandardMaterial({map:industrialSurface('survey'),color:0xe1e4c8,emissive:'#183627',emissiveIntensity:.38,roughness:.8});
  for (let i = 0; i < 4; i++) {
    box(m, `survey-board-frame-${i}`, [1.35, 2.1, 0.2], [-10.2 + i * 1.6, 3.25, -6.2], p.ochre);
    box(m, `survey-board-face-${i}`, [1.05, 1.68, 0.12], [-10.2 + i * 1.6, 3.3, -6.0], i === 1 ? p.light : p.dark, false);
  }
  box(m, 'communications-console', [3.7, 1.6, 1.4], [7.8, 1.8, 1.2], p.dark);
  const kit=createKenneyStationKit(m.group,'alien-red-landing');
  for(let screen=0;screen<3;screen++){
    kit.place(screen===1?'wide':'screen',`console-screen-${screen}`,[6.8+screen,2.6,1.2],[.96,.88,.85]);
  }
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < 3; bay++) {
      const x = side * 10.6;
      const z = -4 + bay * 3.4;
      box(m, `interior-stowage-${side}-${bay}`, [2.2, 2.4, 2.6], [x, 2.2, z], bay % 2 ? p.oxide : p.rusty);
      box(m, `stowage-label-${side}-${bay}`, [1.5, 0.38, 0.08], [x, 3.0, z + 1.34], p.ochre, false);
    }
  }
  box(m, 'interior-emergency-panel', [2.4, 2.4, 0.45], [-9.5, 2.2, 7.35], p.dark);
  for (let lamp = 0; lamp < 5; lamp++) box(m, `interior-led-${lamp}`, [0.24, 0.16, 0.08], [-10.3 + lamp * 0.42, 2.5, 7.6], p.light, false);
  // Service lockers and bolted crates sell scale without turning the apron into a blockage.
  for (const [i, x, z] of [[0, -15, 7], [1, 15, 7], [2, -15, -12], [3, 15, -12]] as const) {
    box(m, `sealed-cargo-crate-${i}`, [2.6, 1.8, 2.2], [x, 1.8, z], i % 2 ? p.oxide : p.ochre);
    for (const y of [1.15, 2.45]) box(m, `crate-band-${i}-${y}`, [2.72, 0.12, 2.3], [x, y, z], p.dark, false);
  }
  return finish(m);
}

/** 40×30m station with a walkable 4m front gap reserved for the future powered door. */
export function createRedGravelPowerStation(): RedGravelPoiModel {
  const m = createModel('quarry-power-station', 40, 30, 15.8);
  const p = m.palette;
  box(m, 'station-footing', [39, 0.75, 29], [0, 0.38, 0], p.rock, false);
  const wallY = 4.0, wallH = 6.5;
  box(m, 'plant-west-wall', [0.8, wallH, 21], [-13.2, wallY, -1], p.rusty);
  box(m, 'plant-east-wall', [0.8, wallH, 21], [13.2, wallY, -1], p.rusty);
  box(m, 'plant-back-wall', [27.2, wallH, 0.8], [0, wallY, -11.2], p.rusty);
  box(m, 'plant-front-west', [10.2, wallH, 0.8], [-7.1, wallY, 9.2], p.oxide);
  box(m, 'plant-front-east', [10.2, wallH, 0.8], [7.1, wallY, 9.2], p.oxide);
  box(m, 'plant-door-lintel', [4, 1.0, 1], [0, 7.8, 9.2], p.dark);
  box(m, 'plant-roof', [28.5, 0.9, 22.5], [0, 7.5, -1], p.dark);
  for (const x of [-12, -6, 0, 6, 12]) {
    box(m, `plant-roof-seam-${x}`, [0.28, 0.18, 21], [x, 8.05, -1], p.ochre, false);
  }
  // Exterior turbine and asymmetric exhaust stacks.
  cylinder(m, 'exhaust-flue-west', 1.0, 1.45, 7.5, [-9.8, 11.4, -8.6], p.dark, 8);
  cylinder(m, 'flue-collar-west', 1.4, 1.05, 0.65, [-9.8, 15.4, -8.6], p.oxide, 8);
  cylinder(m, 'exhaust-flue-east', 0.8, 1.1, 5.8, [10.5, 10.7, -6.8], p.metal, 8);
  // Louvred machinery bays and warning ribs around the lower side walls.
  for (let i = 0; i < 7; i++) {
    const z = -8 + i * 2.3;
    box(m, `west-louvre-${i}`, [0.2, 1.6, 1.65], [-13.75, 3.6, z], p.dark, false);
    box(m, `west-louvre-lip-${i}`, [0.35, 0.12, 1.8], [-13.7, 4.45, z], p.ochre, false);
  }
  for (const x of [-10, -7, 7, 10]) box(m, `front-warning-bar-${x}`, [1.2, 0.32, 0.16], [x, 1.25, 9.72], p.ochre, false);
  // Visible but non-interactive generator cores and buswork for a future R6 repair action.
  for (const [i, x] of [-8, 0, 8].entries()) {
    cylinder(m, `generator-core-${i}`, 2.0, 2.4, 3.2, [x, 2.7, 2.2], i === 1 ? p.oxide : p.metal, 10);
    cylinder(m, `generator-top-cap-${i}`, 2.1, 2.1, 0.35, [x, 4.5, 2.2], p.ochre, 10);
    for (let fin = 0; fin < 6; fin++) {
      const angle = fin * Math.PI / 3;
      const finMesh = box(m, `generator-fin-${i}-${fin}`, [0.22, 2.1, .4],
        [x + Math.cos(angle) * 2.1, 2.7, 2.2 + Math.sin(angle) * 2.1], p.dark, false);
      finMesh.rotation.y = -angle+Math.PI/2;
    }
    box(m, `generator-plinth-${i}`, [5, 0.5, 5], [x, 0.75, 2.2], p.rock);
  }
  box(m, 'control-console', [4.2, 1.6, 1.1], [7.8, 1.7, -5.5], p.dark);
  const kit=createKenneyStationKit(m.group,'alien-red-quarry');
  kit.place('system','kenney-quarry-diagnostic-terminal',[7.8,2.5,-5.5],[1.45,1,.96]);
  for (let lamp = 0; lamp < 4; lamp++) box(m, `console-indicator-${lamp}`, [0.32, 0.25, 0.08], [6.5 + lamp * 0.82, 2.2, -4.9], p.light, false);
  // CA03 native industrial dressing in the existing west maintenance edge.
  // The existing power-task console, doorway and all movement/support owners
  // remain where they were; each solid work surface is represented by the same
  // local box envelope used by this POI's collision adapter.
  const serviceFloor = 0.8;
  const benchX = -10.0, benchZ = -4.5;
  for (const [i, [dx, dz]] of [[-0.86, -0.31], [0.86, -0.31], [-0.86, 0.31], [0.86, 0.31]].entries())
    box(m, `ca03-maintenance-bench-leg-${i}`, [0.16, 0.9, 0.16], [benchX + dx, serviceFloor + 0.45, benchZ + dz], p.metal);
  box(m, 'ca03-maintenance-bench-top', [2.15, 0.18, 0.92], [benchX, serviceFloor + 0.98, benchZ], p.rock);
  box(m, 'ca03-maintenance-bench-front-rail', [1.72, 0.12, 0.12], [benchX, serviceFloor + 0.56, benchZ + 0.36], p.oxide, false);
  // Three individually readable spare-part trays on the bench; they are fixed
  // display geometry, not pickups, inventory, repair authority or rewards.
  for (let i = 0; i < 3; i++) {
    const x = benchX - 0.62 + i * 0.62;
    if(i===1){
      box(m, `ca03-spare-tray-${i}`, [0.5, 0.08, 0.46], [x, serviceFloor + 1.12, benchZ], p.ochre, false);
      box(m, `ca03-spare-tray-riser-${i}`, [0.08, 0.12, 0.46], [x - 0.25, serviceFloor + 1.19, benchZ], p.oxide, false);
    }else kit.place('container',`kenney-quarry-spare-canister-${i}`,[x,serviceFloor+1.07,benchZ],[.44,.48,.44],i*.7);
  }
  const rackX = -10.3, rackZ = -7.15;
  for (const [side, x] of [['west', rackX - 0.82], ['east', rackX + 0.82]] as const) {
    box(m, `ca03-material-rack-post-${side}`, [0.14, 2.25, 0.16], [x, serviceFloor + 1.125, rackZ], p.metal);
    for (const [level, y] of [[0, 0.26], [1, 1.02], [2, 1.78]] as const)
      box(m, `ca03-material-rack-shelf-${side}-${level}`, [0.18, 0.1, 1.42], [x, serviceFloor + y, rackZ], p.ochre, false);
  }
  for (let i = 0; i < 3; i++) {
    const z = rackZ - 0.48 + i * 0.48;
    box(m, `ca03-stored-insulator-${i}`, [0.42, 0.48, 0.38], [rackX, serviceFloor + 0.54 + (i % 2) * 0.76, z], i === 1 ? p.oxide : p.dark, false);
    box(m, `ca03-insulator-band-${i}`, [0.45, 0.08, 0.4], [rackX, serviceFloor + 0.58 + (i % 2) * 0.76, z], p.ochre, false);
  }
  // Protected cable/pipe brackets follow the same side utility run and stop
  // before the hall opening. They add visible depth without changing support.
  for (let i = 0; i < 4; i++) {
    const z = -10.2 + i * 1.1;
    box(m, `ca03-service-pipe-bracket-${i}`, [0.24, 0.18, 0.18], [-11.9, 2.95, z], p.metal, false);
    const conduit=box(m, `ca03-service-conduit-${i}`, [0.2, 0.14, 1.08], [-11.9, 3.12, z + 0.55], p.oxide, false);
    conduit.geometry.dispose();conduit.geometry=new THREE.CylinderGeometry(.093,.093,1.1,12);
    conduit.rotation.x=Math.PI/2;
  }
  // Exterior transformers, pipe elbows, handrails, and a fenced service bay.
  box(m, 'transformer-base', [6, 0.65, 5], [16, 0.6, -7], p.rock, false);
  for (let i = 0; i < 3; i++) {
    const coil=box(m, `transformer-coil-${i}`, [1.25, 3.2, 1.25], [14.3 + i * 1.7, 2.1, -7], p.oxide);
    // Continuous ceramic insulator profile with moulded concentric ribs.
    const profile=[new THREE.Vector2(.51,-1.6)];
    for(let rib=0;rib<8;rib++){
      const y=-1.53+rib*.4;
      profile.push(new THREE.Vector2(.46,y),new THREE.Vector2(.62,y+.08),new THREE.Vector2(.62,y+.17),new THREE.Vector2(.46,y+.25));
    }
    profile.push(new THREE.Vector2(.51,1.6));
    coil.geometry.dispose();coil.geometry=new THREE.LatheGeometry(profile,12);
    coil.userData.assetDescriptor={owner:'goal-a',assetId:'goal-a/red-quarry/transformer-coil-'+i,domainId:'alien-red-quarry',spaceId:'power-station',prototypeId:'red-industrial/ceramic-insulator',renderClass:'S0',collisionOwner:'original-transformer-envelope',resourceOwner:'quarry-power-station'};
    box(m, `transformer-top-${i}`, [1.5, 0.25, 1.5], [14.3 + i * 1.7, 3.85, -7], p.metal, false);
  }
  beam(m, 'service-pipe-west', new THREE.Vector3(-15, 2.8, 7), new THREE.Vector3(-15, 6.2, -4), 0.55, p.ochre);
  beam(m, 'service-pipe-east', new THREE.Vector3(15, 2.5, 7), new THREE.Vector3(15, 6.0, -8), 0.42, p.metal);
  for (const x of [14.5, 18]) {
    box(m, `service-fence-post-${x}`, [0.16, 1.5, 0.16], [x, 1.3, -11.5], p.metal, false);
  }
  box(m, 'service-fence-rail', [3.7, 0.12, 0.14], [16.25, 1.9, -11.5], p.ochre, false);
  return finish(m);
}

/** Compact 24m open conveyor with cross-braced truss and two driven drums. */
export function createRedGravelQuarryConveyor(): RedGravelPoiModel {
  const m = createModel('quarry-conveyor', 24, 8, 6.5);
  const p = m.palette;
  box(m, 'conveyor-bed', [22, 0.55, 2.4], [0, 2.9, 0], p.dark);
  box(m, 'conveyor-belt', [20.5, 0.12, 1.55], [0, 3.23, 0], p.oxide, false);
  for (const x of [-10, 10]) cylinder(m, `belt-drum-${x}`, 0.75, 0.75, 2.8, [x, 3.35, 0], p.metal, 8).rotation.x = Math.PI / 2;
  for (const x of [-9, -6, -3, 0, 3, 6, 9]) {
    for (const z of [-0.85, 0.85]) box(m, `truss-post-${x}-${z}`, [0.22, 2.5, 0.22], [x, 1.4, z], p.rusty);
    beam(m, `truss-cross-a-${x}`, new THREE.Vector3(x, 0.2, -0.85), new THREE.Vector3(x + 3, 2.6, 0.85), 0.12, p.ochre);
    beam(m, `truss-cross-b-${x}`, new THREE.Vector3(x, 2.6, 0.85), new THREE.Vector3(x + 3, 0.2, -0.85), 0.12, p.ochre);
  }
  for (const x of [-8, 0, 8]) cylinder(m, `support-foot-${x}`, 0.62, 0.8, 0.45, [x, 0.2, 0], p.rock, 6);
  box(m, 'ore-chute', [3.5, 1.4, 3], [7.8, 1.4, 0], p.dark);
  box(m, 'ore-bin', [4.2, 1.5, 3.5], [8.6, 0.85, 0], p.oxide);
  return finish(m);
}
