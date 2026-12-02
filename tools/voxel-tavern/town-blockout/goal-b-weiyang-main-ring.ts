import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, RingGeometry, Texture, TorusGeometry, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type WeiyangDeckId = 'lower' | 'middle' | 'upper';
/** Five docking/canon-bay anchors map to GB15; three expedition gates belong to GB22's later adapter. */
export type WeiyangPortId = 'docking' | 'bridge' | 'broadcast' | 'captain' | 'reactor';

export type WeiyangPoint = Readonly<{ east: number; north: number }>;
export type WeiyangPort = Readonly<{
  id: WeiyangPortId;
  deck: WeiyangDeckId;
  east: number;
  north: number;
  height: number;
  yaw: number;
  clearWidth: number;
  clearHeight: number;
}>;
export type WeiyangElevatorPhase = 'open' | 'closing' | 'traveling' | 'opening';
export type WeiyangPassengerFoot = Readonly<{ east: number; north: number; height: number }>;
export type WeiyangElevatorSnapshot = Readonly<{
  deck: WeiyangDeckId | undefined;
  target: WeiyangDeckId | undefined;
  phase: WeiyangElevatorPhase;
  carHeight: number;
  doorsOpen: boolean;
  passengerBoarded: boolean;
}>;

export type WeiyangRingOptions = Readonly<{
  center?: WeiyangPoint;
  deckHeights?: Readonly<Record<WeiyangDeckId, number>>;
  innerRadius?: number;
  outerRadius?: number;
  /** Art sample only: trim the upper outer bulkhead where it intersects the existing bridge room. */
  bridgeOuterVisualClearance?: boolean;
}>;

export type WeiyangKitAssets = Readonly<{
  corridorWide: Object3D;
  cables: Object3D;
  gateDoor: Object3D;
  floorDetailPanel: Object3D;
}>;

export const weiyangElevatorSpec=Object.freeze({doorSeconds:.75,travelSpeed:1.5,platformHalf:1.5,passengerRadius:.28});
const tau = Math.PI * 2;
const deckIds: readonly WeiyangDeckId[] = ['lower', 'middle', 'upper'];
const deckNames: Record<WeiyangDeckId, string> = { lower: '下层', middle: '中层', upper: '上层' };
const portAngles: Readonly<Record<WeiyangPortId, number>> = {
  docking: -Math.PI / 2,
  bridge: -Math.PI / 2,
  broadcast: Math.PI,
  captain: 0,
  reactor: Math.PI / 2,
};
const portDecks: Readonly<Record<WeiyangPortId, WeiyangDeckId>> = {
  docking: 'middle', bridge: 'upper', broadcast: 'middle', captain: 'upper', reactor: 'lower',
};
const radialPassages = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
const clampAngle = (angle: number) => ((angle % tau) + tau) % tau;
const angleDistance = (a: number, b: number) => {
  const delta = Math.abs(clampAngle(a) - clampAngle(b));
  return Math.min(delta, tau - delta);
};

function finitePositive(value: number, name: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be finite and > 0`);
}

function ringWallGeometry(radius: number, height: number, y: number, gaps: readonly number[], gapHalfAngle: number, bridgeGap?: number) {
  const vertices: number[] = [];
  const indices: number[] = [];
  const segments = 192;
  for (let segment = 0; segment < segments; segment++) {
    const a0 = tau * segment / segments;
    const a1 = tau * (segment + 1) / segments;
    const mid = (a0 + a1) / 2;
    if (gaps.some(gap => angleDistance(mid, gap) < gapHalfAngle)) continue;
    // Exact arc clipping at the actual 10.8m cabin sides, rather than
    // dropping complete adjacent hull segments or changing support.
    const begin=1.5*Math.PI-(bridgeGap??0),end=1.5*Math.PI+(bridgeGap??0);
    const spans=bridgeGap&&a0<end&&a1>begin
      ? [[a0,Math.min(a1,begin)],[Math.max(a0,end),a1]]
      : [[a0,a1]];
    for(const [from,to] of spans){
      if(to!<=from!+1e-9)continue;
      const base = vertices.length / 3;
      vertices.push(
        radius * Math.cos(from!), y, radius * Math.sin(from!),
        radius * Math.cos(to!), y, radius * Math.sin(to!),
        radius * Math.cos(to!), y + height, radius * Math.sin(to!),
        radius * Math.cos(from!), y + height, radius * Math.sin(from!),
      );
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addBox(parent: Group, geometry: BoxGeometry, material: MeshStandardMaterial | MeshBasicMaterial,
  name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.y = yaw;
  parent.add(mesh);
  return mesh;
}

/**
 * Reusable three-deck central ring for the candidate Weiyang hub.
 * Local space is centered at the hub; the group's map position defaults to (256,256),
 * with Three coordinates X=east and Z=-north. It deliberately does not register a room,
 * presence domain, transfer, or viewer mount; those remain host-owned.
 */
export function createGoalBWeiyangMainRing(options: WeiyangRingOptions = {}) {
  const center = options.center ?? { east: 256, north: 256 };
  const innerRadius = options.innerRadius ?? 36;
  const outerRadius = options.outerRadius ?? 40;
  const deckHeights = options.deckHeights ?? { lower: -6, middle: 0, upper: 6 };
  finitePositive(innerRadius, 'innerRadius');
  finitePositive(outerRadius, 'outerRadius');
  if (outerRadius <= innerRadius || outerRadius - innerRadius < 4) {
    throw new RangeError('Weiyang main ring requires at least 4 m of clear radial corridor');
  }
  if (![center.east, center.north, ...deckIds.map(id => deckHeights[id])].every(Number.isFinite)) {
    throw new RangeError('Weiyang ring center and deck heights must be finite');
  }
  if (!(deckHeights.lower < deckHeights.middle && deckHeights.middle < deckHeights.upper)) {
    throw new RangeError('Weiyang decks must be ordered lower < middle < upper');
  }

  const group = new Group();
  group.name = 'goal-b-weiyang-main-ring';
  group.position.set(center.east, 0, -center.north);
  const elevatorHoleRadius = 2.15;
  const elevatorPlatformHalf = weiyangElevatorSpec.platformHalf;
  const elevatorDoorWidth = 1.2;
  const elevatorDoorPlane = 1.62;
  const elevatorDoorDuration = weiyangElevatorSpec.doorSeconds;
  const elevatorTravelSpeed = weiyangElevatorSpec.travelSpeed;
  let elevatorDeck: WeiyangDeckId | undefined = 'middle';
  let elevatorTarget: WeiyangDeckId | undefined;
  let elevatorFromHeight = deckHeights.middle;
  let elevatorPhase: WeiyangElevatorPhase = 'open';
  let elevatorPhaseElapsed = 0;
  let elevatorCarHeight = deckHeights.middle;
  let elevatorTravelDuration = 0;
  let elevatorPreviousReportedHeight = deckHeights.middle;
  let passengerBoarded = false;
  let passengerOffsetEast = 0;
  let passengerOffsetNorth = 0;
  const landingDoorFraction = new Map<WeiyangDeckId, number>(deckIds.map(id => [id, id === 'middle' ? 1 : 0]));
  const landingDoorMeshes = new Map<WeiyangDeckId, { left: Mesh; right: Mesh }>();
  const landingThresholds = new Map<WeiyangDeckId, Mesh>();
  const hull = new MeshStandardMaterial({ color: 0x374553, roughness: .83, metalness: .24 });
  const hullPatch = new MeshStandardMaterial({ color: 0x56616a, roughness: .9, metalness: .12 });
  const deck = new MeshStandardMaterial({ color: 0x313c44, roughness: .94, metalness: .08 });
  const brass = new MeshStandardMaterial({ color: 0xb39a72, roughness: .68, metalness: .42 });
  const pipe = new MeshStandardMaterial({ color: 0x65717a, roughness: .67, metalness: .58 });
  const lamp = new MeshBasicMaterial({ color: 0x9bcdd9 });
  const geometries = new Set<BufferGeometry>();
  const materials = new Set([hull, hullPatch, deck, brass, pipe, lamp]);
  const boxGeometry = new BoxGeometry(1, 1, 1);
  geometries.add(boxGeometry);

  const decks: Record<WeiyangDeckId, Readonly<{ height: number; name: string }>> = {
    lower: { height: deckHeights.lower, name: deckNames.lower },
    middle: { height: deckHeights.middle, name: deckNames.middle },
    upper: { height: deckHeights.upper, name: deckNames.upper },
  };
  const doors: WeiyangPort[] = [];
  const portalFrames = new Map<string, Group>();

  function addRibInstances(parent: Group, y: number, radius: number, bridgeGap?:number) {
    const ribGeometry = new BoxGeometry(.29, 3.18, .38);
    geometries.add(ribGeometry);
    const ribMesh = new InstancedMesh(ribGeometry, hullPatch, 48);
    ribMesh.name = 'weiyang-ring-radial-ribs';
    const dummy = new Group();
    let count = 0;
    for (let index = 0; index < 48; index++) {
      const angle = tau * index / 48;
      // The physical cardinal openings must also remain clear of decorative ribs.
      if (radialPassages.some(gap => angleDistance(angle, gap) < .11) || (bridgeGap!==undefined && angleDistance(angle,-Math.PI/2)<bridgeGap+.2/radius)) continue;
      const point = new Vector3(radius * Math.cos(angle), y + 1.59, radius * Math.sin(angle));
      dummy.position.copy(point);
      dummy.rotation.set(0, -angle, 0);
      dummy.updateMatrix();
      ribMesh.setMatrixAt(count++, dummy.matrix);
    }
    ribMesh.count = count;
    ribMesh.instanceMatrix.needsUpdate = true;
    parent.add(ribMesh);
  }

  function addWallPanels(parent: Group, y: number, radius: number, bridgeGap?:number) {
    const geometry = new BoxGeometry(2.36, 1.82, .075);
    geometries.add(geometry);
    const panels = new InstancedMesh(geometry, hullPatch, 44);
    panels.name = 'weiyang-ring-repaired-bulkhead-panels';
    const dummy = new Group();
    let count = 0;
    for (let index = 0; index < 48; index++) {
      const angle = tau * (index + .5) / 48;
      if ([...Object.values(portAngles), ...radialPassages].some(gap => angleDistance(angle, gap) < .11) || (bridgeGap!==undefined && angleDistance(angle,-Math.PI/2)<bridgeGap+1.3/radius)) continue;
      dummy.position.set(radius * Math.cos(angle), y + 1.72, radius * Math.sin(angle));
      dummy.rotation.set(0, -angle, 0);
      dummy.updateMatrix();
      panels.setMatrixAt(count, dummy.matrix);
      panels.setColorAt(count, new Color(index % 4 === 0 ? 0x798590 : index % 3 === 0 ? 0x69757e : 0x8c969c));
      count++;
    }
    panels.count = count;
    panels.instanceMatrix.needsUpdate = true;
    parent.add(panels);
  }

  function addPortalFrame(parent: Group, id: WeiyangPortId, angle: number, y: number) {
    const radius = (innerRadius + outerRadius) / 2;
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
    const tangentYaw = Math.PI / 2 - angle;
    const frame = new Group();
    frame.name = `weiyang-port-${id}`;
    frame.position.set(x, y, z);
    frame.rotation.y = tangentYaw;
    // A four-metre opening clears the wider central ring; the inner clear arch remains 2.8 m tall.
    addBox(frame, boxGeometry, brass, 'port-left-jamb', -2.12, 1.56, 0, .24, 3.12, .32);
    addBox(frame, boxGeometry, brass, 'port-right-jamb', 2.12, 1.56, 0, .24, 3.12, .32);
    addBox(frame, boxGeometry, hull, 'port-header', 0, 3.02, 0, 4.48, .28, .34);
    addBox(frame, boxGeometry, lamp, 'port-identification-light', 0, 2.76, 0, 1.08, .055, .06);
    addBox(frame, boxGeometry, pipe, 'port-kick-plate', 0, .09, 0, 3.98, .18, .20);
    // A compact, nonverbal port glyph distinguishes otherwise identical
    // cabin thresholds. It is fixed decoration only: no route selection,
    // access state, text, or gameplay authority is encoded here.
    const portIndex = (Object.keys(portAngles) as WeiyangPortId[]).indexOf(id);
    const glyph = new Group();
    glyph.name = `port-${id}-visual-wayfinding-glyph`;
    glyph.userData = { visualOnly: true, text: false, authority: false, code: portIndex + 1 };
    glyph.position.set(1.48, 2.73, .19);
    frame.add(glyph);
    addBox(glyph, boxGeometry, hullPatch, 'glyph-recessed-backplate', 0, 0, 0, .42, .34, .045);
    const bars = portIndex + 1;
    for (let bar = 0; bar < bars; bar++) {
      const x = (bar - (bars - 1) / 2) * .065;
      addBox(glyph, boxGeometry, brass, `glyph-bar-${bar}`, x, 0, .027, .032, .20, .025);
    }
    parent.add(frame);
    portalFrames.set(`${y}:${id}`, frame);
    return frame;
  }

  // The frozen eight outer attachments cover all but two cardinal mouths.
  // These are deliberate closed bulkheads, not walkable space past the hull.
  const sealedOuterAngles:Partial<Record<WeiyangDeckId,number>>={lower:-Math.PI/2,upper:Math.PI/2};
  const consoleCenter={x:2.6,z:-4.9};
  function addSurface(y: number, name: WeiyangDeckId) {
    const layer = new Group();
    layer.name = `weiyang-${name}-deck-level`;
    const floor = new Mesh(new RingGeometry(innerRadius, outerRadius, 192), deck);
    floor.name = `weiyang-${name}-annular-walkway`;
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = y;
    layer.add(floor);
    geometries.add(floor.geometry);

    const ceiling = new Mesh(new RingGeometry(innerRadius, outerRadius, 192), hull);
    ceiling.name = `weiyang-${name}-service-ceiling`;
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = y + 3.42;
    layer.add(ceiling);
    geometries.add(ceiling.geometry);

    const gapHalfAngle = 2.05 / ((innerRadius + outerRadius) / 2);
    for (const radius of [innerRadius, outerRadius]) {
      const bridgeGap=options.bridgeOuterVisualClearance&&name==='upper'&&radius===outerRadius?Math.asin(Math.min(.95,5.4/radius)):undefined;
      const wallGeometry = ringWallGeometry(radius, 3.2, y, [...Object.values(portAngles), ...radialPassages], gapHalfAngle,bridgeGap);
      const wallMesh = new Mesh(wallGeometry, hull);
      wallMesh.name = radius === outerRadius ? `weiyang-${name}-outer-bulkhead` : `weiyang-${name}-inner-bulkhead`;
      layer.add(wallMesh);
      geometries.add(wallGeometry);
      addRibInstances(layer, y, radius,bridgeGap);
      addWallPanels(layer, y, radius,bridgeGap);
    }

    const sealed=sealedOuterAngles[name];
    if(sealed!==undefined){
      const x=outerRadius*Math.cos(sealed),z=outerRadius*Math.sin(sealed);
      const yaw=Math.PI/2-sealed;
      addBox(layer,boxGeometry,hullPatch,'weiyang-'+name+'-sealed-outer-bulkhead',x,y+1.60,z,4.35,3.2,.22,yaw);
      for(const s of [-1,1]){
        const tx=Math.sin(sealed)*s*1.68,tz=-Math.cos(sealed)*s*1.68;
        addBox(layer,boxGeometry,brass,'weiyang-'+name+'-sealed-bulkhead-stile',x+tx,y+1.60,z+tz,.16,3.20,.28,yaw);
      }
    }
    // Four open spokes let ordinary walking reach the central lift lobby from the ring.
    // Overlap both adjoining floors so the capsule can cross the seams.
    const spokeStart = 6.95, spokeEnd = innerRadius + .35;
    const spokeLength = spokeEnd - spokeStart;
    for (const angle of radialPassages) {
      const spoke = addBox(layer, boxGeometry, deck, `weiyang-${name}-radial-connector`,
        Math.cos(angle) * (spokeEnd + spokeStart) / 2, y - .055, Math.sin(angle) * (spokeEnd + spokeStart) / 2,
        spokeLength, .11, 4, -angle);
      spoke.userData.clearWidth = 4;
      addBox(layer, boxGeometry, hull, `weiyang-${name}-spoke-ceiling`,
        Math.cos(angle) * (spokeEnd + spokeStart) / 2, y + 3.42, Math.sin(angle) * (spokeEnd + spokeStart) / 2,
        spokeLength, .14, 4.1, -angle);
    }
    const coreFloor = new Mesh(new RingGeometry(elevatorHoleRadius, 7.4, 48), deck);
    coreFloor.name = `weiyang-${name}-lift-lobby-floor`;
    coreFloor.rotation.x = -Math.PI / 2;
    coreFloor.position.y = y - .06;
    layer.add(coreFloor);
    geometries.add(coreFloor.geometry);
    const coreCeiling = new Mesh(new RingGeometry(elevatorHoleRadius, 7.4, 48), hull);
    coreCeiling.name = `weiyang-${name}-lift-lobby-ceiling`;
    coreCeiling.rotation.x = Math.PI / 2;
    coreCeiling.position.y = y + 3.42;
    layer.add(coreCeiling);
    geometries.add(coreCeiling.geometry);

    // Low-profile light strips and fixed conduits read the worn, maintained ship without point-light spam.
    for (let index = 0; index < 32; index++) {
      const angle = tau * index / 32;
      const r = (innerRadius + outerRadius) / 2;
      const x = r * Math.cos(angle), z = r * Math.sin(angle);
      const strip = addBox(layer, boxGeometry, lamp, `weiyang-${name}-service-light`, x, y + 3.30, z,
        .72, .035, .10, -angle);
      strip.userData.emissiveBudget = 'mesh-basic-no-point-light';
    }
    for (const radius of [outerRadius + .11, innerRadius - .11]) {
      const pipeMesh = new Mesh(new TorusGeometry(radius, .085, 6, 192), pipe);
      pipeMesh.name = `weiyang-${name}-continuous-service-pipe`;
      pipeMesh.rotation.x = Math.PI / 2;
      pipeMesh.position.y = y + 3.12;
      layer.add(pipeMesh);
      geometries.add(pipeMesh.geometry);
    }

    for (const [id, angle] of Object.entries(portAngles) as [WeiyangPortId, number][]) {
      if (portDecks[id] !== name) continue;
      addPortalFrame(layer, id, angle, y);
      const radius = (innerRadius + outerRadius) / 2;
      const pointEast = center.east + radius * Math.cos(angle);
      const pointNorth = center.north - radius * Math.sin(angle);
      doors.push({
        id, deck: name as WeiyangDeckId, east: pointEast, north: pointNorth, height: y,
        yaw: Math.PI / 2 - angle, clearWidth: 2.28, clearHeight: 2.53,
      });
    }

    // A restrained bolted service hatch and maintenance console on each level.
    const hatch = addBox(layer, boxGeometry, brass, `weiyang-${name}-service-hatch`,
      0, y + .015, -5.45, 1.4, .03, 1.05, .18);
    hatch.userData.openableByHost = true;
    addBox(layer, boxGeometry, hullPatch, `weiyang-${name}-maintenance-console`,
      consoleCenter.x, y + .64, consoleCenter.z, 1.35, 1.18, .48);
    addBox(layer, boxGeometry, lamp, `weiyang-${name}-console-status`,
      consoleCenter.x, y + .92, consoleCenter.z+.25, .48, .08, .025);
    group.add(layer);
  }

  for (const id of deckIds) addSurface(deckHeights[id], id);

  // Shared central elevator trunk, car frame, and three genuinely aligned landing portals.
  const lift = new Group();
  lift.name = 'weiyang-central-elevator-core';
  const shaftHeight = deckHeights.upper - deckHeights.lower + 3.4;
  for (const [x, z] of [[-2.15, 0], [2.15, 0], [0, -2.15], [-1.25, 2.15], [1.25, 2.15]]) {
    addBox(lift, boxGeometry, hull, 'weiyang-elevator-open-shaft-guide', x, (deckHeights.upper + deckHeights.lower) / 2 + 1.62, z, .12, shaftHeight, .12);
  }
  const car = new Group();
  car.name = 'weiyang-elevator-open-car';
  const carFloor = addBox(car, boxGeometry, deck, 'weiyang-elevator-car-platform', 0, -.06, 0, 3, .12, 3);
  carFloor.userData.headroomMeters = 2.35;
  addBox(car, boxGeometry, hullPatch, 'weiyang-elevator-car-back-wall', 0, 1.15, -1.46, 2.9, 2.3, .08);
  addBox(car, boxGeometry, hullPatch, 'weiyang-elevator-car-left-wall', -1.46, 1.15, 0, .08, 2.3, 2.9);
  addBox(car, boxGeometry, hullPatch, 'weiyang-elevator-car-right-wall', 1.46, 1.15, 0, .08, 2.3, 2.9);
  lift.add(car);
  for (const id of deckIds) {
    const y = deckHeights[id];
    addBox(lift, boxGeometry, brass, `weiyang-${id}-elevator-jamb-left`, -1.02, y + 1.35, 1.33, .18, 2.7, .18);
    addBox(lift, boxGeometry, brass, `weiyang-${id}-elevator-jamb-right`, 1.02, y + 1.35, 1.33, .18, 2.7, .18);
    const left = addBox(lift, boxGeometry, hullPatch, `weiyang-${id}-elevator-door-left`, -.6, y + 1.35, elevatorDoorPlane, elevatorDoorWidth, 2.7, .12);
    const right = addBox(lift, boxGeometry, hullPatch, `weiyang-${id}-elevator-door-right`, .6, y + 1.35, elevatorDoorPlane, elevatorDoorWidth, 2.7, .12);
    landingDoorMeshes.set(id, { left, right });
    // Retractable sill spans the real .65 m opening between the square car
    // and annular lobby only after docking; never bridges an empty shaft.
    const threshold = addBox(lift, boxGeometry, brass, `weiyang-${id}-elevator-threshold`, 0, y - .06, 1.95, 1.8, .12, .94);
    threshold.userData.dynamicLanding = true;
    landingThresholds.set(id, threshold);
    addBox(lift, boxGeometry, lamp, `weiyang-${id}-elevator-call-light`, 1.22, y + 1.6, 1.33, .08, .3, .08);
  }
  function syncElevatorVisuals() {
    car.position.y = elevatorCarHeight;
    for (const id of deckIds) {
      const fraction = landingDoorFraction.get(id) ?? 0;
      const leaves = landingDoorMeshes.get(id)!;
      leaves.left.position.x = -elevatorDoorWidth / 2 - fraction * 1.2;
      leaves.right.position.x = elevatorDoorWidth / 2 + fraction * 1.2;
      landingThresholds.get(id)!.visible = elevatorPhase === 'open' && elevatorDeck === id;
    }
  }
  syncElevatorVisuals();
  group.add(lift);

  const ports = (Object.keys(portAngles) as WeiyangPortId[]).map(id => doors.find(port => port.id === id)!);
  const kitRoot = new Group();
  kitRoot.name = 'weiyang-kenney-space-kit-details';
  group.add(kitRoot);
  const kitMaterials = new Set<{ dispose(): void }>();
  let disposed = false;
  let kitAssetsMounted = false;
  let ownedKitAssets: WeiyangKitAssets | undefined;

  function recoloredClone(source: Object3D, tint: number, name: string) {
    const clone = source.clone(true);
    clone.name = name;
    clone.traverse(object => {
      if (object.type !== 'Mesh') return;
      const mesh = object as Mesh;
      const recolor = (material: MeshStandardMaterial | MeshBasicMaterial) => {
        const copy = material.clone();
        if ('color' in copy) copy.color.set(tint);
        if ('roughness' in copy) copy.roughness = .82;
        if ('metalness' in copy) copy.metalness = .18;
        kitMaterials.add(copy);
        return copy;
      };
      const material = mesh.material;
      mesh.material = Array.isArray(material)
        ? material.map(item => recolor(item as MeshStandardMaterial | MeshBasicMaterial))
        : recolor(material as MeshStandardMaterial | MeshBasicMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    return clone;
  }

  function mountKitAssets(assets: WeiyangKitAssets, takeOwnership = false) {
    if (disposed) throw new Error('Cannot mount assets on a disposed Weiyang ring');
    if (kitAssetsMounted) return 0;
    for (const key of ['corridorWide', 'cables', 'gateDoor', 'floorDetailPanel'] as const) {
      let meshFound = false;
      assets[key].traverse(object => { if (object.type === 'Mesh') meshFound = true; });
      if (!meshFound) throw new TypeError(`Kenney asset ${key} contains no mesh`);
    }
    if (takeOwnership) ownedKitAssets = assets;
    const corridorTint = 0x66747c;
    const cableTint = 0xb39a72;
    const gateTint = 0x56616a;
    const panelTint = 0x374553;
    let placements = 0;

    // Modular Space Kit's 8 m corridor module is scaled to a 4 m passage module.
    // It dresses the existing Four spoke support surface; collision remains host/support owned.
    for (const deckId of deckIds) {
      const y = deckHeights[deckId];
      for (const angle of radialPassages) {
        for (let index = 0; index < 7; index++) {
          const radius = 9.5 + index * 4;
          const module = recoloredClone(assets.corridorWide, corridorTint, `kenney-corridor-${deckId}-${angle}-${index}`);
          module.position.set(radius * Math.cos(angle), y, radius * Math.sin(angle));
          module.rotation.y = Math.PI / 2 - angle;
          module.scale.set(.5, .8, .5);
          kitRoot.add(module);
          placements++;
        }
      }
      // The source door leaf is hidden: the licensed frame now trims the five clear 4 m ports.
      for (const port of doors.filter(candidate => candidate.deck === deckId)) {
        const frame = recoloredClone(assets.gateDoor, gateTint, `kenney-open-port-${deckId}-${port.id}`);
        frame.traverse(object => { if (object.type === 'Mesh' && object.name === 'door') object.visible = false; });
        const local = localPoint(port.east, port.north);
        frame.position.set(local.x, y, local.z);
        frame.rotation.y = port.yaw;
        frame.scale.set(.95, .68, .9);
        kitRoot.add(frame);
        portalFrames.get(`${y}:${port.id}`)!.visible = false;
        placements++;
      }
      // Kit cable bundles sit under the ceiling around the annulus, away from portal gaps.
      for (let index = 0; index < 8; index++) {
        const angle = tau * (index + .5) / 8;
        const cable = recoloredClone(assets.cables, cableTint, `kenney-ceiling-cable-${deckId}-${index}`);
        cable.position.set(38 * Math.cos(angle), y + 3.18, 38 * Math.sin(angle));
        cable.rotation.y = -angle;
        cable.scale.set(.85, 1, .85);
        kitRoot.add(cable);
        placements++;
      }
      // Thin authored floor panels add removable maintenance plates without changing support.
      for (let index = 0; index < 8; index++) {
        const angle = tau * index / 8 + Math.PI / 8;
        const panel = recoloredClone(assets.floorDetailPanel, panelTint, `kenney-floor-service-panel-${deckId}-${index}`);
        panel.position.set(38 * Math.cos(angle), y + .01, 38 * Math.sin(angle));
        panel.rotation.y = -angle;
        panel.scale.set(2.2, .18, 1.2);
        kitRoot.add(panel);
        placements++;
      }
    }
    kitAssetsMounted = true;
    return placements;
  }
  function localPoint(east: number, north: number) {
    return { x: east - center.east, z: -(north - center.north) };
  }
  function isOnElevatorPlatform(x: number, z: number, margin = 0) {
    return Math.abs(x) <= elevatorPlatformHalf - margin && Math.abs(z) <= elevatorPlatformHalf - margin;
  }
  function elevatorSnapshot(): WeiyangElevatorSnapshot {
    return { deck: elevatorDeck, target: elevatorTarget, phase: elevatorPhase, carHeight: elevatorCarHeight,
      doorsOpen: elevatorPhase === 'open', passengerBoarded };
  }
  function boardPassenger(foot: WeiyangPassengerFoot) {
    if (disposed || elevatorPhase !== 'open' || !elevatorDeck || passengerBoarded ||
        ![foot.east, foot.north, foot.height].every(Number.isFinite) || Math.abs(foot.height - deckHeights[elevatorDeck]) > .08) return false;
    const local = localPoint(foot.east, foot.north);
    if (Math.abs(local.x) > elevatorPlatformHalf - .28 || Math.abs(local.z) > elevatorPlatformHalf - .28) return false;
    passengerOffsetEast = foot.east - center.east;
    passengerOffsetNorth = foot.north - center.north;
    passengerBoarded = true;
    return true;
  }
  function requestElevatorDeck(target: WeiyangDeckId) {
    if (!passengerBoarded) return false;
    return startElevatorTravel(target);
  }
  function callElevatorDeck(target:WeiyangDeckId){
    if(passengerBoarded)return false;
    return startElevatorTravel(target);
  }
  function startElevatorTravel(target:WeiyangDeckId){
    if (disposed || elevatorPhase !== 'open' || !deckIds.includes(target) || !elevatorDeck) return false;
    if (target === elevatorDeck) return true;
    elevatorTarget = target;
    elevatorFromHeight = elevatorCarHeight;
    elevatorPhase = 'closing';
    elevatorPhaseElapsed = 0;
    return true;
  }
  /** Rebuild the original car from a committed service receipt. This changes
   * car geometry only; it never changes any player's domain or accepted foot. */
  function restoreElevatorDock(deckId:WeiyangDeckId){
    if(disposed||!deckIds.includes(deckId))return false;
    elevatorDeck=deckId;elevatorTarget=undefined;elevatorFromHeight=deckHeights[deckId];
    elevatorPhase='open';elevatorPhaseElapsed=0;elevatorCarHeight=deckHeights[deckId];elevatorTravelDuration=0;
    elevatorPreviousReportedHeight=elevatorCarHeight;passengerBoarded=false;passengerOffsetEast=passengerOffsetNorth=0;
    for(const id of deckIds)landingDoorFraction.set(id,id===deckId?1:0);
    syncElevatorVisuals();return true;
  }
  function advanceElevator(seconds: number) {
    if (disposed) throw new Error('Cannot advance a disposed Weiyang ring elevator');
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Elevator delta time must be finite and >= 0');
    // Bound one host tick to 0.25 s so a long frame hitch cannot teleport a boarded player.
    let remaining = Math.min(seconds, .25);
    let guard = 0;
    while (remaining > 0 && elevatorPhase !== 'open' && guard++ < 8) {
      const duration = elevatorPhase === 'traveling' ? elevatorTravelDuration : elevatorDoorDuration;
      const step = Math.min(remaining, duration - elevatorPhaseElapsed);
      elevatorPhaseElapsed += step;
      remaining -= step;
      if (elevatorPhase === 'traveling') {
        const t = Math.min(1, elevatorPhaseElapsed / elevatorTravelDuration);
        elevatorCarHeight = elevatorFromHeight + (deckHeights[elevatorTarget!] - elevatorFromHeight) * t;
      }
      if (elevatorPhaseElapsed + 1e-9 >= duration) {
        if (elevatorPhase === 'closing') {
          for (const id of deckIds) landingDoorFraction.set(id, 0);
          elevatorPhase = 'traveling';
          elevatorPhaseElapsed = 0;
          elevatorTravelDuration = Math.abs(deckHeights[elevatorTarget!] - elevatorFromHeight) / elevatorTravelSpeed;
        } else if (elevatorPhase === 'traveling') {
          elevatorCarHeight = deckHeights[elevatorTarget!];
          elevatorDeck = elevatorTarget;
          elevatorPhase = 'opening';
          elevatorPhaseElapsed = 0;
        } else {
          elevatorPhase = 'open';
          elevatorPhaseElapsed = 0;
          elevatorDeck = elevatorTarget;
          elevatorTarget = undefined;
          for (const id of deckIds) landingDoorFraction.set(id, id === elevatorDeck ? 1 : 0);
        }
      }
    }
    if (elevatorPhase === 'closing') for (const id of deckIds) landingDoorFraction.set(id, Math.max(0, 1 - elevatorPhaseElapsed / elevatorDoorDuration));
    else if (elevatorPhase === 'opening') {
      for (const id of deckIds) landingDoorFraction.set(id, id === elevatorDeck ? Math.min(1, elevatorPhaseElapsed / elevatorDoorDuration) : 0);
    }
    syncElevatorVisuals();
    const deltaY = passengerBoarded ? elevatorCarHeight - elevatorPreviousReportedHeight : 0;
    elevatorPreviousReportedHeight = elevatorCarHeight;
    return { snapshot: elevatorSnapshot(), passengerDelta: { east: 0, north: 0, height: deltaY },
      passengerFoot: passengerBoarded ? { east: center.east + passengerOffsetEast,
        north: center.north + passengerOffsetNorth, height: elevatorCarHeight } : undefined };
  }
  function exitPassenger(foot: WeiyangPassengerFoot) {
    if (disposed || !passengerBoarded || elevatorPhase !== 'open' || !elevatorDeck ||
        Math.abs(foot.east - center.east - passengerOffsetEast) > .08 ||
        Math.abs(foot.north - center.north - passengerOffsetNorth) > .08 ||
        Math.abs(foot.height - elevatorCarHeight) > .08) return false;
    passengerBoarded = false;
    return true;
  }
  function blockedAt(east: number, north: number, feet: number, radius = .28, bodyHeight = 1.8) {
    if (disposed || ![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight < 1.8) return true;
    const local = localPoint(east, north);
    const radial = Math.hypot(local.x, local.z);
    // Keep the actual maintenance console solid without blocking a cardinal spoke.
    if(Math.hypot(Math.max(0,Math.abs(local.x-consoleCenter.x)-.675),Math.max(0,Math.abs(local.z-consoleCenter.z)-.24))<=radius && deckIds.some(id=>feet<deckHeights[id]+1.23&&feet+bodyHeight>deckHeights[id]+.05))return true;
    const ridesCar = passengerBoarded && Math.abs(local.x - passengerOffsetEast) <= .08 &&
      Math.abs(-local.z - passengerOffsetNorth) <= .08 && Math.abs(feet - elevatorCarHeight) < .08;
    if (radial < elevatorHoleRadius + radius) {
      for (const id of deckIds) {
        const landingHeight = deckHeights[id];
        const capsuleOverlapsLanding = feet < landingHeight + bodyHeight && feet + bodyHeight > landingHeight;
        const carDockedOpen = elevatorPhase === 'open' && elevatorDeck === id && Math.abs(feet - landingHeight) < .08;
        if (capsuleOverlapsLanding && !carDockedOpen && !ridesCar) return true;
      }
    }
    if (Math.abs(local.z - elevatorDoorPlane) < radius + .06 && Math.abs(local.x) < 1.5) {
      for (const id of deckIds) {
        const landingHeight = deckHeights[id];
        if ((landingDoorFraction.get(id) ?? 0) < .999 && feet < landingHeight + 2.7 && feet + bodyHeight > landingHeight) return true;
      }
    }
    return false;
  }
  function supportedAt(east: number, north: number, deckId: WeiyangDeckId) {
    if (![east, north].every(Number.isFinite) || !deckIds.includes(deckId)) return;
    const { x, z } = localPoint(east, north);
    const radius = Math.hypot(x, z);
    const onRing = radius >= innerRadius + .16 && radius <= outerRadius - .16;
    const inSpoke = radius >= 6.95 && radius <= innerRadius + .45 &&
      radialPassages.some(angle => {
        const along = x * Math.cos(angle) + z * Math.sin(angle);
        const across = Math.abs(-x * Math.sin(angle) + z * Math.cos(angle));
        return along >= 6.95 && along <= innerRadius + .35 && across <= 2;
      });
    const inLobby = radius <= 7.1 && radius >= elevatorHoleRadius;
    const onCar = isOnElevatorPlatform(x, z) && elevatorPhase === 'open' && elevatorDeck === deckId;
    const onThreshold = elevatorPhase === 'open' && elevatorDeck === deckId && Math.abs(x) <= .9 && z >= 1.48 && z <= 2.42;
    if (onRing || inSpoke || inLobby || onCar || onThreshold) return deckHeights[deckId];
  }
  function isWalkable(east: number, north: number, deckId: WeiyangDeckId, radius = .27) {
    if (!Number.isFinite(radius) || radius < 0) return false;
    const { x, z } = localPoint(east, north);
    const radial = Math.hypot(x, z);
    if (radial >= innerRadius + radius && radial <= outerRadius - radius) return true;
    if (radial <= 7.1 - radius && radial >= elevatorHoleRadius + radius) return true;
    if (isOnElevatorPlatform(x, z, radius) && elevatorPhase === 'open' && elevatorDeck === deckId) return true;
    // Validate the whole footprint against the UNION of the real floors,
    // rather than demanding that it fit wholly on either side of a joint.
    if (supportedAt(east, north, deckId) === undefined) return false;
    for (let i = 0; i < 16; i++) {
      const a = i * tau / 16;
      if (supportedAt(east + radius * Math.cos(a), north + radius * Math.sin(a), deckId) === undefined) return false;
    }
    // The sill is front-facing only. Keep the car's side/back walls solid.
    if (radial < elevatorHoleRadius + radius && !(elevatorPhase === 'open' && elevatorDeck === deckId && Math.abs(x) <= .9 - radius && z >= 0)) return false;
    return true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    kitRoot.clear();
    for (const material of kitMaterials) material.dispose();
    kitMaterials.clear();
    if (ownedKitAssets) {
      const sourceGeometries = new Set<BufferGeometry>();
      const sourceMaterials = new Set<{ dispose(): void }>();
      const sourceTextures = new Set<Texture>();
      for (const source of Object.values(ownedKitAssets)) source.traverse(object => {
        if (object.type !== 'Mesh') return;
        const mesh = object as Mesh;
        sourceGeometries.add(mesh.geometry);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          sourceMaterials.add(material);
          for (const value of Object.values(material)) {
            if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
              sourceTextures.add(value as Texture);
            }
          }
        }
      });
      for (const geometry of sourceGeometries) geometry.dispose();
      for (const material of sourceMaterials) material.dispose();
      for (const texture of sourceTextures) texture.dispose();
      ownedKitAssets = undefined;
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometries.clear();
    materials.clear();
  }

  return {
    group,
    center,
    innerRadius,
    outerRadius,
    decks,
    ports,
    floorHeightAt: supportedAt,
    isWalkable,
    elevatorSnapshot,
    boardPassenger,
    requestElevatorDeck,callElevatorDeck,restoreElevatorDock,
    advanceElevator,
    exitPassenger,
    blockedAt,
    mountKitAssets,
    dispose,
  };
}

/** Browser-side adapter only; callers load these once and may reuse the GLTF scene sources. */
export async function loadGoalBWeiyangKitAssets(
  baseUrl = '/models/goal-world/B/weiyang/',
  loader: GLTFLoader = new GLTFLoader(),
): Promise<WeiyangKitAssets> {
  const load = async (file: string) => (await loader.loadAsync(`${baseUrl}${file}`)).scene;
  const [corridorWide, cables, gateDoor, floorDetailPanel] = await Promise.all([
    load('modular-space-kit/corridor-wide.glb'),
    load('modular-space-kit/cables.glb'),
    load('modular-space-kit/gate-door.glb'),
    load('modular-space-kit/template-floor-detail-a.glb'),
  ]);
  return { corridorWide, cables, gateDoor, floorDetailPanel };
}

/** Ready-to-mount candidate path: load the four published Kenney GLBs and attach recolored copies. */
export async function createGoalBWeiyangMainRingWithKenneyAssets(
  options: WeiyangRingOptions = {},
  baseUrl = '/models/goal-world/B/weiyang/',
  loader: GLTFLoader = new GLTFLoader(),
) {
  const ring = createGoalBWeiyangMainRing(options);
  try {
    const assets = await loadGoalBWeiyangKitAssets(baseUrl, loader);
    ring.mountKitAssets(assets, true);
    return ring;
  } catch (error) {
    ring.dispose();
    throw error;
  }
}
