import type { Point2, SupportSurfaceProvider, SurfaceSample } from './support';

export type SourceBspPlane = readonly [nx: number, ny: number, nh: number, distance: number];
export interface SourceBspBrush { brush: number; contents: number; planes: readonly number[] }
export interface SourceBspModel { model: number; brushes: readonly SourceBspBrush[] }
export interface SourceBspCollision { kind: 'source-bsp-convex-halfspaces'; space: string; planes: readonly SourceBspPlane[]; models: readonly SourceBspModel[] }
export interface SourceBspCell { cell: readonly [east: number, north: number, height: number]; brushIds: readonly number[] }
export interface SourceBspCellMap { frame: string; cellSizeENH: readonly [number, number, number]; cells: readonly SourceBspCell[] }
export interface SourceBspAssembly { translationENH: readonly [number, number, number]; yawRadians: number }

type V3 = readonly [number, number, number];
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function tuple3(v: unknown, what: string): asserts v is V3 {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(finite)) throw new TypeError(`${what} must be three finite ENH numbers`);
}

/** Strict runtime parser: unsupported/ambiguous source frames fail closed. */
export function parseSourceBspCollision(value: unknown): SourceBspCollision {
  if (!value || typeof value !== 'object') throw new TypeError('BSP collision object required');
  const raw = value as Record<string, unknown>;
  if (raw.kind !== 'source-bsp-convex-halfspaces' || typeof raw.space !== 'string'
    || !raw.space.startsWith('ENH source datum')) throw new Error('unsupported BSP collision kind/frame');
  if (!Array.isArray(raw.planes) || !Array.isArray(raw.models)) throw new TypeError('BSP planes/models arrays required');
  const planes: SourceBspPlane[] = raw.planes.map((entry: unknown, i: number) => {
    if (!Array.isArray(entry) || entry.length !== 4 || !entry.every(finite)) throw new TypeError(`invalid BSP plane ${i}`);
    if (Math.hypot(entry[0], entry[1], entry[2]) < 1e-8) throw new RangeError(`zero BSP normal ${i}`);
    return entry as unknown as SourceBspPlane;
  });
  const models: SourceBspModel[] = raw.models.map((model: any, mi: number) => {
    if (!model || !Number.isSafeInteger(model.model) || !Array.isArray(model.brushes)) throw new TypeError(`invalid BSP model ${mi}`);
    const seen = new Set<number>();
    const brushes = model.brushes.map((brush: any, bi: number) => {
      if (!brush || !Number.isSafeInteger(brush.brush) || !Number.isSafeInteger(brush.contents)
        || !Array.isArray(brush.planes) || !brush.planes.length || !brush.planes.every((p: unknown) => Number.isSafeInteger(p) && (p as number) >= 0 && (p as number) < planes.length)) {
        throw new TypeError(`invalid BSP brush ${mi}/${bi}`);
      }
      if (seen.has(brush.brush)) throw new Error(`duplicate brush id ${model.model}/${brush.brush}`);
      seen.add(brush.brush);
      return { brush: brush.brush, contents: brush.contents, planes: brush.planes as number[] };
    });
    return { model: model.model, brushes };
  });
  return { kind: 'source-bsp-convex-halfspaces', space: raw.space, planes, models };
}

export function parseSourceBspCellMap(value: unknown): SourceBspCellMap {
  if (!value || typeof value !== 'object') throw new TypeError('BSP cell map object required');
  const raw = value as Record<string, unknown>;
  if (typeof raw.frame !== 'string' || !raw.frame.startsWith('source ENH')) throw new Error('unsupported BSP cell frame');
  tuple3(raw.cellSizeENH, 'cellSizeENH');
  if ((raw.cellSizeENH as readonly number[]).some((v) => v <= 0) || !Array.isArray(raw.cells)) throw new TypeError('positive cell sizes and cells required');
  const seen = new Set<string>();
  const cells = raw.cells.map((cell: any, i: number) => {
    tuple3(cell?.cell, `cell[${i}]`);
    if (!cell.cell.every(Number.isSafeInteger) || !Array.isArray(cell.brushIds)
      || !cell.brushIds.every((id: unknown) => Number.isSafeInteger(id) && (id as number) >= 0)) throw new TypeError(`invalid BSP cell ${i}`);
    const key = cell.cell.join(',');
    if (seen.has(key)) throw new Error(`duplicate BSP cell ${key}`);
    seen.add(key);
    if (new Set(cell.brushIds).size !== cell.brushIds.length) throw new Error(`duplicate brush reference in cell ${key}`);
    return { cell: cell.cell as [number, number, number], brushIds: cell.brushIds as number[] };
  });
  return { frame: raw.frame, cellSizeENH: raw.cellSizeENH as [number, number, number], cells };
}

function worldPoint(local: V3, assembly: SourceBspAssembly): V3 {
  const [e, n, h] = local, c = Math.cos(assembly.yawRadians), s = Math.sin(assembly.yawRadians);
  return [assembly.translationENH[0] + c * e - s * n,
    assembly.translationENH[1] + s * e + c * n, assembly.translationENH[2] + h];
}
function sourcePoint(world: V3, assembly: SourceBspAssembly): V3 {
  const e = world[0] - assembly.translationENH[0], n = world[1] - assembly.translationENH[1];
  const c = Math.cos(assembly.yawRadians), s = Math.sin(assembly.yawRadians);
  return [c * e + s * n, -s * e + c * n, world[2] - assembly.translationENH[2]];
}
function worldNormal(local: V3, yaw: number): V3 {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [c * local[0] - s * local[1], s * local[0] + c * local[1], local[2]];
}
function cross(a: V3, b: V3): V3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a: V3, b: V3): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function brushVertices(brush: SourceBspBrush, planes: readonly SourceBspPlane[]): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < brush.planes.length; i++) for (let j = i + 1; j < brush.planes.length; j++) for (let k = j + 1; k < brush.planes.length; k++) {
    const a = planes[brush.planes[i]!]!, b = planes[brush.planes[j]!]!, c = planes[brush.planes[k]!]!;
    const an: V3 = [a[0], a[1], a[2]], bn: V3 = [b[0], b[1], b[2]], cn: V3 = [c[0], c[1], c[2]];
    const bc = cross(bn, cn), ca = cross(cn, an), ab = cross(an, bn), determinant = dot(an, bc);
    if (Math.abs(determinant) < 1e-9) continue;
    const p: V3 = [(a[3] * bc[0] + b[3] * ca[0] + c[3] * ab[0]) / determinant,
      (a[3] * bc[1] + b[3] * ca[1] + c[3] * ab[1]) / determinant,
      (a[3] * bc[2] + b[3] * ca[2] + c[3] * ab[2]) / determinant];
    if (!p.every(finite) || !brush.planes.every((index) => {
      const q = planes[index]!; return q[0] * p[0] + q[1] * p[1] + q[2] * p[2] <= q[3] + 1e-5;
    })) continue;
    if (!out.some((v) => Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]) < 1e-5)) out.push(p);
  }
  return out;
}
function cellPolygon(i: number, j: number, sizeE: number, sizeN: number, assembly: SourceBspAssembly): Point2[] {
  const e0 = i * sizeE, n0 = j * sizeN;
  return [[e0, n0], [e0 + sizeE, n0], [e0 + sizeE, n0 + sizeN], [e0, n0 + sizeN]]
    .map(([e, n]) => worldPoint([e!, n!, 0], assembly).slice(0, 2) as unknown as Point2);
}

/**
 * Adapt one reviewed 3-D support cell into the shared support/body-block index.
 * Static world-model clip brushes are queried as their original convex planes;
 * model>0/moving brushes are deliberately not pulled into this immutable cell.
 * Outer assembly translation/yaw is applied once, at query/bounds boundaries.
 */
export function createSourceBspCellProvider(args: {
  id: string; domainId: string; collision: SourceBspCollision; cells: SourceBspCellMap;
  cell: readonly [number, number, number]; assembly: SourceBspAssembly; solidContentsMask?: number;
  roomId?: string; layerId?: string;
}): SupportSurfaceProvider {
  if (!args.id || !args.domainId) throw new Error('BSP provider id/domainId required');
  tuple3(args.assembly.translationENH, 'assembly.translationENH');
  if (!finite(args.assembly.yawRadians)) throw new TypeError('finite assembly yaw required');
  const target = args.cells.cells.find((c) => c.cell.every((v, i) => v === args.cell[i]));
  if (!target) throw new Error(`BSP support cell not found: ${args.cell.join(',')}`);
  const worldModel = args.collision.models.find((m) => m.model === 0);
  if (!worldModel) throw new Error('BSP immutable world model 0 missing');
  const brushMap = new Map(worldModel.brushes.map((b) => [b.brush, b]));
  const mask = args.solidContentsMask ?? 1;
  const brushes = target.brushIds.map((id) => {
    const brush = brushMap.get(id);
    if (!brush) throw new Error(`cell references missing world brush ${id}`);
    return brush;
  }).filter((b) => (b.contents & mask) !== 0);
  const [sizeE, sizeN, sizeH] = args.cells.cellSizeENH;
  const [ci, cj, ck] = target.cell;
  const localBounds: [V3, V3] = [[ci * sizeE, cj * sizeN, ck * sizeH], [(ci + 1) * sizeE, (cj + 1) * sizeN, (ck + 1) * sizeH]];
  const polygon = cellPolygon(ci, cj, sizeE, sizeN, args.assembly);
  const corners = polygon;
  const vertical = [worldPoint([0, 0, localBounds[0][2]], args.assembly)[2], worldPoint([0, 0, localBounds[1][2]], args.assembly)[2]];
  const plane = (index: number) => args.collision.planes[index]!;
  const inside = (brush: SourceBspBrush, p: V3, epsilon = 1e-5) => brush.planes.every((index) => {
    const [nx, ny, nh, d] = plane(index);
    return nx * p[0] + ny * p[1] + nh * p[2] <= d + epsilon;
  });
  const samplesAt = (e: number, n: number) => {
    const local = sourcePoint([e, n, args.assembly.translationENH[2]], args.assembly);
    const out: Array<{ heightH: number; normal: V3 }> = [];
    for (const brush of brushes) for (const index of brush.planes) {
      const [nx, ny, nh, d] = plane(index);
      if (nh <= 1e-7) continue;
      const h = (d - nx * local[0] - ny * local[1]) / nh;
      if (!finite(h) || h < localBounds[0][2] - sizeH || h > localBounds[1][2] + sizeH) continue;
      if (!inside(brush, [local[0], local[1], h])) continue;
      const length = Math.hypot(nx, ny, nh);
      out.push({ heightH: h + args.assembly.translationENH[2], normal: worldNormal([nx / length, ny / length, nh / length], args.assembly.yawRadians) });
    }
    return out;
  };
  const blockers = (q: { east: number; north: number; radius: number; standH: number; bodyHeight: number }): boolean => {
    const p = sourcePoint([q.east, q.north, q.standH], args.assembly);
    const low = p[2] + 0.025, high = p[2] + q.bodyHeight - 0.025;
    for (const brush of brushes) {
      let zMin = -Infinity, zMax = Infinity, feasible = true;
      for (const index of brush.planes) {
        const [nx, ny, nh, d] = plane(index);
        const expandedD = d + q.radius * Math.hypot(nx, ny);
        const xy = nx * p[0] + ny * p[1];
        if (Math.abs(nh) < 1e-8) {
          if (xy > expandedD + 1e-5) { feasible = false; break; }
        } else if (nh > 0) zMax = Math.min(zMax, (expandedD - xy) / nh);
        else zMin = Math.max(zMin, (expandedD - xy) / nh);
      }
      if (feasible && Math.max(low, zMin) <= Math.min(high, zMax) + 1e-5) return true;
    }
    return false;
  };
  const west = Math.min(...corners.map((p) => p[0])), east = Math.max(...corners.map((p) => p[0]));
  const south = Math.min(...corners.map((p) => p[1])), north = Math.max(...corners.map((p) => p[1]));
  return {
    id: args.id, domainId: args.domainId, roomId: args.roomId, layerId: args.layerId,
    bounds: { west, east, south, north, bottomH: Math.min(...vertical), topH: Math.max(...vertical) },
    polygon,
    sample(e, n): SurfaceSample | null {
      const candidates = samplesAt(e, n).filter((sample) => sample.heightH >= Math.min(...vertical) - 1e-5
        && sample.heightH <= Math.max(...vertical) + 1e-5).sort((a, b) => b.heightH - a.heightH);
      return candidates[0] ?? null;
    },
    blocksBody: blockers,
  };
}

/** Exact movable BSP model provider. Motion is a source-datum translation
 * delta applied before the one outer assembly transform. Its broadphase is
 * the exact brush-vertex envelope over the authored linear motion segment. */
export function createSourceBspModelProvider(args: {
  id: string; domainId: string; collision: SourceBspCollision; modelId: number; brushIds: readonly number[];
  assembly: SourceBspAssembly; closedOffsetENH: V3; openOffsetENH: V3;
  /** Optional authoritative piecewise-linear translation path; endpoints must match closed/open. */
  motionPathENH?: readonly V3[];
  supportBrushIds?: readonly number[]; roomId?: string; layerId?: string;
}): { provider: SupportSurfaceProvider; setMotionOffsetFromAuthority(offset: V3): void } {
  if (!args.id || !args.domainId || !Number.isSafeInteger(args.modelId) || args.brushIds.length === 0) throw new Error('BSP model identity/brush allow-list required');
  tuple3(args.assembly.translationENH, 'assembly.translationENH'); tuple3(args.closedOffsetENH, 'closedOffsetENH'); tuple3(args.openOffsetENH, 'openOffsetENH');
  if (!finite(args.assembly.yawRadians)) throw new TypeError('finite assembly yaw required');
  const motionPath = (args.motionPathENH ?? [args.closedOffsetENH, args.openOffsetENH]).map((point, index) => {
    tuple3(point, `motionPathENH[${index}]`); return point;
  });
  const samePoint = (a: V3, b: V3, tolerance = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tolerance;
  if (motionPath.length < 2 || !samePoint(motionPath[0]!, args.closedOffsetENH) || !samePoint(motionPath[motionPath.length - 1]!, args.openOffsetENH)) {
    throw new Error('BSP motion path must contain at least two points and match the authored closed/open offsets');
  }
  if (new Set(args.brushIds).size !== args.brushIds.length || new Set(args.supportBrushIds ?? []).size !== (args.supportBrushIds ?? []).length) throw new Error('duplicate dynamic BSP brush id');
  const model = args.collision.models.find((m) => m.model === args.modelId);
  if (!model) throw new Error(`BSP model ${args.modelId} missing`);
  const byId = new Map(model.brushes.map((b) => [b.brush, b]));
  const brushes = args.brushIds.map((id) => {
    const b = byId.get(id);
    if (!b) throw new Error(`dynamic model ${args.modelId} missing brush ${id}`);
    if ((b.contents & 1) === 0) throw new Error(`dynamic brush ${id} is not solid contents`);
    return b;
  });
  const supportIds = new Set(args.supportBrushIds ?? []);
  if ([...supportIds].some((id) => !args.brushIds.includes(id))) throw new Error('support brush must be in the explicit dynamic brush allow-list');
  const verticesByBrush = brushes.map((b) => brushVertices(b, args.collision.planes));
  if (verticesByBrush.some((vertices) => vertices.length < 4)) throw new Error(`BSP model ${args.modelId} has an unbounded or degenerate convex brush`);
  const vertices = verticesByBrush.flat();
  let motion: V3 = [args.closedOffsetENH[0], args.closedOffsetENH[1], args.closedOffsetENH[2]];
  const envelopeOffsets = motionPath;
  const world = envelopeOffsets.flatMap((offset) => vertices.map((p) => worldPoint([p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]], args.assembly)));
  const west = Math.min(...world.map((p) => p[0])), east = Math.max(...world.map((p) => p[0]));
  const south = Math.min(...world.map((p) => p[1])), north = Math.max(...world.map((p) => p[1]));
  const bottomH = Math.min(...world.map((p) => p[2])), topH = Math.max(...world.map((p) => p[2]));
  const plane = (index: number) => args.collision.planes[index]!;
  const inside = (brush: SourceBspBrush, p: V3) => brush.planes.every((index) => {
    const [nx, ny, nh, d] = plane(index); return nx * p[0] + ny * p[1] + nh * p[2] <= d + 1e-5;
  });
  const supportProvider: SupportSurfaceProvider = {
    id: args.id, domainId: args.domainId, roomId: args.roomId, layerId: args.layerId,
    bounds: { west, east, south, north, bottomH, topH },
    sample(e, n): SurfaceSample | null {
      const base = sourcePoint([e, n, args.assembly.translationENH[2]], args.assembly);
      const p: [number, number, number] = [base[0] - motion[0], base[1] - motion[1], base[2] - motion[2]];
      let best: SurfaceSample | null = null;
      for (const brush of brushes) {
        if (!supportIds.has(brush.brush)) continue;
        for (const index of brush.planes) {
          const [nx, ny, nh, d] = plane(index);
          if (nh <= 1e-7) continue;
          const h = (d - nx * p[0] - ny * p[1]) / nh;
          if (!finite(h) || !inside(brush, [p[0], p[1], h])) continue;
          const len = Math.hypot(nx, ny, nh), normal = worldNormal([nx / len, ny / len, nh / len], args.assembly.yawRadians);
          const sample = { heightH: h + motion[2] + args.assembly.translationENH[2], normal };
          if (!best || sample.heightH > best.heightH) best = sample;
        }
      }
      return best;
    },
    blocksBody(q): boolean {
      const base = sourcePoint([q.east, q.north, q.standH], args.assembly);
      const p: [number, number, number] = [base[0] - motion[0], base[1] - motion[1], base[2] - motion[2]];
      const low = p[2] + 0.025, high = p[2] + q.bodyHeight - 0.025;
      for (const brush of brushes) {
        let zMin = -Infinity, zMax = Infinity, feasible = true;
        for (const index of brush.planes) {
          const [nx, ny, nh, d] = plane(index), expandedD = d + q.radius * Math.hypot(nx, ny), xy = nx * p[0] + ny * p[1];
          if (Math.abs(nh) < 1e-8) { if (xy > expandedD + 1e-5) { feasible = false; break; } }
          else if (nh > 0) zMax = Math.min(zMax, (expandedD - xy) / nh);
          else zMin = Math.max(zMin, (expandedD - xy) / nh);
        }
        if (feasible && Math.max(low, zMin) <= Math.min(high, zMax) + 1e-5) return true;
      }
      return false;
    },
  };
  return {
    provider: supportProvider,
    setMotionOffsetFromAuthority(offset: V3) {
      tuple3(offset, 'authoritative motion offset');
      let nearest = Infinity;
      for (let i = 0; i < motionPath.length - 1; i++) {
        const a = motionPath[i]!, b = motionPath[i + 1]!, delta: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const denom = dot(delta, delta);
        const relative: V3 = [offset[0] - a[0], offset[1] - a[1], offset[2] - a[2]];
        const t = denom < 1e-12 ? 0 : Math.max(0, Math.min(1, dot(relative, delta) / denom));
        const projection: V3 = [a[0] + t * delta[0], a[1] + t * delta[1], a[2] + t * delta[2]];
        nearest = Math.min(nearest, Math.hypot(offset[0] - projection[0], offset[1] - projection[1], offset[2] - projection[2]));
      }
      if (nearest > 1e-5) throw new Error('motion offset outside authored closed/open path');
      motion = [offset[0], offset[1], offset[2]];
    },
  };
}
