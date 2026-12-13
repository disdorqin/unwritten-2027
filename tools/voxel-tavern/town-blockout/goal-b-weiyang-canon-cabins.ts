import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Material, type Texture,
} from 'three';
import { createGoalBWeiyangMainRing } from './goal-b-weiyang-main-ring.js';
import { createOrbitalLivingCabin } from './orbital-living-cabin.js';
import { createOrbitalObservationCabin } from './orbital-observation-cabin.js';
import { attachGoalBWeiyangCabinDetails } from './goal-b-weiyang-cabin-details.js';
import {mountWeiyangFinalArt} from './goal-b-weiyang-final-art';
import {mountWeiyangCabinArt,type WeiyangArtKit} from './goal-b-weiyang-art-kit.js';
import {cabinFixtureRect,roomRect,type RoomLocalSupport,type WeiyangStaticRoom} from '../../../src/shared/weiyang-static-room-support';

export type GoalBWeiyangCabinId = 'docking' | 'bridge' | 'broadcast' | 'captain' | 'reactor';
type Ring = ReturnType<typeof createGoalBWeiyangMainRing>;
type LegacyCabin = {
  group: Group;
  floorHeightAt(east: number, north: number): number | undefined;
  isWalkable(east: number, north: number, radius?: number): boolean;
  sourceSupport:RoomLocalSupport;
  dispose(): void;
};
type CabinBlocker = Readonly<{ minX: number; maxX: number; minNorth: number; maxNorth: number }>;
type LocalCabinFixture = Readonly<{ group: Group; blockers: readonly CabinBlocker[] }>;

const labels: Readonly<Record<GoalBWeiyangCabinId, string>> = {
  docking: '对接环', bridge: '舰桥', broadcast: '广播室', captain: '船长室', reactor: '轮机核心',
};
const extents: Readonly<Record<GoalBWeiyangCabinId, number>> = {
  docking: 8, bridge: 13, broadcast: 9, captain: 9.6, reactor: 12,
};

/**
 * R1 cabin assembly candidate. It mounts the existing living/observation cabin
 * models at the five frozen ring ports and fills only the absent docking,
 * broadcast and reactor interiors with local visual fixtures. No host, access,
 * transfer, event or persistence authority is created here.
 */
export function createGoalBWeiyangCanonCabins(ringArgument?: Ring, windowSkyTexture?: Texture,artKit?:WeiyangArtKit) {
  const ownsRing = ringArgument === undefined;
  const ring = ringArgument ?? createGoalBWeiyangMainRing({bridgeOuterVisualClearance:!!artKit});
  const group = new Group();
  group.name = 'goal-b-weiyang-canon-cabins';
  ring.group.add(group);
  const ownedGeometry = new Set<BufferGeometry>();
  const ownedMaterial = new Set<Material>();
  const fixtures: Group[] = [];
  const fixtureBlockers = new Map<GoalBWeiyangCabinId, readonly CabinBlocker[]>();
  const imported = new Map<GoalBWeiyangCabinId, LegacyCabin>();
  const sources: Record<GoalBWeiyangCabinId, 'legacy-orbital' | 'goal-b-local-fixture'> = {
    docking: 'goal-b-local-fixture', bridge: 'legacy-orbital', broadcast: 'goal-b-local-fixture',
    captain: 'legacy-orbital', reactor: 'goal-b-local-fixture',
  };
  const doors = new Map(ring.ports.map(port => [port.id, port]));
  const slots = (Object.keys(labels) as GoalBWeiyangCabinId[]).map(id => {
    const port = doors.get(id);
    if (!port) throw new Error(`Missing frozen Weiyang cabin port: ${id}`);
    if (port.clearWidth < 2.28 || port.clearHeight < 2.53) throw new Error(`Insufficient ${id} port aperture`);
    const room = new Group();
    room.name = `goal-b-weiyang-cabin-${id}`;
    room.position.set(port.east - ring.center.east, port.height, -(port.north - ring.center.north));
    // Cabin +north points away from the hub; yaw is the outward-facing port normal.
    room.rotation.y = port.yaw + Math.PI;
    group.add(room);

    if (id === 'bridge') {
      const legacy = createOrbitalObservationCabin();
      legacy.group.name = `${room.name}-legacy-observation-panoramic-bridge`;
      if (windowSkyTexture) {
        const window = legacy.group.getObjectByName('observation-window-night');
        if (!(window instanceof Mesh) || !(window.material instanceof MeshBasicMaterial)) {
          legacy.dispose();
          throw new Error('Weiyang bridge is missing its observation-window-night material target');
        }
        window.material.map = windowSkyTexture;
        window.material.color.set(0xffffff);
        fitPanoramaToWindow(window, windowSkyTexture);
        window.material.needsUpdate = true;
      }
      room.add(legacy.group);
      imported.set(id, legacy);
    } else if (id === 'captain') {
      const legacy = createOrbitalLivingCabin();
      legacy.group.name = `${room.name}-legacy-living-captain-suite`;
      room.add(legacy.group);
      imported.set(id, legacy);
    } else {
      const fixture = buildLocalCabinFixture(id, extents[id], ownedGeometry, ownedMaterial);
      fixtures.push(fixture.group);
      fixtureBlockers.set(id, fixture.blockers);
      room.add(fixture.group);
    }
    return Object.freeze({ id, label: labels[id], source: sources[id], port, room });
  });
  const cabinDetails = attachGoalBWeiyangCabinDetails({ cabins: slots });
  const art=artKit?mountWeiyangCabinArt(artKit,slots.find(slot=>slot.id==='bridge')!.room,slots.find(slot=>slot.id==='reactor')!.room,windowSkyTexture):undefined;
  const finalArt=artKit?mountWeiyangFinalArt(artKit,slots.map(s=>s.room)):undefined;
  if(art){
    fixtureBlockers.set('bridge',art.blockers.bridge);
    fixtureBlockers.set('reactor',[...(fixtureBlockers.get('reactor')??[]),...art.blockers.reactor]);
  }

  function toCabinLocal(id: GoalBWeiyangCabinId, east: number, north: number) {
    const port = doors.get(id)!;
    const theta = port.yaw + Math.PI;
    const dx = east - port.east;
    const dz = -(north - port.north);
    return {
      east: dx * Math.cos(theta) - dz * Math.sin(theta),
      north: -(dx * Math.sin(theta) + dz * Math.cos(theta)),
    };
  }

  function floorHeightAt(east: number, north: number, id: GoalBWeiyangCabinId) {
    if (![east, north].every(Number.isFinite)) return undefined;
    const local = toCabinLocal(id, east, north);
    const baseHeight = doors.get(id)!.height;
    if (id === 'bridge' || id === 'captain') {
      const localHeight = imported.get(id)?.floorHeightAt(local.east, local.north);
      return localHeight === undefined ? undefined : baseHeight + localHeight;
    }
    if (Math.abs(local.east) <= 2.6 && local.north >= 0 && local.north <= extents[id]) return baseHeight;
    return undefined;
  }

  function isWalkable(east: number, north: number, id: GoalBWeiyangCabinId, radius = .27) {
    if (![east, north, radius].every(Number.isFinite) || radius < 0) return false;
    const local = toCabinLocal(id, east, north);
    const cabinClear = id === 'bridge' || id === 'captain'
      ? imported.get(id)?.isWalkable(local.east, local.north, radius) ?? false
      : Math.abs(local.east) <= 2.6 - radius && local.north >= radius && local.north <= extents[id] - radius;
    if (!cabinClear || !cabinDetails.isWalkable(id, local.east, local.north, radius)) return false;
    const dx = (blocker: CabinBlocker) => Math.max(blocker.minX - local.east, local.east - blocker.maxX, 0);
    const dn = (blocker: CabinBlocker) => Math.max(blocker.minNorth - local.north, local.north - blocker.maxNorth, 0);
    return !(fixtureBlockers.get(id) ?? []).some(blocker => Math.hypot(dx(blocker), dn(blocker)) <= radius);
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    finalArt?.dispose();art?.dispose();
    cabinDetails.dispose();
    for (const item of imported.values()) item.dispose();
    for (const geometry of ownedGeometry) geometry.dispose();
    for (const material of ownedMaterial) material.dispose();
    group.clear();
    if (ownsRing) ring.dispose();
  }

  return {
    group: ring.group, cabins: slots,
    cabinDetails: cabinDetails.details,
    disposeCabinDetails: cabinDetails.dispose,
    floorHeightAt, isWalkable, dispose,
    sourceSupport():WeiyangStaticRoom[]{return slots.map(({id,port})=>{
      const base=imported.get(id)?.sourceSupport??{rule:'inset' as const,floor:[roomRect(-2.6,2.6,0,extents[id])],blocks:[]};
      return {...base,id,east:port.east,north:port.north,height:port.height,yaw:port.yaw+Math.PI,axis:'north',
        blocks:[...base.blocks,...(fixtureBlockers.get(id)??[]).map(cabinFixtureRect),...cabinDetails.sourceBlockers(id).map(cabinFixtureRect)]};
    })},
  };
}

/** Crop UVs (not the source texture) so the panorama fills the window without stretching. */
function fitPanoramaToWindow(window: Mesh, texture: Texture) {
  const image = texture.image as { width?: number; height?: number } | undefined;
  const imageWidth = image?.width ?? 0;
  const imageHeight = image?.height ?? 0;
  if (!(imageWidth > 0 && imageHeight > 0)) return;
  window.geometry.computeBoundingBox();
  const bounds = window.geometry.boundingBox;
  if (!bounds) return;
  const planeWidth = bounds.max.x - bounds.min.x;
  const planeHeight = bounds.max.y - bounds.min.y;
  if (!(planeWidth > 0 && planeHeight > 0)) return;
  const imageAspect = imageWidth / imageHeight;
  const planeAspect = planeWidth / planeHeight;
  const scaleU = Math.min(1, planeAspect / imageAspect);
  const scaleV = Math.min(1, imageAspect / planeAspect);
  const uv = window.geometry.getAttribute('uv');
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(index, .5 + (uv.getX(index) - .5) * scaleU, .5 + (uv.getY(index) - .5) * scaleV);
  }
  uv.needsUpdate = true;
}

function buildLocalCabinFixture(
  id: GoalBWeiyangCabinId, depth: number,
  geometries: Set<BufferGeometry>, materials: Set<Material>,
): LocalCabinFixture {
  const room = new Group();
  room.name = `goal-b-weiyang-${id}-visual-fixture`;
  const blockers: CabinBlocker[] = [];
  const box = new BoxGeometry(1, 1, 1);
  geometries.add(box);
  // Low-output material emission lifts the blue-gray plate read in shadowed
  // rooms without adding dozens of dynamic lights or changing the host rig.
  const hull = new MeshStandardMaterial({
    color: id === 'reactor' ? 0x3d4851 : 0x46545c, emissive: 0x18252b, emissiveIntensity: .28,
    roughness: .84, metalness: .28,
  });
  const trim = new MeshStandardMaterial({ color: 0x9b8660, emissive: 0x241b0e, emissiveIntensity: .16, roughness: .68, metalness: .45 });
  const dark = new MeshStandardMaterial({ color: 0x202a31, emissive: 0x0d151a, emissiveIntensity: .24, roughness: .9, metalness: .15 });
  const reactorCore = new MeshStandardMaterial({
    color: 0x52696b, emissive: 0x46a6a3, emissiveIntensity: .92, roughness: .72, metalness: .34,
  });
  const light = new MeshStandardMaterial({
    color: id === 'reactor' ? 0x806b42 : 0x9b7757,
    emissive: id === 'reactor' ? 0x30210a : 0x2e1508,
    roughness: .6,
  });
  for (const material of [hull, trim, dark, light, reactorCore]) materials.add(material);
  const halfWidth = 2.6;
  const wallH = 3.45;
  const wallT = .18;
  const add = (name: string, material: Material, x: number, y: number, n: number,
    width: number, height: number, length: number) => {
    const mesh = new Mesh(box, material);
    mesh.name = name;
    mesh.position.set(x, y, -n);
    mesh.scale.set(width, height, length);
    room.add(mesh);
    if (y - height / 2 < 1.8 && y + height / 2 > 0) {
      blockers.push({
        minX: x - width / 2, maxX: x + width / 2,
        minNorth: n - length / 2, maxNorth: n + length / 2,
      });
    }
    return mesh;
  };
  add(`${id}-deck`, dark, 0, -.08, depth / 2, halfWidth * 2, .16, depth);
  add(`${id}-ceiling`, hull, 0, wallH, depth / 2, halfWidth * 2 + wallT * 2, .16, depth);
  add(`${id}-left-wall`, hull, -halfWidth - wallT / 2, wallH / 2, depth / 2, wallT, wallH, depth);
  add(`${id}-right-wall`, hull, halfWidth + wallT / 2, wallH / 2, depth / 2, wallT, wallH, depth);
  // Leave the full 2.28 x 2.53 m entrance clear; only short jambs and header occupy the portal.
  add(`${id}-entry-left-jamb`, trim, -1.27, wallH / 2, .05, .18, wallH, .18);
  add(`${id}-entry-right-jamb`, trim, 1.27, wallH / 2, .05, .18, wallH, .18);
  add(`${id}-entry-header`, trim, 0, (wallH + 2.53) / 2, .05, 2.72, wallH - 2.53, .18);
  add(`${id}-back-bulkhead`, hull, 0, wallH / 2, depth, halfWidth * 2 + wallT * 2, wallH, wallT);
  if (id === 'docking') {
    add('docking-inner-pressure-door', dark, 0, 1.2, depth - .18, 2.2, 2.4, .12);
    add('docking-valve-wheel', trim, 0, 1.25, depth - .28, .56, .56, .08);
    for (let i = 0; i < 3; i++) add(`docking-pressure-gauge-${i}`, light, -1.42 + i * 1.42, 2.84, depth - .2, .32, .08, .06);
    add('docking-cargo-locker', hull, 1.83, .96, depth * .53, .92, 1.85, 1.2);
  } else if (id === 'broadcast') {
    add('broadcast-radio-console', hull, 0, .58, 2.15, 2.12, 1.12, .64);
    add('broadcast-frequency-display', light, 0, 1.25, 1.81, 1.45, .4, .08);
    for (let i = 0; i < 5; i++) add(`broadcast-rack-${i}`, dark, -2.02 + i * 1.01, 1.42, depth - .42, .68, 2.5, .72);
    add('broadcast-antenna-waveguide', trim, 0, 2.84, depth * .55, 2.2, .08, .08);
  } else {
    add('reactor-core-shell', hull, 0, 1.7, depth * .56, 1.8, 2.75, 1.8);
    add('reactor-disabled-core', reactorCore, 0, 1.7, depth * .56, 1.18, 2.1, 1.18);
    // Subtle face hardware breaks the large plain core slab in the real
    // first-person view. These flush, visual-only ribs add no support,
    // collision, power-state, or interaction authority.
    const coreFace = depth * .56 - .91;
    const facePart = (name:string, material:Material, x:number, y:number, width:number, height:number) => {
      const mesh = new Mesh(box, material);
      mesh.name = name;
      mesh.position.set(x, y, -coreFace);
      mesh.scale.set(width, height, .035);
      mesh.userData = { visualOnly:true, interactionAuthority:false, powerAuthority:false };
      room.add(mesh);
    };
    facePart('reactor-core-face-glow',reactorCore,0,1.7,.72,1.54);
    for(const x of [-.42,.42])facePart('reactor-core-face-rail',trim,x,1.7,.045,1.72);
    for(const y of [1.08,1.40,1.72,2.04,2.36])facePart('reactor-core-service-groove',dark,0,y,.70,.035);
    for(let i=0;i<4;i++)facePart('reactor-core-status-lens',light,-.27+i*.18,2.60,.07,.055);
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? -1.42 : 1.42;
      const n = depth * .43 + (i % 2) * depth * .26;
      add(`reactor-repair-pipe-${i}`, trim, x, 2.88, n, .14, .12, 1.8);
      add(`reactor-maintenance-post-${i}`, light, x, .82, n, .18, 1.56, .18);
    }
    add('reactor-access-catwalk', dark, 0, 2.7, depth * .56, 5.0, .14, 1.0);
  }
  return { group: room, blockers };
}
