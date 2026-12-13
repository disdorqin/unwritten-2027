import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { goalBExpeditionManifests, type GoalBExpeditionManifest } from './goal-b-expedition-manifest.js';
import {roomRect,type WeiyangStaticRoom} from '../../../src/shared/weiyang-static-room-support';

export const goalBExpeditionGateIds = ['red-gravel', 'floating-garden', 'silent-signal'] as const;
export type GoalBExpeditionGateId = typeof goalBExpeditionGateIds[number];
export type GoalBExpeditionGateState = 'locked' | 'open';
export type GoalBExpeditionTarget = Readonly<{
  domainId: string;
  planetId: GoalBExpeditionManifest['planetId'];
  label: string;
  entry: GoalBExpeditionManifest['entry'];
  return: GoalBExpeditionManifest['return'];
}>;
export type GoalBExpeditionGateDirectoryEntry = Readonly<{
  id: GoalBExpeditionGateId;
  label: string;
  approach: Readonly<{ east: number; north: number; height: number }>;
  targets: readonly GoalBExpeditionTarget[];
}>;

export type GoalBExpeditionPortOptions = Readonly<{
  /** Map-local anchor at the middle-ring south throat. */
  east?: number;
  north?: number;
  height?: number;
  /** Rotation around +Y; zero points from the south throat farther south (+Z). */
  yaw?: number;
}>;

/**
 * GB22 physical three-gate port candidate. It only owns geometry, local walk
 * support and gate-leaf presentation; the caller remains the permission and
 * transfer authority. Coordinates are map-local E/N metres, with Three Z=-N.
 */
export function createGoalBWeiyangExpeditionPort(options: GoalBExpeditionPortOptions = {}) {
  const east = options.east ?? 256;
  const north = options.north ?? 218;
  const height = options.height ?? 0;
  const yaw = options.yaw ?? 0;
  if (![east, north, height, yaw].every(Number.isFinite)) throw new RangeError('Expedition-port anchor must be finite');

  const group = new Group();
  group.name = 'goal-b-weiyang-expedition-port';
  group.position.set(east, height, -north);
  group.rotation.y = yaw;
  const unit = new BoxGeometry(1, 1, 1);
  const hull = new MeshStandardMaterial({ color: 0x374553, roughness: .84, metalness: .22 });
  const brass = new MeshStandardMaterial({ color: 0xb39a72, roughness: .7, metalness: .38 });
  const cool = new MeshStandardMaterial({ color: 0x9bcdd9, emissive: 0x24434b, roughness: .6 });
  const dark = new MeshStandardMaterial({ color: 0x202a31, roughness: .9, metalness: .12 });
  const materials = new Set([hull, brass, cool, dark]);
  const gateLeaves = new Map<GoalBExpeditionGateId, Mesh>();
  const routeControls = new Map<string, Mesh>();
  const states = new Map<GoalBExpeditionGateId, GoalBExpeditionGateState>(
    goalBExpeditionGateIds.map(id => [id, 'locked']),
  );
  let disposed = false;
  let selectedTargetDomain: string | undefined;

  const box = (name: string, material: MeshStandardMaterial, x: number, y: number, z: number,
    sx: number, sy: number, sz: number) => {
    const mesh = new Mesh(unit, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);
    return mesh;
  };

  // A 4 m return throat opens directly back into the existing middle ring.
  box('expedition-return-throat-deck', hull, 0, -.07, 3.2, 4, .14, 6.4);
  box('expedition-return-throat-ceiling', hull, 0, 3.48, 3.2, 4.3, .14, 6.4);
  for (const x of [-2.08, 2.08]) box('expedition-return-throat-wall', hull, x, 1.7, 3.2, .16, 3.4, 6.4);
  for (const x of [-1.8, 1.8]) box('expedition-throat-rail', brass, x, .92, 3.2, .06, .08, 5.6);

  // Three independent destinations open off a shared, broad boarding hall.
  box('expedition-gate-hall-deck', hull, 0, -.07, 10.2, 14, .14, 7.6);
  box('expedition-gate-hall-ceiling', hull, 0, 3.48, 10.2, 14.3, .14, 7.6);
  for (const x of [-7.08, 7.08]) box('expedition-gate-hall-sidewall', hull, x, 1.7, 10.2, .16, 3.4, 7.6);
  box('expedition-navigation-console-base', brass, 0, .52, 8.9, 2.8, 1.04, 1.35);
  box('expedition-navigation-console-screen', cool, 0, 1.45, 8.55, 2.24, .56, .08);
  for (const [index, manifest] of goalBExpeditionManifests.entries()) {
    const localX = -.90 + index * .36;
    const control = box(`expedition-target-control-${manifest.domainId}`, dark,
      localX, 1.18, 9.12, .26, .08, .20);
    control.userData.targetDomainId = manifest.domainId;
    control.userData.label = manifest.pois[0]?.label ?? manifest.domainId;
    routeControls.set(manifest.domainId, control);
    const glyph = new Group();
    glyph.name = `expedition-target-glyph-${manifest.domainId}`;
    glyph.userData = { visualOnly: true, text: false, authority: false, targetDomainId: manifest.domainId };
    glyph.position.set(localX, 1.53, 8.60);
    group.add(glyph);
    const addGlyphBox = (name: string, material: MeshStandardMaterial, x: number, y: number,
      sx: number, sy: number, sz: number) => {
      const mesh = new Mesh(unit, material);
      mesh.name = name;
      mesh.position.set(x, y, name === 'route-glyph-recessed-plate' ? 0 : .022);
      mesh.scale.set(sx, sy, sz);
      glyph.add(mesh);
    };
    addGlyphBox('route-glyph-recessed-plate', dark, 0, 0, .28, .28, .025);
    const glyphTint = manifest.planetId === 'alien-red' ? brass : manifest.planetId === 'alien-garden' ? cool : hull;
    for (let bar = 0; bar <= index; bar++) {
      addGlyphBox(`route-glyph-bar-${bar + 1}`, glyphTint, (bar - index / 2) * .034, 0,
        .018, .10 + (bar % 2) * .035, .018);
    }
  }
  box('expedition-gate-hall-backwall-left', hull, -5.25, 1.7, 14.0, 3.5, 3.4, .16);
  box('expedition-gate-hall-backwall-right', hull, 5.25, 1.7, 14.0, 3.5, 3.4, .16);
  const gateLabels: Readonly<Record<GoalBExpeditionGateId, string>> = {
    'red-gravel': '赤砾星', 'floating-garden': '浮庭星', 'silent-signal': '静默星',
  };
  for (const [index, id] of goalBExpeditionGateIds.entries()) {
    const x = (index - 1) * 4.5;
    box(`expedition-${id}-jamb-left`, brass, x - 1.04, 1.38, 14, .18, 2.76, .20);
    box(`expedition-${id}-jamb-right`, brass, x + 1.04, 1.38, 14, .18, 2.76, .20);
    box(`expedition-${id}-header`, brass, x, 2.82, 14, 2.26, .16, .20);
    const leaf = box(`expedition-${id}-gate-leaf`, hull, x, 1.32, 14.08, 1.82, 2.64, .12);
    gateLeaves.set(id, leaf);
    const nameplate = box(`expedition-${id}-route-nameplate`, cool, x, 2.48, 13.84, 1.18, .14, .05);
    nameplate.userData.label = gateLabels[id];
    box(`expedition-${id}-threshold`, brass, x, .05, 14, 2.12, .10, .48);
    box(`expedition-${id}-status-lamp`, cool, x + 1.32, 2.52, 13.84, .16, .16, .06);
  }

  const domainLabels: Readonly<Record<string, string>> = {
    'alien-red-landing': '降落站', 'alien-red-quarry': '露天矿坑',
    'alien-garden-dome': '生态温室', 'alien-garden-isles': '浮岛群',
    'alien-signal-relay': '撞击坑中继站', 'alien-signal-observatory': '静默观测中心',
  };
  const gateForPlanet: Readonly<Record<GoalBExpeditionManifest['planetId'], GoalBExpeditionGateId>> = {
    'alien-red': 'red-gravel', 'alien-garden': 'floating-garden', 'alien-signal': 'silent-signal',
  };
  const gateIndices = new Map(goalBExpeditionGateIds.map((id, index) => [id, index]));
  // Clear west-side visitor footing; the console itself is solid.
  const consoleApproach = Object.freeze({
    east: east - 2 * Math.cos(yaw) + 8.9 * Math.sin(yaw),
    north: north - 2 * Math.sin(yaw) - 8.9 * Math.cos(yaw),
    height,
  });
  const directory = Object.freeze(goalBExpeditionGateIds.map(id => {
    const index = gateIndices.get(id)!;
    const localX = (index - 1) * 4.5;
    const localZ = 13;
    const approach = Object.freeze({
      east: east + localX * Math.cos(yaw) + localZ * Math.sin(yaw),
      north: north + localX * Math.sin(yaw) - localZ * Math.cos(yaw),
      height,
    });
    const targets = goalBExpeditionManifests
      .filter(manifest => gateForPlanet[manifest.planetId] === id)
      .map(manifest => Object.freeze({
        domainId: manifest.domainId,
        planetId: manifest.planetId,
        label: domainLabels[manifest.domainId] ?? manifest.pois[0]?.label ?? manifest.domainId,
        entry: manifest.entry,
        return: manifest.return,
      }));
    return Object.freeze({ id, label: gateLabels[id], approach, targets: Object.freeze(targets) });
  }));

  function selectTargetDomain(domainId: string) {
    if (disposed) throw new Error('Cannot select a target on a disposed expedition port');
    if (!directory.some(gate => gate.targets.some(target => target.domainId === domainId))) return false;
    selectedTargetDomain = domainId;
    for (const [targetId, control] of routeControls) control.material = targetId === domainId ? cool : dark;
    return true;
  }

  // Input-facing candidate: physical proximity and the correct deck are
  // required even for visual selection. This never changes gate states.
  function selectTargetAt(foot:Readonly<{east:number;north:number;height:number}>,domainId:string){
    if(disposed||![foot.east,foot.north,foot.height].every(Number.isFinite)||Math.abs(foot.height-height)>.08)return false;
    const p=localPoint(foot.east,foot.north);
    if(Math.hypot(p.x,p.z-8.9)>2.65||!isWalkable(foot.east,foot.north,.28)||blockedAt(foot.east,foot.north,foot.height))return false;
    return selectTargetDomain(domainId);
  }
  function getGatePresentation(id:GoalBExpeditionGateId){return states.get(id);}
  function clearTargetSelection() {
    if (disposed) throw new Error('Cannot clear selection on a disposed expedition port');
    selectedTargetDomain = undefined;
    for (const control of routeControls.values()) control.material = dark;
  }

  function getSelectedTargetDomain() {
    return selectedTargetDomain;
  }

  function setGatePresentation(id: GoalBExpeditionGateId, state: GoalBExpeditionGateState) {
    if (disposed) throw new Error('Cannot update a disposed expedition port');
    if (!goalBExpeditionGateIds.includes(id)) throw new RangeError(`Unknown expedition gate: ${id}`);
    states.set(id, state);
    gateLeaves.get(id)!.visible = state !== 'open';
  }

  function localPoint(mapEast: number, mapNorth: number) {
    const dx = mapEast - east;
    const dz = -(mapNorth - north);
    return { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
  }

  function floorHeightAt(mapEast: number, mapNorth: number) {
    if (disposed || ![mapEast, mapNorth].every(Number.isFinite)) return undefined;
    const p = localPoint(mapEast, mapNorth);
    const inThroat = Math.abs(p.x) <= 2 && p.z >= -.6 && p.z <= 6.4;
    const inHall = Math.abs(p.x) <= 7 && p.z >= 6.4 && p.z <= 14;
    const inGateApproach = goalBExpeditionGateIds.some((id, index) => {
      const x = (index - 1) * 4.5;
      return Math.abs(p.x - x) <= 1.1 && p.z >= 12 && p.z <= 15;
    });
    return inThroat || inHall || inGateApproach ? height : undefined;
  }

  function isWalkable(mapEast: number, mapNorth: number, radius = .27) {
    if (disposed || ![mapEast, mapNorth, radius].every(Number.isFinite) || radius < 0) return false;
    const p = localPoint(mapEast, mapNorth);
    const inThroat = Math.abs(p.x) <= 2 - radius && p.z >= -.6 + radius && p.z <= 7 - radius;
    const inHall = Math.abs(p.x) <= 7 - radius && p.z >= 6.4 - radius && p.z <= 14 - radius &&
      !(Math.abs(p.x) < 1.54 + radius && p.z >= 8.15 - radius && p.z <= 9.62 + radius);
    if (inThroat || inHall) return true;
    return goalBExpeditionGateIds.some((id, index) => {
      const x = (index - 1) * 4.5;
      return Math.abs(p.x - x) <= 1.1 - radius && p.z >= 12 + radius && p.z <= 15 - radius && states.get(id) === 'open';
    });
  }

  function blockedAt(mapEast: number, mapNorth: number, feet: number, radius = .28, bodyHeight = 1.8) {
    if (disposed || ![mapEast, mapNorth, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight < 1.8) return true;
    const p = localPoint(mapEast, mapNorth);
    if (feet > height + 2.7 || feet + bodyHeight < height) return false;
    if (Math.abs(p.x) < 1.4 + radius && p.z > 8.15 - radius && p.z < 9.62 + radius) return true;
    return goalBExpeditionGateIds.some((id, index) => {
      const x = (index - 1) * 4.5;
      return states.get(id) !== 'open' && Math.abs(p.x - x) < .91 + radius && Math.abs(p.z - 14.08) < .06 + radius;
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.clear();
    unit.dispose();
    for (const material of materials) material.dispose();
  }

  return { group, anchor: { east, north, height, yaw }, consoleApproach, gates: goalBExpeditionGateIds, directory,
    sourceSupport():WeiyangStaticRoom{
      if([...states.values()].some(s=>s!=='locked'))throw Error('Static expedition support requires closed pressure leaves');
      return {id:'expedition-port',east,north,height,yaw,axis:'z',rule:'expedition-locked',blocks:[],
        floor:[roomRect(-2,2,-.6,6.4),roomRect(-7,7,6.4,14),...[-4.5,0,4.5].map(x=>roomRect(x-1.1,x+1.1,12,15))]};
    },
    selectTargetDomain, selectTargetAt, clearTargetSelection, getSelectedTargetDomain,getGatePresentation,
    floorHeightAt, isWalkable, blockedAt, setGatePresentation, dispose } as const;
}
