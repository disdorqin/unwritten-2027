/**
 * E05 physics port: real support queries over canonical colliders.
 *
 * CRITICAL BOUNDARY: this module NEVER drives the player. The host/server walk
 * authority (with Muse's rebound fix) stays the single source of truth.
 * This is a read-only spatial index over the *same canonical* collider sidecars
 * the authority uses, so turning the camera cannot make the ground disappear.
 * We deliberately do NOT enable Ammo to move the player — no two physics
 * systems may drive one player.
 */
import { CollisionSpatialIndex, type Footprint } from '../../../shared/world-v4/collision-index.js';

export interface SurfaceBounds {
  west: number; east: number; south: number; north: number;
  bottomH: number; topH: number;
}

export interface SurfaceSample {
  heightH: number;
  /** Unit normal in canonical ENH coordinates (east, north, up). */
  normal: readonly [east: number, north: number, up: number];
}

/** Exact/analytic S surface. Its sampler must be backed by a reviewed source,
 * not a visual AABB or a coarse horizontal tile approximation. */
export type GroundStepFoot=Readonly<{east:number;north:number;height:number}>;
export interface SupportSurfaceProvider {
  /** Continuous source terrain whose authoritative foot is sampled at its centre, not the capsule rim. */
  centreFootOnly?: true;
  /** Explicit body-only provider: never grants ground or walkable readiness. */
  obstacleOnly?: true;
  /** Source-grid providers share the exact encoded pin, or declare compiled inline S. */
  sourceResource?: Readonly<{uri:string;sha256:string;bytes:number}> | 'inline';
  id: string;
  domainId: string;
  chunkId?: string;
  instanceId?: string;
  roomId?: string;
  layerId?: string;
  /**
   * Optional exact-S replacement for named legacy support sources. This is
   * deliberately source-scoped (never a global floor exemption): when this
   * provider returns a valid sample, those coarse walkable boxes are ignored
   * for support and body-contact queries. Non-walkable blockers and unrelated
   * decks remain authoritative.
   */
  replacesSourceCanonicalIds?: ReadonlyArray<string>;
  bounds: SurfaceBounds;
  polygon?: readonly Point2[];
  sample(east: number, north: number): SurfaceSample | null;
  /** Optional stratified source: return the highest eligible surface at or below a queried height. */
  sampleAtOrBelow?(east:number,north:number,heightH:number):SurfaceSample|null;
  /** Optional reviewed source-specific grounded step selection. Undefined = outside its ownership; null = owned but no legal step. Used only for scoped grounded locomotion, never to grant a landing or authority. */
  walkSupport?(q: { east: number; north: number; standH: number; radius: number; maxStep: number }): number | null | undefined;
  /** Optional source-specific veto on a grounded step. Never grants S or authority. */
  allowsGroundStep?(from:GroundStepFoot,to:GroundStepFoot):boolean | undefined;
  /** Optional exact source-backed convex-volume test, evaluated by the same
   * canonical support index for static/dynamic brush collision. */
  blocksBody?(q: { east: number; north: number; radius: number; standH: number; bodyHeight: number }): boolean;
}

export interface TriangleSurfaceDefinition {
  centreFootOnly?: true;
  id: string;
  domainId: string;
  roomId?: string;
  layerId?: string;
  vertices: ReadonlyArray<readonly [east: number, north: number, height: number]>;
  triangles: ReadonlyArray<readonly [a: number, b: number, c: number]>;
  polygon?: readonly Point2[];
}

/** Input shape emitted by the legacy world capture/ramp handoff. Coordinates
 * are already canonical world ENH; consumers must not apply a placement
 * transform a second time. */
export interface WorldTriangleMesh {
  name?: string;
  trianglesWorldENH: ReadonlyArray<readonly [
    readonly [east: number, north: number, height: number],
    readonly [east: number, north: number, height: number],
    readonly [east: number, north: number, height: number],
  ]>;
}

/** Adapt source-exported world-space triangles into the shared SupportIndex.
 * This preserves exact mesh planes; it never substitutes a top-face box. */
export function createWorldTriangleSurfaceProvider(def: Omit<TriangleSurfaceDefinition, 'vertices' | 'triangles'> & {
  meshes: ReadonlyArray<WorldTriangleMesh>;
  /** Explicit allow-list; prevents stairs, decorations or roofs becoming S. */
  surfaceMeshNames: ReadonlyArray<string>;
}): SupportSurfaceProvider {
  const vertices: Array<readonly [number, number, number]> = [];
  const triangles: Array<readonly [number, number, number]> = [];
  if (!def.surfaceMeshNames.length || new Set(def.surfaceMeshNames).size !== def.surfaceMeshNames.length) {
    throw new Error(`explicit unique support mesh names required: ${def.id}`);
  }
  const selected = def.meshes.filter((mesh) => mesh.name && def.surfaceMeshNames.includes(mesh.name));
  if (selected.length !== def.surfaceMeshNames.length
    || def.surfaceMeshNames.some((name) => selected.filter((mesh) => mesh.name === name).length !== 1)) {
    throw new Error(`support mesh allow-list does not resolve one-to-one: ${def.id}`);
  }
  for (const mesh of selected) {
    if (!Array.isArray(mesh.trianglesWorldENH)) throw new TypeError(`missing world triangles in ${def.id}`);
    for (const tri of mesh.trianglesWorldENH) {
      if (!Array.isArray(tri) || tri.length !== 3) throw new TypeError(`invalid world triangle in ${def.id}`);
      const start = vertices.length;
      for (const point of tri) {
        if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) {
          throw new RangeError(`invalid ENH coordinate in ${def.id}`);
        }
        vertices.push(point as unknown as readonly [number, number, number]);
      }
      triangles.push([start, start + 1, start + 2]);
    }
  }
  if (!triangles.length) throw new Error(`world triangle surface is empty: ${def.id}`);
  const { meshes: _meshes, surfaceMeshNames: _surfaceMeshNames, ...metadata } = def;
  return createTriangleSurfaceProvider({ ...metadata, vertices, triangles });
}

/** Build an exact piecewise-planar S provider from the source triangle mesh.
 * Up-facing, non-degenerate triangles only; no resampling or tile/AABB fit. */
export function createTriangleSurfaceProvider(def: TriangleSurfaceDefinition): SupportSurfaceProvider {
  const builder = beginTriangleSurfaceProvider(def);
  builder.step(Math.max(1,def.triangles.length));
  return builder.finish();
}

/** Same exact triangle index, incrementally prepared off-scene by the existing
 * frame-budget queue. A partial index is never published as a support provider. */
export function beginTriangleSurfaceProvider(def: TriangleSurfaceDefinition,referenceCellSize?:number) {
  type Triangle = { id: string; footprint: Footprint; vertices: [typeof def.vertices[number], typeof def.vertices[number], typeof def.vertices[number]];
    normal: readonly [number, number, number] };
  const all = def.vertices;
  if (!def.id || !def.domainId || all.length < 3) throw new Error('invalid triangle surface definition');
  // One validation/bounds pass, without six full-size arrays or spread
  // argument limits on real dense meshes. Keep the same vertex identities.
  const bounds: SurfaceBounds={west:Infinity,east:-Infinity,south:Infinity,north:-Infinity,bottomH:Infinity,topH:-Infinity};
  const vertices = all.map((v) => {
    if (v.length !== 3 || !v.every(Number.isFinite)) throw new RangeError(`invalid surface vertex in ${def.id}`);
    bounds.west=Math.min(bounds.west,v[0]);bounds.east=Math.max(bounds.east,v[0]);
    bounds.south=Math.min(bounds.south,v[1]);bounds.north=Math.max(bounds.north,v[1]);
    bounds.bottomH=Math.min(bounds.bottomH,v[2]);bounds.topH=Math.max(bounds.topH,v[2]);
    return v;
  });
  // Dense true terrain meshes made the former 16m broadphase inspect
  // thousands of tiny triangles per player probe. Choose a density-matched
  // grid without changing any triangle or tie ordering; long faces stay in
  // the coarse grid so a fine index cannot explode their cell allocation.
  const area=(bounds.east-bounds.west)*(bounds.north-bounds.south);
  const cellSize=referenceCellSize??Math.max(.5,Math.min(16,Math.sqrt(area/Math.max(1,def.triangles.length)*2)));
  const index=new CollisionSpatialIndex<Triangle>({cellSize});
  const coarse=new CollisionSpatialIndex<Triangle>({cellSize:16});
  const cellsByPoint=new Map<string,Triangle[]>();
  const key=(e:number,n:number)=>e+','+n;
  const cell=(v:number)=>Math.floor(v/cellSize);
  let triangleNo = 0, cursor = 0;
  const step = (maxTriangles: number) => {
    if (!Number.isSafeInteger(maxTriangles) || maxTriangles < 1) throw new RangeError('invalid triangle batch');
    const stop = Math.min(def.triangles.length,cursor+maxTriangles);
    for (; cursor < stop; cursor++) {
    const ids = def.triangles[cursor];
    if (ids.some((i) => !Number.isInteger(i) || i < 0 || i >= vertices.length)) {
      throw new RangeError(`invalid triangle index in ${def.id}`);
    }
    const vs = ids.map((i) => vertices[i]) as Triangle['vertices'];
    const [a, b, c] = vs;
    const ab: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let normal: [number, number, number] = [
      ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const length = Math.hypot(...normal);
    if (length < 1e-9 || Math.abs(normal[2]) / length < 1e-5) continue; // vertical/degenerate: not a floor
    if (normal[2] < 0) normal = normal.map((v) => -v) as [number, number, number];
    normal = normal.map((v) => v / length) as [number, number, number];
    const footprint = {
      west: Math.min(a[0], b[0], c[0]), east: Math.max(a[0], b[0], c[0]),
      south: Math.min(a[1], b[1], c[1]), north: Math.max(a[1], b[1], c[1]),
    };
    if (footprint.east - footprint.west < 1e-9 || footprint.north - footprint.south < 1e-9) continue;
    const t: Triangle = { id: `${def.id}:triangle:${triangleNo++}`, footprint, vertices: vs, normal };
    const cells=(Math.ceil((footprint.east-footprint.west)/cellSize)+1)*(Math.ceil((footprint.north-footprint.south)/cellSize)+1);
    if(referenceCellSize!==undefined)index.insert(t.id,footprint,t);
    else if(cells>64)coarse.insert(t.id,footprint,t);
    else for(let e=cell(footprint.west);e<=cell(footprint.east+1e-6);e++)for(let n=cell(footprint.south);n<=cell(footprint.north+1e-6);n++){
      const k=key(e,n),bucket=cellsByPoint.get(k);if(bucket)bucket.push(t);else cellsByPoint.set(k,[t]);
    }
    }
    return cursor === def.triangles.length;
  };
  const sample = (east: number, north: number): SurfaceSample | null => {
    let best: SurfaceSample | null = null;
    if(!Number.isFinite(east)||!Number.isFinite(north))throw RangeError('invalid query');
    let bestId='';
    const consider=(t:Triangle)=>{
      const f=t.footprint;
      if(east<f.west||east>f.east||north<f.south||north>f.north)return;
      const [a, b, c] = t.vertices;
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) return;
      const u = ((b[1] - c[1]) * (east - c[0]) + (c[0] - b[0]) * (north - c[1])) / d;
      const v = ((c[1] - a[1]) * (east - c[0]) + (a[0] - c[0]) * (north - c[1])) / d;
      const w = 1 - u - v;
      if (u < -1e-8 || v < -1e-8 || w < -1e-8) return;
      const heightH = u * a[2] + v * b[2] + w * c[2];
      // Original generic index sorted string IDs before choosing the highest
      // surface. Preserve the exact tie winner even across two broadphases.
      if (!best || heightH > best.heightH || heightH===best.heightH&&t.id<bestId){best={heightH,normal:t.normal};bestId=t.id;}
    };
    if(referenceCellSize!==undefined)for(const ref of index.queryRadius(east,north,0))consider(index.value(ref.id)!);
    else for(const t of cellsByPoint.get(key(cell(east),cell(north)))??[])consider(t);
    if(coarse.size)for(const ref of coarse.queryRadius(east,north,0))consider(coarse.value(ref.id)!);
    return best;
  };
  return { step, get remaining(){ return def.triangles.length-cursor; }, finish(): SupportSurfaceProvider {
    if (cursor !== def.triangles.length) throw new Error('triangle support index incomplete');
    return { id: def.id, domainId: def.domainId, roomId: def.roomId, layerId: def.layerId,
      ...(def.centreFootOnly ? {centreFootOnly:true as const} : {}),
      bounds, polygon: def.polygon, sample };
  }};
}

/** Exact two-sided triangle collision, not a walkable surface. Intersect
 * the same vertical body interval as box/brush collision with the actual
 * triangle, then test the circular EN footprint of the clipped polygon.
 * A projected AABB is used ONLY for broadphase, including vertical walls.
 * Geometry is prepared off-scene; callers must explicitly lease it. */
export function beginTriangleObstacleProvider(def: TriangleSurfaceDefinition) {
  type V = readonly [number, number, number];
  type Face = {vertices: readonly V[]; lo: number; hi: number};
  if (!def.id || !def.domainId || def.vertices.length < 3 || !def.triangles.length) throw new Error('invalid triangle obstacle definition');
  const bounds: SurfaceBounds={west:Infinity,east:-Infinity,south:Infinity,north:-Infinity,bottomH:Infinity,topH:-Infinity};
  const vertices=def.vertices.map(v=>{
    if(v.length!==3||!v.every(Number.isFinite))throw new RangeError('invalid triangle obstacle vertex');
    bounds.west=Math.min(bounds.west,v[0]);bounds.east=Math.max(bounds.east,v[0]);
    bounds.south=Math.min(bounds.south,v[1]);bounds.north=Math.max(bounds.north,v[1]);
    bounds.bottomH=Math.min(bounds.bottomH,v[2]);bounds.topH=Math.max(bounds.topH,v[2]);
    return [...v] as V;
  });
  const index=new CollisionSpatialIndex<Face>({cellSize:4});
  let cursor=0;
  const step=(maxTriangles:number)=>{
    if(!Number.isSafeInteger(maxTriangles)||maxTriangles<1)throw new RangeError('invalid triangle obstacle batch');
    const stop=Math.min(cursor+maxTriangles,def.triangles.length);
    for(;cursor<stop;cursor++){
      const ids=def.triangles[cursor];
      if(ids.length!==3||ids.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length))throw new RangeError('invalid triangle obstacle index');
      const [a,b,c]=ids.map(i=>vertices[i]);
      const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
      if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<1e-9)continue;
      index.insert(String(cursor),{west:Math.min(a[0],b[0],c[0]),east:Math.max(a[0],b[0],c[0]),south:Math.min(a[1],b[1],c[1]),north:Math.max(a[1],b[1],c[1])},
        {vertices:[a,b,c],lo:Math.min(a[2],b[2],c[2]),hi:Math.max(a[2],b[2],c[2])});
    }
    return cursor===def.triangles.length;
  };
  // Sutherland-Hodgman clipping against each of the two horizontal planes.
  const clip=(polygon:readonly V[],height:number,keepAbove:boolean):V[]=>{
    const out:V[]=[];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],insideA=keepAbove?a[2]>=height:a[2]<=height,insideB=keepAbove?b[2]>=height:b[2]<=height;
      if(insideA)out.push(a);
      if(insideA!==insideB){
        const t=(height-a[2])/(b[2]-a[2]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),height]);
      }
    }
    return out;
  };
  return {step,get remaining(){return def.triangles.length-cursor},finish():SupportSurfaceProvider{
    if(cursor!==def.triangles.length||index.size===0)throw new Error('triangle obstacle index incomplete or empty');
    return {id:def.id,domainId:def.domainId,roomId:def.roomId,layerId:def.layerId,bounds,obstacleOnly:true,sample:()=>null,
      blocksBody(q){
        const lo=q.standH+.025,hi=q.standH+q.bodyHeight-.025;
        if(lo>hi)return false;
        for(const ref of index.queryRadius(q.east,q.north,q.radius)){
          const face=index.value(ref.id)!;
          if(face.hi<=lo||face.lo>=hi)continue;
          const polygon=clip(clip(face.vertices,lo,true),hi,false);
          if(polygon.length&&circleIntersectsPolygon(q.east,q.north,q.radius,polygon.map(v=>[v[0],v[1]] as Point2)))return true;
        }
        return false;
      }};
  }};
}
export function createTriangleObstacleProvider(def:TriangleSurfaceDefinition):SupportSurfaceProvider{
  const builder=beginTriangleObstacleProvider(def);builder.step(def.triangles.length);return builder.finish();
}

export interface SupportCollider {
  id: string;
  footprint: Footprint;
  /** Top surface height in H metres. */
  topH: number;
  /** Bottom of the collider AABB in H metres (body-blocking rule). */
  bottomH: number;
  walkable: boolean;
  /** Stable semantic id of the authoritative collider this mirrors. */
  canonicalId: string;
  /** Asset-level stable identity retained across different placements. */
  sourceCanonicalId?: string;
  domainId?: string;
  chunkId?: string;
  instanceId?: string;
  roomId?: string;
  layerId?: string;
  /** Exact yaw-rotated box footprint; footprint remains broadphase only. */
  polygon?: readonly Point2[];
}

export type Point2 = readonly [east: number, north: number];

export interface SupportQuery {
  /** Capsule rim probe: centre-owned terrain must not create a false support here. */
  rim?: boolean;
  east: number;
  north: number;
  /** Current foot height in H metres. */
  heightH: number;
  /** Maximum vertical distance below the query point to accept support. */
  maxDrop: number;
  domainId?: string;
  roomId?: string;
  layerId?: string;
}

export interface SupportHit {
  colliderId: string;
  canonicalId: string;
  topH: number;
  normal: readonly [east: number, north: number, up: number];
  surfaceId?: string;
  domainId?: string;
  roomId?: string;
  layerId?: string;
  chunkId?: string;
  instanceId?: string;
  /** How far below the query foot height this surface is (>=0). */
  drop: number;
}

export interface TraversalGate {
  id: string;
  domainId?: string;
  roomId?: string;
  layerId?: string;
  west: number; east: number; south: number; north: number;
  bottomH: number; topH: number;
}

export interface SupportDiagnostics {
  colliders: number;
  walkableColliders: number;
  blockers: number;
  analyticSurfaces: number;
  traversalGates: number;
}

/**
 * Client-side support index. Insert colliders from the asset sidecar (not from
 * the rendered mesh); query returns the highest walkable surface at/below the
 * feet within maxDrop. Pure read — never mutates game state.
 */
export class SupportIndex {
  private readonly index = new CollisionSpatialIndex<SupportCollider>();
  private readonly surfaceIndex = new CollisionSpatialIndex<SupportSurfaceProvider>();
  private readonly surfaces = new Map<string, SupportSurfaceProvider>();
  private readonly byCanonical = new Map<string, SupportCollider>();
  private readonly bySourceCanonical = new Map<string, Map<string, SupportCollider>>();
  private readonly traversalGates = new Map<string, TraversalGate>();
  private readonly gateGrid = new CollisionSpatialIndex<TraversalGate>({cellSize:64});
  // Large or non-indexable authored bounds retain exact linear fallback.
  private readonly broadGates = new Map<string,TraversalGate>();
  private readonly gateOrder = new Map<string,number>();
  private nextGateOrder=0;
  private readonly replacementSurfaces = new Set<SupportSurfaceProvider>();
  private readonly walkableIds = new Set<string>();
  private readonly groundStepDomains = new Map<string,number>();

  private replacementApplies(c: SupportCollider, east: number, north: number, domainId?: string,
    roomId?: string, layerId?: string): boolean {
    if (!c.walkable || !c.sourceCanonicalId) return false;
    const sourceCanonicalId = c.sourceCanonicalId;
    for (const surface of this.replacementSurfaces) {
      // Sidecar collider IDs are emitted as `<assetId>:<kind>:<ordinal>`,
      // while replacement declarations name the canonical source asset. Match
      // that explicit source namespace (not arbitrary string prefixes) so an
      // exact provider replaces every walkable tile captured from its asset.
      const replacesSource = surface.replacesSourceCanonicalIds?.some(source =>
        sourceCanonicalId === source || sourceCanonicalId.startsWith(`${source}:`));
      if (!replacesSource
        || (domainId && surface.domainId !== domainId)
        || (roomId && surface.roomId && surface.roomId !== roomId)
        || (layerId && surface.layerId && surface.layerId !== layerId)) continue;
      const b = surface.bounds;
      if (east < b.west || east > b.east || north < b.south || north > b.north) continue;
      if (surface.sample(east, north)) return true;
    }
    return false;
  }

  private boundedGateGrid(box:Footprint):boolean {
    const w=Math.floor(box.west/64),e=Math.floor((box.east+1e-6)/64);
    const s=Math.floor(box.south/64),n=Math.floor((box.north+1e-6)/64);
    return [w,e,s,n].every(Number.isSafeInteger)&&box.west<=box.east&&box.south<=box.north
      &&(e-w+1)*(n-s+1)<=256;
  }

  setTraversalGate(gate: TraversalGate): void {
    this.gateGrid.remove(gate.id);this.broadGates.delete(gate.id);
    if(!this.traversalGates.has(gate.id))this.gateOrder.set(gate.id,this.nextGateOrder++);
    // Copy the registered bounds so the spatial lease cannot be mutated behind
    // the index; same-ID updates must come through this registration method.
    const registered={...gate};
    this.traversalGates.set(gate.id,registered);
    if(this.boundedGateGrid(registered))this.gateGrid.insert(registered.id,registered,registered);
    else this.broadGates.set(registered.id,registered);
  }
  removeTraversalGate(id: string): boolean {
    this.gateGrid.remove(id);this.broadGates.delete(id);this.gateOrder.delete(id);
    return this.traversalGates.delete(id);
  }
  clearTraversalGates(): void {
    this.traversalGates.clear();this.gateGrid.clear();this.broadGates.clear();this.gateOrder.clear();this.nextGateOrder=0;
  }
  private gateCandidates(q:{east:number;north:number;radius:number}):Iterable<TraversalGate>{
    if(!this.traversalGates.size)return this.traversalGates.values();
    const box={west:q.east-q.radius,east:q.east+q.radius,south:q.north-q.radius,north:q.north+q.radius};
    if(!this.boundedGateGrid(box))return this.traversalGates.values();
    const local=this.gateGrid.query(box).map(ref=>this.gateGrid.value(ref.id)!);
    for(const gate of this.broadGates.values())local.push(gate);
    // Diagnostics historically expose registration order rather than ID order.
    if(local.length>1)local.sort((a,b)=>this.gateOrder.get(a.id)!-this.gateOrder.get(b.id)!);
    return local;
  }

  insert(collider: SupportCollider): void {
    if (!collider.canonicalId) throw new Error('canonicalId required');
    const existing = this.index.value(collider.id);
    if (existing && (existing.canonicalId !== collider.canonicalId
      || existing.sourceCanonicalId !== collider.sourceCanonicalId
      || existing.domainId !== collider.domainId
      || existing.chunkId !== collider.chunkId
      || existing.instanceId !== collider.instanceId
      || existing.roomId !== collider.roomId
      || existing.layerId !== collider.layerId)) {
      // IDs are lease identities, not last-writer-wins slots. A dynamic state
      // update may replace geometry only when it is still the same placement
      // and semantic source; otherwise one domain's unload could erase another
      // owner's support or blocker.
      throw new Error(`support collider identity conflict: ${collider.id}`);
    }
    const canonicalOwner = this.byCanonical.get(collider.canonicalId);
    if (canonicalOwner && canonicalOwner.id !== collider.id) {
      throw new Error(`support canonical identity conflict: ${collider.canonicalId}`);
    }
    this.remove(collider.id);
    this.byCanonical.set(collider.canonicalId, collider);
    if (collider.sourceCanonicalId) {
      const placements = this.bySourceCanonical.get(collider.sourceCanonicalId) ?? new Map<string, SupportCollider>();
      placements.set(collider.id, collider);
      this.bySourceCanonical.set(collider.sourceCanonicalId, placements);
    }
    this.index.insert(collider.id, collider.footprint, collider);
    if(collider.walkable)this.walkableIds.add(collider.id);
  }

  /** Replace exact current placement-owned collider objects together. The
   * expected references are lease identity, not just a matching string ID.
   * No caller can overwrite a different owner or a stale geometry revision. */
  replaceOwnedColliders(expected:readonly SupportCollider[],next:readonly SupportCollider[]):boolean{
    if(!expected.length||expected.length!==next.length||new Set(expected.map(c=>c.id)).size!==expected.length)return false;
    const identity=(c:SupportCollider)=>JSON.stringify([c.id,c.canonicalId,c.sourceCanonicalId,c.domainId,c.chunkId,c.instanceId,c.roomId,c.layerId,c.walkable]);
    for(let i=0;i<expected.length;i++){
      const a=expected[i],b=next[i],f=b.footprint;
      if(this.index.value(a.id)!==a||identity(a)!==identity(b)||![f.west,f.east,f.south,f.north,b.bottomH,b.topH].every(Number.isFinite)
       ||f.west>f.east||f.south>f.north||b.bottomH>b.topH||b.polygon?.some(p=>!p.every(Number.isFinite)))return false;
    }
    let applied=0;
    try{for(const c of next){this.insert(c);applied++}return true}
    catch{for(let i=0;i<applied;i++)this.insert(expected[i]);return false}
  }

  remove(id: string): boolean {
    const c = this.index.value(id);
    if (c) {
      if (this.byCanonical.get(c.canonicalId) === c) this.byCanonical.delete(c.canonicalId);
      if (c.sourceCanonicalId) {
        const placements = this.bySourceCanonical.get(c.sourceCanonicalId);
        placements?.delete(c.id);
        if (!placements?.size) this.bySourceCanonical.delete(c.sourceCanonicalId);
      }
    }
    this.walkableIds.delete(id);
    return this.index.remove(id);
  }
  hasCollider(id: string): boolean { return this.index.value(id) !== undefined; }
  get size(): number { return this.index.size; }
  /** Exact logical counts for local diagnostics; no geometry or player data is exposed. */
  get diagnostics(): SupportDiagnostics {
    const walkableColliders=this.walkableIds.size;
    return { colliders: this.index.size, walkableColliders,
      blockers: this.index.size - walkableColliders, analyticSurfaces: this.surfaces.size,
      traversalGates: this.traversalGates.size };
  }

  /** Register a source-backed continuous S surface. The returned idempotent
   * lease removes only this provider, so stale unloads cannot remove a newer
   * placement/revision registered under the same id. */
  registerSurface(provider: SupportSurfaceProvider): () => void {
    if (!provider.id || !provider.domainId) throw new Error('surface id/domainId required');
    const b = provider.bounds;
    if (![b.west, b.east, b.south, b.north, b.bottomH, b.topH].every(Number.isFinite)
      || b.west > b.east || b.south > b.north || b.bottomH > b.topH) {
      throw new RangeError(`invalid support surface bounds: ${provider.id}`);
    }
    if (this.surfaces.has(provider.id)) throw new Error(`support surface already registered: ${provider.id}`);
    this.surfaces.set(provider.id, provider);
    if(provider.replacesSourceCanonicalIds?.length)this.replacementSurfaces.add(provider);
    if(provider.allowsGroundStep)this.groundStepDomains.set(provider.domainId,(this.groundStepDomains.get(provider.domainId)??0)+1);
    this.surfaceIndex.insert(provider.id, {
      west: b.west, east: b.east, south: b.south, north: b.north,
    }, provider);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (this.surfaces.get(provider.id) === provider) this.unregisterSurface(provider.id);
    };
  }

  /** Trusted existing registration identity, not a collision or walking grant. */
  hasRegisteredSurface(provider:SupportSurfaceProvider):boolean{return this.surfaces.get(provider.id)===provider;}
  /** Detect legacy-exclusive registration before replacing a source owner. */
  hasRegisteredSurfaceId(id:string):boolean{return this.surfaces.has(id);}

  unregisterSurface(id: string): boolean {
    const old=this.surfaces.get(id);
    const removed = this.surfaces.delete(id);
    if (old) this.replacementSurfaces.delete(old);
    if(old?.allowsGroundStep){const count=(this.groundStepDomains.get(old.domainId)??1)-1;if(count)this.groundStepDomains.set(old.domainId,count);else this.groundStepDomains.delete(old.domainId);}
    if (removed) this.surfaceIndex.remove(id);
    return removed;
  }

  /** Only the selected source terrain may veto a grounded step. Other decks,
   * authored stairs, and domains without an explicit policy keep their rules. */
  allowsGroundStep(domainId:string|undefined,from:GroundStepFoot,to:GroundStepFoot):boolean{
    if(!domainId||!this.groundStepDomains.has(domainId))return true;
    for(const ref of this.surfaceIndex.queryRadius(to.east,to.north,0)){
      const s=this.surfaceIndex.value(ref.id);
      if(!s?.allowsGroundStep||s.obstacleOnly||s.domainId!==domainId||s.roomId||s.layerId||(s.polygon&&!pointInPolygon(to.east,to.north,s.polygon)))continue;
      const hit=s.sample(to.east,to.north);
      if(hit&&Math.abs(hit.heightH-to.height)<=.04&&s.allowsGroundStep(from,to)===false)return false;
    }
    return true;
  }

  /** An explicitly authored step selector takes precedence over generic five
   * point probes only inside its own reviewed domain and footprint. Competing
   * claims fail closed; generic support and airborne landing remain unchanged. */
  queryAuthoredWalk(q: { east: number; north: number; standH: number; radius: number; maxStep: number; domainId?: string }): number | null | undefined {
    if (!q.domainId) return undefined;
    if (![q.east,q.north,q.standH,q.radius,q.maxStep].every(Number.isFinite)||q.radius<0||q.maxStep<0) throw RangeError('invalid authored walk query');
    let result: number | null | undefined;
    for (const ref of this.surfaceIndex.queryRadius(q.east,q.north,0)) {
      const s=this.surfaceIndex.value(ref.id);
      if (!s?.walkSupport || s.obstacleOnly || s.domainId!==q.domainId || s.roomId || s.layerId ||
        (s.polygon&&!pointInPolygon(q.east,q.north,s.polygon))) continue;
      const h=s.walkSupport(q);
      if(h===undefined)continue;
      if(result!==undefined)return null;
      result=h!==null&&Number.isFinite(h)&&h>=s.bounds.bottomH-1e-6&&h<=s.bounds.topH+1e-6&&Math.abs(h-q.standH)<=q.maxStep+1e-6?h:null;
    }
    return result;
  }

  /** Highest walkable top surface at/below feet within maxDrop, or null. */
  query(q: SupportQuery): SupportHit | null {
    if (![q.east, q.north, q.heightH, q.maxDrop].every(Number.isFinite) || q.maxDrop < 0) {
      throw new RangeError('invalid support query');
    }
    const refs = this.index.queryRadius(q.east, q.north, 0);
    let best: SupportHit | null = null;
    for (const ref of refs) {
      const c = this.index.value(ref.id);
      if (!c || !c.walkable) continue;
      if (this.replacementApplies(c, q.east, q.north, q.domainId, q.roomId, q.layerId)) continue;
      if ((q.domainId && c.domainId && q.domainId !== c.domainId)
        || (q.roomId && c.roomId && q.roomId !== c.roomId)
        || (q.layerId && c.layerId && q.layerId !== c.layerId)) continue;
      if (c.polygon && !pointInPolygon(q.east, q.north, c.polygon)) continue;
      const drop = q.heightH - c.topH;
      if (drop < -1e-6 || drop > q.maxDrop) continue;
      if (!best || c.topH > best.topH) {
        best = { colliderId: c.id, canonicalId: c.canonicalId, topH: c.topH,
          normal: [0, 0, 1], domainId: c.domainId, chunkId: c.chunkId,
          instanceId: c.instanceId, roomId: c.roomId, layerId: c.layerId,
          drop: Math.max(0, drop) };
      }
    }
    for (const ref of this.surfaceIndex.queryRadius(q.east, q.north, 0)) {
      const surface = this.surfaceIndex.value(ref.id);
      if (!surface || surface.obstacleOnly || (q.rim && surface.centreFootOnly) || (q.domainId && q.domainId !== surface.domainId)
        || (q.roomId && q.roomId !== surface.roomId) || (q.layerId && q.layerId !== surface.layerId)
        || (surface.polygon && !pointInPolygon(q.east, q.north, surface.polygon))) continue;
      const sample = surface.sampleAtOrBelow ? surface.sampleAtOrBelow(q.east,q.north,q.heightH) : surface.sample(q.east,q.north);
      if (!sample || !Number.isFinite(sample.heightH)
        || !sample.normal.every(Number.isFinite)
        || sample.heightH < surface.bounds.bottomH - 1e-5 || sample.heightH > surface.bounds.topH + 1e-5) continue;
      const drop = q.heightH - sample.heightH;
      if (drop < -1e-6 || drop > q.maxDrop) continue;
      const length = Math.hypot(...sample.normal);
      if (length < 1e-8) continue;
      if (!best || sample.heightH > best.topH) {
        best = {
          colliderId: surface.id, canonicalId: surface.id, surfaceId: surface.id,
          domainId: surface.domainId, chunkId: surface.chunkId, instanceId: surface.instanceId,
          roomId: surface.roomId, layerId: surface.layerId,
          topH: sample.heightH,
          normal: [sample.normal[0] / length, sample.normal[1] / length, sample.normal[2] / length],
          drop: Math.max(0, drop),
        };
      }
    }
    return best;
  }

  /** Exact circular contact with authored yaw-rotated walkable tops. This
   * supplements point probes; the same polygon and radius govern body
   * blockers. No AABB expansion, unwalkable wall exemption or extra step.
   * Analytic slopes remain point-sampled, not approximated by their bounds. */
  queryWalkableContact(q: SupportQuery & { radius: number }): SupportHit | null {
    if (![q.east, q.north, q.heightH, q.maxDrop, q.radius].every(Number.isFinite)
      || q.maxDrop < 0 || q.radius < 0) throw new RangeError('invalid walkable contact query');
    let best: SupportHit | null = null;
    for (const ref of this.index.queryRadius(q.east, q.north, q.radius)) {
      const c = this.index.value(ref.id);
      if (!c?.walkable || !c.polygon || (q.domainId && c.domainId && q.domainId !== c.domainId)
        || (q.roomId && c.roomId && q.roomId !== c.roomId)
        || (q.layerId && c.layerId && q.layerId !== c.layerId)) continue;
      const drop = q.heightH - c.topH;
      if (drop < -1e-6 || drop > q.maxDrop || (best && c.topH <= best.topH)) continue;
      if (!circleIntersectsPolygon(q.east, q.north, q.radius, c.polygon)) continue;
      if (this.replacementApplies(c, q.east, q.north, q.domainId, q.roomId, q.layerId)) continue;
      best = { colliderId: c.id, canonicalId: c.canonicalId, topH: c.topH,
        normal: [0, 0, 1], domainId: c.domainId, chunkId: c.chunkId,
        instanceId: c.instanceId, roomId: c.roomId, layerId: c.layerId, drop: Math.max(0, drop) };
    }
    return best;
  }

  /** Named collider lookup by canonical id — used to bind visual to authority. */
  findByCanonical(canonicalId: string): SupportCollider | undefined {
    const exact = this.byCanonical.get(canonicalId);
    if (exact) return exact;
    return [...(this.bySourceCanonical.get(canonicalId)?.values() ?? [])].sort((a, b) => a.id.localeCompare(b.id))[0];
  }

  /**
   * Formal viewer body-blocking rule: any collider (walkable floor OR
   * non-walkable blocker) whose AABB vertically intersects the body capsule
   * at the candidate stand height blocks horizontal movement. This mirrors
   * the viewer's `h+.025 < b.max[1] && h+body-.025 > b.min[1]` check.
   */
  bodyBlocked(q: { east: number; north: number; radius: number; standH: number; bodyHeight?: number;
    domainId?: string; roomId?: string; layerId?: string;
    /** Support selected by the same locomotion step for this candidate. */ supportHeight?: number }): boolean {
    if (this.bodyBlockingTraversalGates(q).length > 0 || this.bodyBlockingSurfaces(q).length > 0) return true;
    return this.bodyBlockingColliders(q).length > 0;
  }

  /** Escape an EXISTING static overlap only. No new blocker may be entered;
   * every remaining blocker must become shallower. Never waive an authored
   * analytic obstacle or traversal gate (which can encode a permission).
   * This is not a general collision bypass or a teleport. */
  allowsStaticOverlapEgress(from:{east:number;north:number;standH:number},to:{east:number;north:number;standH:number},radius:number,domainId?:string):boolean {
    if(Math.abs(to.standH-from.standH)>.025||Math.hypot(to.east-from.east,to.north-from.north)>radius*2+1e-6)return false;
    const q={radius,domainId,...to,supportHeight:to.standH},p={radius,domainId,...from,supportHeight:from.standH};
    if(this.bodyBlockingTraversalGates(q).length||this.bodyBlockingSurfaces(q).length||this.bodyBlockingTraversalGates(p).length||this.bodyBlockingSurfaces(p).length)return false;
    const old=this.bodyBlockingColliders(p),next=this.bodyBlockingColliders(q);
    if(!old.length||!next.length)return false; // ordinary clear exit uses normal rule
    const depth=(c:SupportCollider,x:number,y:number)=>{
      if(!c.polygon){const f=c.footprint;return Math.min(x-f.west+radius,f.east+radius-x,y-f.south+radius,f.north+radius-y);}
      let d=Infinity;
      for(let i=0;i<c.polygon.length;i++){
        const [a,b]=c.polygon[i]!,[e,n]=c.polygon[(i+1)%c.polygon.length]!,dx=e-a,dy=n-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        d=Math.min(d,Math.hypot(x-a-t*dx,y-b-t*dy));
      }
      return pointInPolygon(x,y,c.polygon)?radius+d:radius-d;
    };
    let improved=next.length<old.length;
    for(const c of next){
      if(!old.some(b=>b.id===c.id))return false;
      const delta=depth(c,to.east,to.north)-depth(c,from.east,from.north);
      if(delta>1e-6)return false;
      if(delta< -1e-6)improved=true;
    }
    return improved;
  }

  /** Exact convex BSP providers share the same spatial/S index and lifecycle as other supports. */
  bodyBlockingSurfaces(q: { east: number; north: number; radius: number; standH: number; bodyHeight?: number;
    domainId?: string; roomId?: string; layerId?: string }): SupportSurfaceProvider[] {
    const bodyHeight = q.bodyHeight ?? 1.8;
    const hits: SupportSurfaceProvider[] = [];
    for (const ref of this.surfaceIndex.queryRadius(q.east, q.north, q.radius)) {
      const surface = this.surfaceIndex.value(ref.id);
      if (!surface?.blocksBody || (q.domainId && surface.domainId !== q.domainId)
        || (q.roomId && surface.roomId && q.roomId !== surface.roomId)
        || (q.layerId && surface.layerId && q.layerId !== surface.layerId)) continue;
      if (q.east < surface.bounds.west - q.radius || q.east > surface.bounds.east + q.radius
        || q.north < surface.bounds.south - q.radius || q.north > surface.bounds.north + q.radius) continue;
      if (surface.blocksBody({ east: q.east, north: q.north, radius: q.radius, standH: q.standH, bodyHeight })) hits.push(surface);
    }
    return hits;
  }

  /** Read-only diagnostics for the exact registered coverage gates intersecting a body query. */
  bodyBlockingTraversalGates(q: { east: number; north: number; radius: number; standH: number; bodyHeight?: number;
    domainId?: string; roomId?: string; layerId?: string }): TraversalGate[] {
    const body = q.bodyHeight ?? 1.8;
    // Chunk AABBs can overlap heavily (for example a broad terrain chunk and
    // a localized landmark chunk). An unloaded chunk's fail-closed gate must
    // not erase independently leased S that already certifies the exact
    // candidate point. Only clear the gate when the centre has real indexed S
    // within the same ordinary step envelope used by locomotion; nearby/peri-
    // capsule support or a deep fall is not enough to open an uncertified gap.
    const out: TraversalGate[] = [];
    // All overlapping gates ask the exact same centre-foot query. Resolve it
    // only once per call (never cache across geometry/state changes).
    let support: SupportHit | null | undefined;
    for (const gate of this.gateCandidates(q)) {
      if ((q.domainId && gate.domainId && q.domainId !== gate.domainId)
        || (q.roomId && gate.roomId && q.roomId !== gate.roomId)
        || (q.layerId && gate.layerId && q.layerId !== gate.layerId)) continue;
      const vertical = gate.topH > q.standH + 0.025 && gate.bottomH < q.standH + body - 0.025;
      const horizontal = q.east + q.radius > gate.west && q.east - q.radius < gate.east
        && q.north + q.radius > gate.south && q.north - q.radius < gate.north;
      if (!vertical || !horizontal) continue;
      const gateChunkId = gate.id.startsWith('domain-loader:') ? gate.id.slice('domain-loader:'.length) : undefined;
      if(gateChunkId&&support===undefined) support = q.domainId ? this.query({ east: q.east, north: q.north,
        heightH: q.standH + 0.43, maxDrop: 0.89, domainId: q.domainId, roomId: q.roomId, layerId: q.layerId }) : null;
      // Broad legacy chunk bounds can overlap. A different, exact mounted S
      // chunk may certify this point; that must not be shadowed by an unrelated
      // unloaded chunk's AABB gate. S owned by the gated chunk itself cannot
      // mask its incomplete-coverage gate.
      if (gateChunkId && support && support.domainId === q.domainId && support.chunkId && support.chunkId !== gateChunkId) continue;
      out.push(gate);
    }
    return out;
  }

  /** Read-only source/placement diagnostics for the same authoritative body rule. */
  bodyBlockingColliders(q: { east: number; north: number; radius: number; standH: number; bodyHeight?: number;
    domainId?: string; roomId?: string; layerId?: string;
    /** Support selected by the same locomotion step for this candidate. */ supportHeight?: number }): SupportCollider[] {
    const body = q.bodyHeight ?? 1.8;
    const landingHeight = q.supportHeight ?? q.standH;
    const refs = this.index.query({
      west: q.east - q.radius, east: q.east + q.radius,
      south: q.north - q.radius, north: q.north + q.radius,
    });
    const blockers: SupportCollider[] = [];
    for (const ref of refs) {
      const c = this.index.value(ref.id);
      if (!c) continue;
      if ((q.domainId && c.domainId && q.domainId !== c.domainId)
        || (q.roomId && c.roomId && q.roomId !== c.roomId)
        || (q.layerId && c.layerId && q.layerId !== c.layerId)) continue;
      if (this.replacementApplies(c, q.east, q.north, q.domainId, q.roomId, q.layerId)) continue;
      // A walkable S top within 5 cm of the candidate landing is the step/floor
      // contact, not a vertical wall. Do not exempt non-walkable blockers or a
      // distinct upper deck: the selected landing height is the discriminator.
      if (c.walkable && c.topH <= landingHeight + 0.05) continue;
      if (c.topH > q.standH + 0.025 && c.bottomH < q.standH + body - 0.025
        && (!c.polygon || circleIntersectsPolygon(q.east, q.north, q.radius, c.polygon))) blockers.push(c);
    }
    return blockers;
  }
}

function pointInPolygon(e: number, n: number, polygon: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    // Include the mathematically shared edge of two rotated floor tiles.
    // This is a numerical (1 nm) equality test, not extra collision reach.
    const dx=xj-xi,dy=yj-yi,len2=dx*dx+dy*dy;
    if(len2>0){
      const t=Math.max(0,Math.min(1,((e-xi)*dx+(n-yi)*dy)/len2));
      if(Math.hypot(e-(xi+t*dx),n-(yi+t*dy))<=1e-9)return true;
    }
    const crosses = (yi > n) !== (yj > n) && e < ((xj - xi) * (n - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function circleIntersectsPolygon(e: number, n: number, radius: number, polygon: readonly Point2[]): boolean {
  if (pointInPolygon(e, n, polygon)) return true;
  const r2 = radius * radius;
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[(i + 1) % polygon.length];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / (dx * dx + dy * dy || 1)));
    const x = ax + t * dx, y = ay + t * dy;
    if ((e - x) ** 2 + (n - y) ** 2 <= r2) return true;
  }
  return false;
}
