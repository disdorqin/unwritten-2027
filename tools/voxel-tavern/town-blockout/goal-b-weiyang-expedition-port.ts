import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';

export const goalBExpeditionGateIds = ['red-gravel', 'floating-garden', 'silent-signal'] as const;
export type GoalBExpeditionGateId = typeof goalBExpeditionGateIds[number];
export type GoalBExpeditionGateState = 'locked' | 'open';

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
  const materials = new Set([hull, brass, cool]);
  const gateLeaves = new Map<GoalBExpeditionGateId, Mesh>();
  const states = new Map<GoalBExpeditionGateId, GoalBExpeditionGateState>(
    goalBExpeditionGateIds.map(id => [id, 'locked']),
  );
  let disposed = false;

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
  for (let index = 0; index < 3; index++) box('expedition-navigation-route-control', brass,
    -.72 + index * .72, 1.18, 9.12, .34, .08, .20);
  box('expedition-gate-hall-backwall-left', hull, -5.25, 1.7, 14.0, 3.5, 3.4, .16);
  box('expedition-gate-hall-backwall-right', hull, 5.25, 1.7, 14.0, 3.5, 3.4, .16);
  for (const [index, id] of goalBExpeditionGateIds.entries()) {
    const x = (index - 1) * 4.5;
    box(`expedition-${id}-jamb-left`, brass, x - 1.04, 1.38, 14, .18, 2.76, .20);
    box(`expedition-${id}-jamb-right`, brass, x + 1.04, 1.38, 14, .18, 2.76, .20);
    box(`expedition-${id}-header`, brass, x, 2.82, 14, 2.26, .16, .20);
    const leaf = box(`expedition-${id}-gate-leaf`, hull, x, 1.32, 14.08, 1.82, 2.64, .12);
    gateLeaves.set(id, leaf);
    box(`expedition-${id}-route-nameplate`, cool, x, 2.48, 13.84, 1.18, .14, .05);
    box(`expedition-${id}-threshold`, brass, x, .05, 14, 2.12, .10, .48);
    box(`expedition-${id}-status-lamp`, cool, x + 1.32, 2.52, 13.84, .16, .16, .06);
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

  return { group, anchor: { east, north, height, yaw }, gates: goalBExpeditionGateIds, floorHeightAt,
    isWalkable, blockedAt, setGatePresentation, dispose } as const;
}
