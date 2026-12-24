/**
 * Versioned collision sidecars.
 * v1 is the frozen legacy format: world-space THREE AABBs (never transformed).
 * v2 requires an explicit coordinate frame. Local yaw-only boxes keep an exact
 * polygon footprint; tilted local boxes fail closed instead of becoming an
 * expanded AABB that could certify false ground or clear a wall.
 */
import { enBoundsToFootprint, threeBoundsToEn } from '../../../shared/world-v4/coordinates.js';
import type { Bounds, Transform } from '../../../shared/world-v4/schema.js';
import { beginTriangleSurfaceProvider, beginTriangleObstacleProvider, type SupportCollider, type Point2, type SupportSurfaceProvider } from './support.js';

export type CollisionFrame = Readonly<{
  space: 'world' | 'instance-local';
  axes: 'THREE' | 'ENH';
}>;

export interface CollisionSidecar {
  schemaVersion: 1 | 2;
  assetId: string;
  source: string;
  /** Missing only in v1, whose compatibility frame is explicitly world/THREE. */
  frame: CollisionFrame;
  floors: SupportBounds[];
  colliders: SupportBounds[];
  /** Optional exact piecewise-planar S meshes in the declared sidecar frame. */
  surfaces?: CollisionSurfaceSpec[];
  /** Explicit two-sided mesh obstacles; never walkable support. */
  obstacles?: CollisionSurfaceSpec[];
}

export interface CollisionSurfaceSpec {
  id: string;
  vertices: ReadonlyArray<readonly [number, number, number]>;
  triangles: ReadonlyArray<readonly [number, number, number]>;
  roomId?: string;
  layerId?: string;
}

/** Optional v2 semantic scope. Older boxes remain valid and unscoped.
 * `yawPivotEN` is an ENH-local/world hinge pivot for moving source parts; when
 * omitted, yaw preserves the legacy box-center rotation behavior. */
export type SupportBounds = Bounds & Readonly<{ roomId?: string; layerId?: string;
  yawRadians?: number; yawPivotEN?: readonly [east: number, north: number] }>;

export interface ResolvedSupport {
  assetId: string;
  floors: SupportCollider[];
  blockers: SupportCollider[];
  surfaces: SupportSurfaceProvider[];
  /** Obstacle mesh providers are not evidence of walkable support. */
  walkableSurfaceCount: number;
  truncated: boolean;
}

const MAX_BLOCKERS = 4096;
const EPS = 1e-6;

function isValidBox(v: unknown): v is Bounds {
  if (!v || typeof v !== 'object') return false;
  const b = v as Bounds & { roomId?: unknown; layerId?: unknown; yawRadians?: unknown; yawPivotEN?: unknown };
  return Array.isArray(b.min) && Array.isArray(b.max) && b.min.length === 3 && b.max.length === 3
    && [...b.min, ...b.max].every((n) => typeof n === 'number' && Number.isFinite(n))
    && b.min.every((x, i) => x <= b.max[i])
    && (!('roomId' in b) || (typeof b.roomId === 'string' && b.roomId.length > 0))
    && (!('layerId' in b) || (typeof b.layerId === 'string' && b.layerId.length > 0))
    && (!('yawRadians' in b) || (typeof b.yawRadians === 'number' && Number.isFinite(b.yawRadians)))
    && (!('yawPivotEN' in b) || (Array.isArray(b.yawPivotEN) && b.yawPivotEN.length === 2
      && b.yawPivotEN.every((n) => typeof n === 'number' && Number.isFinite(n))))
    && (b.yawPivotEN === undefined || b.yawRadians !== undefined);
}

export function parseCollisionSidecar(raw: unknown, expectedAssetId: string): CollisionSidecar {
  if (!raw || typeof raw !== 'object') throw new Error('collision sidecar is not an object');
  const s = raw as Partial<CollisionSidecar>;
  if (s.schemaVersion !== 1 && s.schemaVersion !== 2) throw new Error(`unsupported collision sidecar version ${String(s.schemaVersion)}`);
  if (s.assetId !== expectedAssetId) throw new Error(`collision sidecar assetId mismatch: ${String(s.assetId)} != ${expectedAssetId}`);
  if (!Array.isArray(s.floors) || !Array.isArray(s.colliders)) throw new Error('collision sidecar floors/colliders must be arrays');
  if (s.schemaVersion === 1 && (s.surfaces?.length || s.obstacles?.length)) throw new Error('world-space v1 sidecar cannot declare v2 triangle surfaces');
  if (s.surfaces !== undefined && !Array.isArray(s.surfaces)) throw new Error('collision sidecar surfaces must be an array');
  if (s.obstacles !== undefined && !Array.isArray(s.obstacles)) throw new Error('collision sidecar obstacles must be an array');
  const surfaceIds = new Set<string>();
  for (const {surface,obstacle} of [...(s.surfaces??[]).map(surface=>({surface,obstacle:false})),...(s.obstacles??[]).map(surface=>({surface,obstacle:true}))]) {
    if (!surface || typeof surface.id !== 'string' || !surface.id.trim() || surfaceIds.has(surface.id)) {
      throw new Error('collision surface ids must be non-empty and unique');
    }
    surfaceIds.add(surface.id);
    if (!Array.isArray(surface.vertices) || surface.vertices.length < 3
      || surface.vertices.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))) {
      throw new Error(`invalid triangle vertices for collision surface ${surface.id}`);
    }
    if (!Array.isArray(surface.triangles) || surface.triangles.length === 0
      || surface.triangles.some((t) => !Array.isArray(t) || t.length !== 3
        || t.some((i) => !Number.isInteger(i) || i < 0 || i >= surface.vertices!.length))) {
      throw new Error(`invalid triangle indices for collision surface ${surface.id}`);
    }
    const hasUsableS = surface.triangles.some(([ia, ib, ic]) => {
      const a = surface.vertices![ia]!, b = surface.vertices![ib]!, c = surface.vertices![ic]!;
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      const length = Math.hypot(...n);
      // Validate in the declared coordinate frame: THREE is Y-up, ENH
      // is H-up. The old Z-only check rejected real flat THREE tread meshes.
      const up = s.frame?.axes === 'THREE' ? n[1] : n[2];
      return length >= 1e-9 && (obstacle || Math.abs(up) / length >= 1e-5);
    });
    if (!hasUsableS) throw new Error(obstacle?`collision obstacle ${surface.id} has no non-degenerate triangles`:`collision surface ${surface.id} has no non-degenerate upward/downward floor triangles`);
    if (surface.roomId !== undefined && (typeof surface.roomId !== 'string' || !surface.roomId.trim())) throw new Error('invalid collision surface roomId');
    if (surface.layerId !== undefined && (typeof surface.layerId !== 'string' || !surface.layerId.trim())) throw new Error('invalid collision surface layerId');
  }
  for (const box of s.floors) if (!isValidBox(box)) throw new Error('invalid floor AABB in collision sidecar');
  for (const box of s.colliders) if (!isValidBox(box)) throw new Error('invalid collider AABB in collision sidecar');
  const frame = s.schemaVersion === 1
    ? { space: 'world' as const, axes: 'THREE' as const }
    : s.frame;
  if (!frame || !['world', 'instance-local'].includes(frame.space) || !['THREE', 'ENH'].includes(frame.axes)) {
    throw new Error('v2 collision sidecar requires frame.space and frame.axes');
  }
  return { schemaVersion: s.schemaVersion, assetId: expectedAssetId, source: String(s.source ?? 'unknown'), frame,
    floors: s.floors, colliders: s.colliders, ...(s.surfaces ? { surfaces: s.surfaces } : {}), ...(s.obstacles?{obstacles:s.obstacles}:{}) };
}

function enhBox(box: Bounds, axes: CollisionFrame['axes']): Bounds {
  return axes === 'THREE' ? threeBoundsToEn(box) : box;
}

function yawOnly(q: Transform['rotation']): boolean {
  // ENH basis: heading is a rotation around H (z), hence only q.z/q.w may vary.
  return Math.abs(q[0]) < EPS && Math.abs(q[1]) < EPS && Math.abs(Math.hypot(...q) - 1) < 1e-3;
}

function orientedCorners(box: Bounds, yawRadians = 0, yawPivotEN?: readonly [number, number]): Point2[] {
  const centerE = (box.min[0] + box.max[0]) / 2, centerN = (box.min[1] + box.max[1]) / 2;
  const [pivotE, pivotN] = yawPivotEN ?? [centerE, centerN];
  const c = Math.cos(yawRadians), s = Math.sin(yawRadians);
  return [[box.min[0], box.min[1]], [box.max[0], box.min[1]], [box.max[0], box.max[1]], [box.min[0], box.max[1]]]
    .map(([e, n]) => [pivotE + c * (e - pivotE) - s * (n - pivotN),
      pivotN + s * (e - pivotE) + c * (n - pivotN)] as Point2);
}

function transformedBox(box: SupportBounds, frame: CollisionFrame, transform?: Transform): { bounds: Bounds; polygon?: Point2[] } {
  const enh = enhBox(box, frame.axes);
  if ((box.yawRadians !== undefined || box.yawPivotEN !== undefined) && frame.axes !== 'ENH') {
    throw new Error('per-collider yawRadians/yawPivotEN requires ENH sidecar axes');
  }
  const localPolygon = box.yawRadians === undefined ? undefined : orientedCorners(enh, box.yawRadians, box.yawPivotEN);
  if (frame.space === 'world') {
    if (!localPolygon) return { bounds: enh };
    return { bounds: { min: [Math.min(...localPolygon.map((p) => p[0])), Math.min(...localPolygon.map((p) => p[1])), enh.min[2]],
      max: [Math.max(...localPolygon.map((p) => p[0])), Math.max(...localPolygon.map((p) => p[1])), enh.max[2]] }, polygon: localPolygon };
  }
  if (!transform) throw new Error('instance-local collision requires instance transform');
  if (!yawOnly(transform.rotation)) throw new Error('unsupported tilted instance-local collision; use an exact mesh/heightfield sidecar');
  if (![...transform.position, ...transform.scale].every(Number.isFinite) || transform.scale.some((v) => v <= 0)) {
    throw new Error('instance-local collision requires finite positive scale');
  }
  const [e0, n0, h0] = transform.position;
  const [se, sn, sh] = transform.scale;
  const theta = 2 * Math.atan2(transform.rotation[2], transform.rotation[3]);
  const c = Math.cos(theta), s = Math.sin(theta);
  const corners: Point2[] = (localPolygon ?? [
    [enh.min[0], enh.min[1]], [enh.max[0], enh.min[1]],
    [enh.max[0], enh.max[1]], [enh.min[0], enh.max[1]],
  ]).map(([e, n]) => {
    const x = e * se, y = n * sn;
    return [e0 + c * x - s * y, n0 + s * x + c * y] as Point2;
  });
  const hs = [enh.min[2] * sh + h0, enh.max[2] * sh + h0];
  const bounds: Bounds = {
    min: [Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.min(...hs)],
    max: [Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1])), Math.max(...hs)],
  };
  return { bounds, polygon: corners };
}

function prepareSupportColliders(sidecar: CollisionSidecar, instanceId: string, transform?: Transform,
  scope: Readonly<{ domainId?: string; roomId?: string; layerId?: string }> = {}) {
  const convert = (box: SupportBounds, kind: 'floor' | 'block', i: number): SupportCollider => {
    const placed = transformedBox(box, sidecar.frame, transform);
    const footprint = enBoundsToFootprint(placed.bounds);
    // The original ice palace world-frame floors are actual rectangles. Retain
    // their exact polygon as well as the broad-phase box: a capsule must not
    // hit a rectangular floor corner outside its radius, and the real raised
    // rectangle can supply its own rim contact. Do not change any wall/door
    // blocker, other asset, or the source bounds/heights.
    const polygon=placed.polygon??(sidecar.assetId==='uw.town.original-ice-palace-core-r1.asset'&&kind==='floor'
      ?[[footprint.west,footprint.south],[footprint.east,footprint.south],[footprint.east,footprint.north],[footprint.west,footprint.north]] as Point2[]:undefined);
    const placementId = `${instanceId}:${sidecar.assetId}:${kind}:${i}`;
    return {
      id: placementId,
      canonicalId: placementId,
      sourceCanonicalId: `${sidecar.assetId}:${kind}:${i}`,
      ...(polygon ? { polygon } : {}),
      ...(scope.domainId ? { domainId: scope.domainId } : {}),
      ...(box.roomId ?? scope.roomId ? { roomId: box.roomId ?? scope.roomId } : {}),
      ...(box.layerId ?? scope.layerId ? { layerId: box.layerId ?? scope.layerId } : {}),
      footprint,
      topH: placed.bounds.max[2],
      bottomH: placed.bounds.min[2],
      walkable: kind === 'floor',
    };
  };
  const floors = sidecar.floors.map((box, i) => convert(box, 'floor', i));
  const blockers: SupportCollider[] = [];
  for (let i = 0; i < sidecar.colliders.length && blockers.length < MAX_BLOCKERS; i++) blockers.push(convert(sidecar.colliders[i], 'block', i));
  function* builders(){
  for(const {surface,obstacle} of [...(sidecar.surfaces??[]).map(surface=>({surface,obstacle:false})),...(sidecar.obstacles??[]).map(surface=>({surface,obstacle:true}))]) {
    if (!scope.domainId) throw new Error(`exact collision surface requires placement domain: ${instanceId}/${surface.id}`);
    const local=sidecar.frame.space==='instance-local';
    if(local){
      if(!transform)throw new Error('instance-local triangle surface requires instance transform');
      if(![...transform.position,...transform.scale,...transform.rotation].every(Number.isFinite)
        ||transform.scale.some(v=>v<=0)||Math.abs(Math.hypot(...transform.rotation)-1)>1e-3)
        throw new Error('instance-local triangle surface requires finite positive scale and normalized rotation');
    }
    const placement=local?transform!:undefined;
    const vertices = surface.vertices.map(([a, b, c]) => {
      const p = sidecar.frame.axes === 'THREE' ? [a, -c, b] as const : [a, b, c] as const;
      if (!placement) return p;
      const v = [p[0] * placement.scale[0], p[1] * placement.scale[1], p[2] * placement.scale[2]] as const;
      const [qx, qy, qz, qw] = placement.rotation;
      const tx = 2 * (qy * v[2] - qz * v[1]);
      const ty = 2 * (qz * v[0] - qx * v[2]);
      const tz = 2 * (qx * v[1] - qy * v[0]);
      return [
        placement.position[0] + v[0] + qw * tx + qy * tz - qz * ty,
        placement.position[1] + v[1] + qw * ty + qz * tx - qx * tz,
        placement.position[2] + v[2] + qw * tz + qx * ty - qy * tx,
      ] as const;
    });
    yield (obstacle?beginTriangleObstacleProvider:beginTriangleSurfaceProvider)({
      id: `${instanceId}:${sidecar.assetId}:${obstacle?'obstacle':'surface'}:${surface.id}`,
      domainId: scope.domainId,
      roomId: surface.roomId ?? scope.roomId,
      layerId: surface.layerId ?? scope.layerId,
      // Original rear continuous terrain is certified at the body centre, not an uphill rim.
      ...(!obstacle&&scope.domainId==='summit'&&surface.id==='exact-terrain'&&/^uw\.summit\.original-rear-ground\.tile-\d{3}$/.test(sidecar.assetId)?{centreFootOnly:true as const}:{}),
      vertices, triangles: surface.triangles,
    });
  }
  }
  return { base:{ assetId: sidecar.assetId, floors, blockers, walkableSurfaceCount: sidecar.surfaces?.length ?? 0, truncated: sidecar.colliders.length > MAX_BLOCKERS },builders:builders() };
}

export function toSupportColliders(sidecar:CollisionSidecar,instanceId:string,transform?:Transform,scope:Readonly<{domainId?:string;roomId?:string;layerId?:string}>={}):ResolvedSupport{
 const prepared=prepareSupportColliders(sidecar,instanceId,transform,scope),surfaces:SupportSurfaceProvider[]=[];
 for(const builder of prepared.builders){builder.step(Math.max(1,builder.remaining));surfaces.push(builder.finish());}
 return {...prepared.base,surfaces};
}

/** Prepare exactly the same indexed S off-scene with bounded triangle work
 * between yields. The caller publishes the result only after all builders
 * finish; abort never returns a partially indexed surface. */
export async function toSupportCollidersCooperative(sidecar:CollisionSidecar,instanceId:string,transform:Transform|undefined,scope:Readonly<{domainId?:string;roomId?:string;layerId?:string}>,options:{yieldFrame:()=>Promise<void>;signal?:AbortSignal;maxTriangles?:number}):Promise<ResolvedSupport>{
 const max=options.maxTriangles??512;
 if(!Number.isSafeInteger(max)||max<1)throw new RangeError('invalid collision preparation batch');
 options.signal?.throwIfAborted();
 const prepared=prepareSupportColliders(sidecar,instanceId,transform,scope),surfaces:SupportSurfaceProvider[]=[];
 let remaining=max;
 for(const builder of prepared.builders){
  while(builder.remaining>0){
   if(!remaining){await options.yieldFrame();options.signal?.throwIfAborted();remaining=max;}
   const count=Math.min(remaining,builder.remaining);builder.step(count);remaining-=count;
  }
  surfaces.push(builder.finish());
 }
 options.signal?.throwIfAborted();
 return {...prepared.base,surfaces};
}

export function isUnresolvedUri(uri: string): boolean {
  return !uri || uri.startsWith('unresolved://');
}
