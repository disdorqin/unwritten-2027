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
