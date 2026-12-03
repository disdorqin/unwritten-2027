// 3.0 D2 长雪痕：稳定几何槽位；场负责留存/积盖，渲染只更新变化段。
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, type Scene } from 'three';
import { snowFieldTrackCapacity, type SnowFieldTrack, type TownSnowField } from './town-snow-field';

const verticesPerSlot = 12;
const spine = [-1, 1, -1, 1, 1, -1];
const ends = [0, 0, 1, 0, 1, 1];
// Legacy ground callback can depend on streaming geometry. Recheck it
// gradually instead of rebuilding every historical segment on an append.
const groundAuditSlotsPerFrame = 64;

function joinedNormal(east: number, north: number, adjoiningEast: number, adjoiningNorth: number) {
  const length = Math.hypot(adjoiningEast, adjoiningNorth);
  if (!length) return [east, north];
  const dx = east + adjoiningNorth / length, dn = north - adjoiningEast / length;
  const norm = Math.hypot(dx, dn);
  return norm ? [dx / norm, dn / norm] : [east, north];
}

type Slot = {
  segment: SnowFieldTrack;
  before?: SnowFieldTrack;
  after?: SnowFieldTrack;
  opacity: number;
};

function markSlots(attribute: BufferAttribute, changed: Set<number>, stride: number) {
  if (!changed.size) return;
  const ordered = [...changed].sort((a, b) => a - b);
  let start = ordered[0], end = start;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i] === end + 1) { end = ordered[i]; continue; }
    attribute.addUpdateRange(start * stride, (end - start + 1) * stride);
    start = end = ordered[i];
  }
  attribute.addUpdateRange(start * stride, (end - start + 1) * stride);
  // Do not clear outstanding ranges before the renderer consumes them.
  attribute.needsUpdate = true;
}

export function createSledTrackView(scene: Scene, ground: (x: number, n: number) => number) {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(snowFieldTrackCapacity * verticesPerSlot * 3), 3)
    .setUsage(DynamicDrawUsage);
  const color = new BufferAttribute(new Float32Array(snowFieldTrackCapacity * verticesPerSlot * 4), 4)
    .setUsage(DynamicDrawUsage);
  // 19,200 vertices fit in uint16. The index maintains the exact previous
  // logical triangle order even when the field evicts/swaps old segments.
  const index = new BufferAttribute(new Uint16Array(snowFieldTrackCapacity * verticesPerSlot), 1)
    .setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2,
  }));
  mesh.name = 'town-sled-tracks-field';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const slotById = new Map<number, number>();
  const slots: (Slot | undefined)[] = new Array(snowFieldTrackCapacity);
  const free: number[] = Array.from({ length: snowFieldTrackCapacity }, (_, i) => snowFieldTrackCapacity - 1 - i);
  let lastField: TownSnowField | undefined;
  let lastRevision = -1, lastFadeSync = -Infinity;
  let lastGroundAudit = -Infinity, groundCursor = snowFieldTrackCapacity;
  let lastGroundEpoch: unknown;

  function writePosition(slot: number, record: Slot, dirty: Set<number>) {
    const { segment, before, after } = record;
    const east = segment.x2 - segment.x1, north = segment.n2 - segment.n1;
    const distance = Math.hypot(east, north) || 1;
    const sideEast = north / distance, sideNorth = -east / distance;
    let startEast = sideEast, startNorth = sideNorth, endEast = sideEast, endNorth = sideNorth;
    if (before) [startEast, startNorth] = joinedNormal(sideEast, sideNorth, before.x2 - before.x1, before.n2 - before.n1);
    if (after) [endEast, endNorth] = joinedNormal(sideEast, sideNorth, after.x2 - after.x1, after.n2 - after.n1);
    const deep = segment.strength >= .8;
    for (const rail of [-1, 1]) for (let i = 0; i < 6; i++) {
      const offset = rail * .29 + spine[i] * (deep ? .047 : .034);
      const px = segment.x1 + east * ends[i] + (ends[i] ? endEast : startEast) * offset;
      const pn = segment.n1 + north * ends[i] + (ends[i] ? endNorth : startNorth) * offset;
      const vertex = slot * verticesPerSlot + (rail === -1 ? 0 : 6) + i;
      const vx = Math.fround(px), vy = Math.fround(ground(px, pn) + .028), vz = Math.fround(-pn);
      if (position.getX(vertex) !== vx || position.getY(vertex) !== vy || position.getZ(vertex) !== vz) {
        position.setXYZ(vertex, vx, vy, vz);
        dirty.add(slot);
      }
    }
  }

  function writeColor(slot: number, segment: SnowFieldTrack, dirty: Set<number>) {
    const shade = segment.strength >= .8 ? .29 : .43;
    const opacity = Math.fround(segment.alpha * .52);
    for (let i = 0; i < verticesPerSlot; i++) {
      color.setXYZW(slot * verticesPerSlot + i, shade * .79, shade * .90, shade, opacity);
    }
    dirty.add(slot);
  }

  return {
    /**
     * Append/expiry updates only changed geometry and connected drift joints.
     * A caller may supply a stable terrain revision to request a bounded
     * ground audit on changes; the original caller keeps a periodic audit
     * for streaming support changes. Opacity remains on the .5s cadence.
     */
    sync(field: TownSnowField, nowSeconds: number, groundEpoch?: unknown) {
      const dirtyPosition = new Set<number>(), dirtyColor = new Set<number>(), dirtyOrder = new Set<number>();
      if (lastField !== field) {
        slotById.clear(); slots.fill(undefined);
        free.length = 0;
        for (let i = snowFieldTrackCapacity - 1; i >= 0; i--) free.push(i);
        lastField = field; lastRevision = -1; lastFadeSync = -Infinity;
        lastGroundAudit = nowSeconds; groundCursor = snowFieldTrackCapacity;
        lastGroundEpoch = groundEpoch;
      }
      const revision = field.trackRevision();
      const changed = revision !== lastRevision;
      if (changed || nowSeconds - lastFadeSync >= .5) {
        const segments = field.trackSegments();
        if (changed) {
          const present = new Set(segments.map(segment => segment.id));
          for (const [id, slot] of slotById) {
            if (present.has(id)) continue;
            slotById.delete(id); slots[slot] = undefined; free.push(slot);
          }
        }
        for (let logical = 0; logical < segments.length; logical++) {
          const segment = segments[logical];
          const previous = segments[logical - 1], next = segments[logical + 1];
          const before = previous && (segment.drifting || previous.drifting) &&
            previous.x2 === segment.x1 && previous.n2 === segment.n1 ? previous : undefined;
          const after = next && (segment.drifting || next.drifting) &&
            segment.x2 === next.x1 && segment.n2 === next.n1 ? next : undefined;
          let slot = slotById.get(segment.id);
          if (slot === undefined) {
            slot = free.pop();
            if (slot === undefined) throw Error('Snow track capacity exceeded');
            slotById.set(segment.id, slot);
          }
          const old = slots[slot];
          const opacity = Math.fround(segment.alpha * .52);
          const record: Slot = { segment, before, after, opacity };
          slots[slot] = record;
          if (!old || old.before?.id !== before?.id || old.after?.id !== after?.id) writePosition(slot, record, dirtyPosition);
          if (!old || old.opacity !== opacity) writeColor(slot, segment, dirtyColor);
          if (changed) {
            const offset = logical * verticesPerSlot, first = slot * verticesPerSlot;
            if (index.getX(offset) !== first || index.getX(offset + verticesPerSlot - 1) !== first + verticesPerSlot - 1) {
              for (let i = 0; i < verticesPerSlot; i++) index.setX(offset + i, first + i);
              dirtyOrder.add(logical);
            }
          }
        }
        geometry.setDrawRange(0, segments.length * verticesPerSlot);
        mesh.visible = segments.length > 0;
        lastRevision = revision;
        // Appends must not postpone the independent periodic fade/ground check.
        if (nowSeconds - lastFadeSync >= .5) lastFadeSync = nowSeconds;
      }
      const epochChanged = groundEpoch !== lastGroundEpoch;
      lastGroundEpoch = groundEpoch;
      if (!slotById.size) groundCursor = snowFieldTrackCapacity;
      else if (epochChanged || (groundEpoch === undefined && groundCursor >= snowFieldTrackCapacity && nowSeconds - lastGroundAudit >= .5)) {
        groundCursor = 0;
        lastGroundAudit = nowSeconds;
      }
      if (groundCursor < snowFieldTrackCapacity) {
        const end = Math.min(snowFieldTrackCapacity, groundCursor + groundAuditSlotsPerFrame);
        for (; groundCursor < end; groundCursor++) {
          const record = slots[groundCursor];
          if (record && !dirtyPosition.has(groundCursor)) writePosition(groundCursor, record, dirtyPosition);
        }
      }
      markSlots(position, dirtyPosition, verticesPerSlot * 3);
      markSlots(color, dirtyColor, verticesPerSlot * 4);
      markSlots(index, dirtyOrder, verticesPerSlot);
    },
    mesh,
  };
}

export type SledTrackView = ReturnType<typeof createSledTrackView>;
