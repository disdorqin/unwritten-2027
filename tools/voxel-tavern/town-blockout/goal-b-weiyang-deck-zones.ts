import { BoxGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, type BufferGeometry, type Material } from 'three';
import {roomRect,localBoxRect,type WeiyangStaticRoom} from '../../../src/shared/weiyang-static-room-support';

export type GoalBWeiyangDeckId = 'lower' | 'middle' | 'upper';
export type GoalBWeiyangDeckZoneId = 'upper-west-observatory' | 'lower-west-cargo' | 'lower-east-maintenance';
export type GoalBWeiyangDeckZoneAnchor = Readonly<{
  id: GoalBWeiyangDeckZoneId;
  deck: GoalBWeiyangDeckId;
  east: number;
  north: number;
  height: number;
  yaw: number;
}>;
export type GoalBWeiyangDeckZoneOptions = Readonly<{
  center?: Readonly<{ east: number; north: number }>;
  outerRadius?: number;
  deckHeights?: Readonly<Record<GoalBWeiyangDeckId, number>>;
}>;

const deckIds: readonly GoalBWeiyangDeckId[] = ['lower', 'middle', 'upper'];
const definitions: readonly Readonly<{ id: GoalBWeiyangDeckZoneId; deck: GoalBWeiyangDeckId; angle: number; label: string }>[] = [
  { id: 'upper-west-observatory', deck: 'upper', angle: Math.PI, label: '观测站' },
  { id: 'lower-west-cargo', deck: 'lower', angle: Math.PI, label: '货仓' },
  { id: 'lower-east-maintenance', deck: 'lower', angle: 0, label: '检修区' },
];
const colors = Object.freeze({ hull: 0x374553, brass: 0xb39a72, cool: 0x9bcdd9, dark: 0x202a31, warm: 0x776c5b });
const connectorWidth = 4;
const connectorHalf = connectorWidth / 2;
const connectorStart = -2.8;
const roomStart = 6;
const roomEnd = 14;
const roomHalfWidth = 4;
const roomHeight = 3.6;
const doorWidth = 2.2;
const doorHeight = 2.4;
const wallThickness = .16;

type Bounds = Readonly<{ x: number; z: number; halfX: number; halfZ: number; bottom: number; top: number }>;
type ZoneState = Readonly<{ anchor: GoalBWeiyangDeckZoneAnchor; group: Group; collisions: Bounds[] }>;

function within(x: number, z: number, radius: number, bounds: Bounds) {
  const dx = Math.max(Math.abs(x - bounds.x) - bounds.halfX, 0);
  const dz = Math.max(Math.abs(z - bounds.z) - bounds.halfZ, 0);
  return dx * dx + dz * dz <= radius * radius;
}

function finitePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${label} must be finite and > 0`);
}

/**
 * GB21's remaining three authored rooms: upper-west observation, lower-west
 * cargo, and lower-east maintenance. Each radial corridor overlaps the ring's
 * four-metre rim by 2.05 m and opens directly through its cardinal bulkhead gap.
 * No room/domain/permission or viewer authority is registered here.
 */
export function createGoalBWeiyangDeckZones(options: GoalBWeiyangDeckZoneOptions = {}) {
  const center = options.center ?? { east: 256, north: 256 };
  const outerRadius = options.outerRadius ?? 40;
  const deckHeights = options.deckHeights ?? { lower: -6, middle: 0, upper: 6 };
  finitePositive(outerRadius, 'outerRadius');
  if (![center.east, center.north, ...deckIds.map(id => deckHeights[id])].every(Number.isFinite)) {
    throw new RangeError('Deck-zone center and heights must be finite');
  }
  if (!(deckHeights.lower < deckHeights.middle && deckHeights.middle < deckHeights.upper)) {
    throw new RangeError('Weiyang decks must be ordered lower < middle < upper');
  }

  const group = new Group();
  group.name = 'goal-b-weiyang-deck-zones';
  group.position.set(center.east, 0, -center.north);
  const hull = new MeshStandardMaterial({ color: colors.hull, roughness: .84, metalness: .2 });
  const brass = new MeshStandardMaterial({ color: colors.brass, roughness: .69, metalness: .36 });
  const cool = new MeshStandardMaterial({ color: colors.cool, emissive: 0x24404a, roughness: .64 });
  const dark = new MeshStandardMaterial({ color: colors.dark, roughness: .9, metalness: .12 });
  const warm = new MeshStandardMaterial({ color: colors.warm, roughness: .95 });
  const geometryBox = new BoxGeometry(1, 1, 1);
  const geometryPorthole = new TorusGeometry(.62, .085, 6, 18);
  const geometryTelescopeBearing = new TorusGeometry(.17, .024, 6, 16);
  const materials = new Set<Material>([hull, brass, cool, dark, warm]);
  const geometries = new Set<BufferGeometry>([geometryBox, geometryPorthole, geometryTelescopeBearing]);
  const zones: ZoneState[] = [];
  let disposed = false;

  const anchors = Object.freeze(definitions.map(definition => Object.freeze({
    id: definition.id,
    deck: definition.deck,
    east: center.east + outerRadius * Math.cos(definition.angle),
    north: center.north - outerRadius * Math.sin(definition.angle),
    height: deckHeights[definition.deck],
    // Local +Z is the radial outward direction, aligned with the ring's cardinal passage.
    yaw: Math.PI / 2 - definition.angle,
  })));

  for (let index = 0; index < definitions.length; index++) {
    const definition = definitions[index]!;
    const anchor = anchors[index]!;
    const theta = definition.angle;
    const zoneGroup = new Group();
    zoneGroup.name = `weiyang-zone-${definition.id}`;
    zoneGroup.position.set(outerRadius * Math.cos(theta), anchor.height, outerRadius * Math.sin(theta));
    zoneGroup.rotation.y = anchor.yaw;
    group.add(zoneGroup);
    const collisions: Bounds[] = [];

    const box = (name: string, material: Material, x: number, y: number, z: number,
      sx: number, sy: number, sz: number, collidable = false) => {
      const mesh = new Mesh(geometryBox, material);
      mesh.name = `weiyang-zone-${definition.id}-${name}`;
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      zoneGroup.add(mesh);
      if (collidable) collisions.push({ x, z, halfX: sx / 2, halfZ: sz / 2, bottom: y - sy / 2, top: y + sy / 2 });
      return mesh;
    };
    const wall = (name: string, x: number, z: number, sx: number, sz: number) =>
      box(name, hull, x, roomHeight / 2, z, sx, roomHeight, sz, true);

    // A real 4 m radial approach from the ring wall to the room door, with
    // continuous floor and ceiling overlapping the annulus at its inner end.
    const connectorLength = roomStart - connectorStart;
    const connectorCenter = (roomStart + connectorStart) / 2;
    box('radial-connector-floor', dark, 0, -.08, connectorCenter, connectorWidth, .16, connectorLength);
    box('radial-connector-ceiling', hull, 0, roomHeight + .08, connectorCenter, connectorWidth + .16, .16, connectorLength);
    for (const side of [-1, 1] as const) {
      wall('radial-connector-side-wall', side * (connectorHalf + wallThickness / 2), connectorCenter,
        wallThickness, connectorLength);
    }

    // Room clear rectangle is 8 x 8 m, 3.6 m high. Door through the connector
    // bulkhead is 2.2 x 2.4 m; side and back walls remain solid.
    const roomDepth = roomEnd - roomStart;
    const roomCenterZ = (roomStart + roomEnd) / 2;
    box('room-floor', dark, 0, -.08, roomCenterZ, roomHalfWidth * 2, .16, roomDepth);
    box('room-ceiling', hull, 0, roomHeight + .08, roomCenterZ, roomHalfWidth * 2 + .16, .16, roomDepth);
    const frontSegment = (roomHalfWidth * 2 - doorWidth) / 2;
    for (const side of [-1, 1] as const) {
      wall('room-entry-wall', side * (doorWidth / 2 + frontSegment / 2), roomStart, frontSegment, wallThickness);
      wall('room-side-wall', side * (roomHalfWidth + wallThickness / 2), roomCenterZ, wallThickness, roomDepth);
      const jamb = box('room-door-jamb', brass, side * (doorWidth / 2 + .10), doorHeight / 2, roomStart,
        .2, doorHeight, .18, true);
      jamb.userData.clearOpeningWidth = doorWidth;
      wall('room-back-wall', side * roomHalfWidth / 2, roomEnd, roomHalfWidth, wallThickness);
    }
    box('room-door-header', brass, 0, (roomHeight + doorHeight) / 2, roomStart,
      doorWidth, roomHeight - doorHeight, wallThickness, true);
    box('room-light-strip', cool, 0, roomHeight - .18, roomCenterZ, 2.6, .06, .18);
    box('room-nameplate', brass, 0, 2.72, roomStart + .12, 1.55, .2, .08);

    const prop = (name: string, material: Material, x: number, y: number, z: number,
      sx: number, sy: number, sz: number, collidable = true) => box(`fixture-${name}`, material, x, y, z, sx, sy, sz, collidable);
    if (definition.id === 'upper-west-observatory') {
      const window = new Mesh(geometryPorthole, brass);
      window.name = `weiyang-zone-${definition.id}-fixture-view-port-ring`;
      window.position.set(0, 2.05, roomEnd - .18);
      zoneGroup.add(window);
      prop('view-port-glass', cool, 0, 2.05, roomEnd - .24, 1.08, 1.08, .045, false);
      prop('star-chart-table', warm, -2.55, .72, roomCenterZ + 1.1, 2.1, .14, 1.25);
      prop('star-chart-panel', cool, -2.55, 1.3, roomCenterZ + .82, 1.4, .48, .08, false);
      prop('telescope-tripod', brass, 2.72, 1.02, roomCenterZ + .6, .18, 1.8, .18);
      prop('telescope-tube', hull, 2.72, 2.05, roomCenterZ + .6, .24, .24, 1.45);
      const telescopeMount = new Group();
      telescopeMount.name = 'weiyang-zone-upper-west-observatory-fixture-telescope-mount-details';
      telescopeMount.userData = { visualOnly: true, collisionAuthority: false };
      telescopeMount.position.set(2.72, 2.05, roomCenterZ + .6);
      zoneGroup.add(telescopeMount);
      const mountBox = (name: string, material: Material, x: number, y: number, z: number,
        sx: number, sy: number, sz: number) => {
        const mesh = new Mesh(geometryBox, material);
        mesh.name = name;
        mesh.position.set(x, y, z);
        mesh.scale.set(sx, sy, sz);
        telescopeMount.add(mesh);
        return mesh;
      };
      for (const side of [-1, 1]) {
        mountBox(`observatory-telescope-yoke-arm-${side < 0 ? 'port' : 'starboard'}`,
          brass, side * .22, .20, 0, .065, .50, .13);
        const bearing = new Mesh(geometryTelescopeBearing, brass);
        bearing.name = `observatory-telescope-altitude-bearing-${side < 0 ? 'port' : 'starboard'}`;
        bearing.position.set(side * .255, .18, 0);
        bearing.rotation.y = Math.PI / 2;
        telescopeMount.add(bearing);
      }
      for (const z of [-.48, .48]) {
        const collar = new Mesh(geometryTelescopeBearing, hull);
        collar.name = `observatory-telescope-tube-collar-${z < 0 ? 'objective' : 'eyepiece'}`;
        collar.position.z = z;
        telescopeMount.add(collar);
      }
      mountBox('observatory-telescope-finder-scope', cool, -.23, .17, 0, .075, .075, .54);
      const focusWheel = new Mesh(geometryTelescopeBearing, warm);
      focusWheel.name = 'observatory-telescope-focus-wheel';
      focusWheel.rotation.x = Math.PI / 2;
      focusWheel.scale.setScalar(.62);
      focusWheel.position.set(.30, -.04, .27);
      telescopeMount.add(focusWheel);
      prop('observation-chair', warm, 1.25, .52, roomCenterZ - .2, .62, .86, .62);
    } else if (definition.id === 'lower-west-cargo') {
      for (const [x, z] of [[-2.85, 8.7], [2.85, 9.6], [-2.85, 11.6], [2.85, 12.8]] as const) {
        prop('stacked-cargo-crate', warm, x, .62, z, 1.35, 1.24, 1.35);
        prop('cargo-crate-band', brass, x, .64, z, 1.38, .12, 1.38, false);
      }
      prop('cargo-rack-frame', hull, 3.25, 1.82, 10.7, .18, 2.9, 3.6);
      prop('cargo-load-console', hull, -2.75, .72, 12.8, 1.25, 1.35, .68);
      prop('cargo-load-status', cool, -2.75, 1.35, 12.43, .68, .34, .08, false);
    } else {
      prop('maintenance-service-bench', warm, -2.75, .62, 11.3, 1.55, 1.18, 2.7);
      prop('maintenance-tool-rack', hull, 3.15, 1.65, 11.4, .22, 2.5, 3.5);
      prop('maintenance-pipe-run', brass, 2.9, 2.85, 11.2, .14, .14, 5.2, false);
      prop('maintenance-pressure-gauge', cool, 2.85, 2.25, 9.8, .12, .32, .42, false);
      prop('maintenance-panel', hull, -2.75, 1.8, 12.4, 1.42, 1.25, .16);
    }
    zones.push(Object.freeze({ anchor, group: zoneGroup, collisions }));
  }

  function zoneLocal(east: number, north: number, anchor: GoalBWeiyangDeckZoneAnchor) {
    const worldX = east - center.east - (anchor.east - center.east);
    const worldZ = -(north - center.north) - (-(anchor.north - center.north));
    return { x: worldX * Math.cos(anchor.yaw) - worldZ * Math.sin(anchor.yaw),
      z: worldX * Math.sin(anchor.yaw) + worldZ * Math.cos(anchor.yaw) };
  }

  function supports(x: number, z: number) {
    return (Math.abs(x) <= connectorHalf && z >= connectorStart && z <= roomStart) ||
      (Math.abs(x) <= roomHalfWidth && z >= roomStart && z <= roomEnd);
  }

  function floorHeightAt(east: number, north: number, deckId: GoalBWeiyangDeckId) {
    if (![east, north].every(Number.isFinite) || !deckIds.includes(deckId) || disposed) return undefined;
    for (const zone of zones) {
      if (zone.anchor.deck !== deckId) continue;
      const p = zoneLocal(east, north, zone.anchor);
      if (supports(p.x, p.z)) return zone.anchor.height;
    }
    return undefined;
  }

  function isWalkable(east: number, north: number, deckId: GoalBWeiyangDeckId, radius = .28) {
    if (![east, north, radius].every(Number.isFinite) || radius < 0 || disposed || !deckIds.includes(deckId)) return false;
    for (const zone of zones) {
      if (zone.anchor.deck !== deckId) continue;
      const p = zoneLocal(east, north, zone.anchor);
      if (!supports(p.x, p.z)) continue;
      let supported = true;
      for (let step = 0; step < 16; step++) {
        const angle = Math.PI * 2 * step / 16;
        if (!supports(p.x + Math.cos(angle) * radius, p.z + Math.sin(angle) * radius)) { supported = false; break; }
      }
      if (!supported || zone.collisions.some(item => within(p.x, p.z, radius, item) && item.bottom < 1.8 && item.top > 0)) continue;
      return true;
    }
    return false;
  }

  function blockedAt(east: number, north: number, feet: number, deckId: GoalBWeiyangDeckId,
    radius = .28, bodyHeight = 1.8) {
    if (disposed || ![east, north, feet, radius, bodyHeight].every(Number.isFinite) || radius < 0 || bodyHeight < 1.8 ||
      !deckIds.includes(deckId)) return true;
    for (const zone of zones) {
      if (zone.anchor.deck !== deckId) continue;
      const p = zoneLocal(east, north, zone.anchor);
      if (!supports(p.x, p.z)) continue;
      let supported = true;
      for (let step = 0; step < 16; step++) {
        const angle = Math.PI * 2 * step / 16;
        if (!supports(p.x + Math.cos(angle) * radius, p.z + Math.sin(angle) * radius)) { supported = false; break; }
      }
      const localFeet = feet - zone.anchor.height;
      if (!supported || localFeet < 0 || localFeet + bodyHeight > roomHeight) return true;
      return zone.collisions.some(item => within(p.x, p.z, radius, item) &&
        localFeet < item.top && localFeet + bodyHeight > item.bottom);
    }
    return true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const zone of zones) zone.collisions.length = 0;
  }

  return Object.freeze({
    group,
    anchors,
    dimensions: Object.freeze({ connectorWidth, connectorLength: roomStart - connectorStart,
      roomWidth: roomHalfWidth * 2, roomDepth: roomEnd - roomStart, roomHeight, doorWidth, doorHeight,
      ringOverlap: Math.abs(connectorStart) }),
    floorHeightAt, isWalkable, blockedAt, dispose,
    sourceSupport():WeiyangStaticRoom[]{return zones.map(({anchor,collisions})=>({
      ...anchor,axis:'z',rule:'union16',floor:[roomRect(-connectorHalf,connectorHalf,connectorStart,roomStart),roomRect(-roomHalfWidth,roomHalfWidth,roomStart,roomEnd)],blocks:collisions.map(localBoxRect)
    }))},
  });
}
