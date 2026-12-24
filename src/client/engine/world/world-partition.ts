/** UW-WP spatial metadata: actual compiled chunk footprints + oriented 3D
 * room volumes. Portal records are only bounded local prefetch hints, never
 * authoritative transfers or exemptions from S. Reuses the shared grid index. */
import {CollisionSpatialIndex} from '../../../shared/world-v4/collision-index';
import type {CompiledChunk} from './domain-loader';
import type {Vec3} from '../../../shared/world-v4/schema';
type Endpoint={chunkId:string;domainId:string;roomId?:string};
export interface PartitionRoom {
 id:string;chunkId:string;domainId:string;layerId:string;origin:Vec3;
 axes:readonly [Vec3,Vec3,Vec3];size:Vec3;bounds:{min:Vec3;max:Vec3};
}
export interface PartitionPortal {
 id:string;a:Endpoint;b:Endpoint;point:Vec3;width:number;height:number;kind:string;
 authority:'none';prefetchOnly:true;transferAllowed:false;
}
export interface PartitionManifest {
 schemaVersion:1;selectionId:string;registrySha256:string;authority:'none';
 rooms:PartitionRoom[];portals:PartitionPortal[];unresolved:unknown[];
}
type Foot={east:number;north:number;height?:number};
const dot=(a:readonly number[],b:readonly number[])=>a.reduce((s,x,i)=>s+x*b[i],0);
const finite=(v:readonly number[])=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const validBounds=(b:{min:Vec3;max:Vec3})=>finite(b.min)&&finite(b.max)&&b.min.every((n,i)=>n<=b.max[i]);
const footprint=(b:{min:Vec3;max:Vec3})=>({west:b.min[0],east:b.max[0],south:b.min[1],north:b.max[1]});
const inside=(r:PartitionRoom,p:Vec3)=>{
 const q=p.map((x,i)=>x-r.origin[i]);return r.axes.every((a,i)=>{const x=dot(a,q);return x>=-1e-6&&x<=r.size[i]+1e-6});
};
export class WorldPartitionIndex {
 private readonly chunks=new Map<string,CompiledChunk>();
 private readonly chunkGrid=new CollisionSpatialIndex<CompiledChunk>({cellSize:64});
 private readonly roomGrid=new CollisionSpatialIndex<PartitionRoom>({cellSize:16});
 private readonly rooms=new Map<string,PartitionRoom>();
 private readonly portals=new Map<string,PartitionPortal>();
 private readonly portalGrid=new CollisionSpatialIndex<PartitionPortal>({cellSize:16});
 registerChunk(c:CompiledChunk){
  if(this.chunks.has(c.chunkId)||!validBounds(c.bounds))throw Error('invalid partition chunk '+c.chunkId);
  this.chunkGrid.insert(c.chunkId,footprint(c.bounds),c);this.chunks.set(c.chunkId,c);
 }
 /** Only detached, unscoped chunks may be forgotten. The owner must
  * already have released V/S and any streaming lease. */
 removeUnscopedChunk(id:string){
  const c=this.chunks.get(id);if(!c||[...this.rooms.values()].some(r=>r.chunkId===id)||[...this.portals.values()].some(p=>p.a.chunkId===id||p.b.chunkId===id))return false;
  if(!this.chunkGrid.remove(id))return false;this.chunks.delete(id);return true;
 }
 chunksAt(domainId:string,east:number,north:number,height?:number){
  if(![east,north].every(Number.isFinite)||height!==undefined&&!Number.isFinite(height))return [];
  return this.chunkGrid.queryRadius(east,north,0).map(r=>this.chunkGrid.value(r.id)!)
   .filter(c=>c.domainId===domainId&&(height===undefined||height>=c.bounds.min[2]&&height<=c.bounds.max[2]));
 }
 attach(manifest:PartitionManifest){
  if(manifest.schemaVersion!==1||manifest.authority!=='none'||!Array.isArray(manifest.rooms)||!Array.isArray(manifest.portals))throw Error('invalid partition manifest');
  const rooms=new Map<string,PartitionRoom>();
  for(const r of manifest.rooms){
   const c=this.chunks.get(r.chunkId);
   if(!r.id||!r.layerId||!c||c.domainId!==r.domainId||rooms.has(r.id)||this.rooms.has(r.id)
      ||!finite(r.origin)||!finite(r.size)||r.size.some(n=>n<=0)||!validBounds(r.bounds)
      ||!Array.isArray(r.axes)||r.axes.length!==3||r.axes.some(a=>!finite(a)||Math.abs(dot(a,a)-1)>1e-6)
      ||Math.abs(dot(r.axes[0],r.axes[1]))>1e-6||Math.abs(dot(r.axes[0],r.axes[2]))>1e-6||Math.abs(dot(r.axes[1],r.axes[2]))>1e-6)throw Error('invalid partition room '+r.id);
   // Independently rederive the broad-phase AABB from the actual oriented box.
   const corners=[0,1].flatMap(i=>[0,1].flatMap(j=>[0,1].map(k=>r.origin.map((v,a)=>v+i*r.size[0]*r.axes[0][a]+j*r.size[1]*r.axes[1][a]+k*r.size[2]*r.axes[2][a]))));
   if([0,1,2].some(i=>Math.abs(Math.min(...corners.map(p=>p[i]))-r.bounds.min[i])>1e-5||Math.abs(Math.max(...corners.map(p=>p[i]))-r.bounds.max[i])>1e-5))throw Error('room bounds mismatch '+r.id);
   rooms.set(r.id,structuredClone(r));
  }
  const portals=new Map<string,PartitionPortal>();
  const validEndpoint=(e:Endpoint)=>{const c=this.chunks.get(e.chunkId),r=e.roomId&&rooms.get(e.roomId);return c?.domainId===e.domainId&&(!e.roomId||!!r&&r.chunkId===e.chunkId&&r.domainId===e.domainId)};
  for(const p of manifest.portals){
   if(!p.id||portals.has(p.id)||this.portals.has(p.id)||p.authority!=='none'||p.prefetchOnly!==true||p.transferAllowed!==false
     ||!finite(p.point)||![p.width,p.height].every(v=>Number.isFinite(v)&&v>0)||!validEndpoint(p.a)||!validEndpoint(p.b))throw Error('invalid partition portal '+p.id);
   portals.set(p.id,structuredClone(p));
  }
  for(const [id,r] of rooms){this.rooms.set(id,r);this.roomGrid.insert(id,footprint(r.bounds),r)}
  for(const [id,p] of portals){this.portals.set(id,p);this.portalGrid.insert(id,{west:p.point[0],east:p.point[0],south:p.point[1],north:p.point[1]},p)}
 }
 /** All exact containing rooms; overlapping shared volumes are not forcibly
  * resolved to a room or a support filter. */
 roomsAt(domainId:string,east:number,north:number,height:number){
  if(![east,north,height].every(Number.isFinite))return [];
  return this.roomGrid.queryRadius(east,north,0).map(r=>this.roomGrid.value(r.id)!)
   .filter(r=>r.domainId===domainId&&inside(r,[east,north,height])).map(r=>structuredClone(r));
 }
 /** Priority hints are 3D and local-domain only. No open-state or authority
  * assertion; a closed door's destination can be cached, never entered. */
 hints(domainId:string,foot:Foot,radius=6){
  const current=new Set<string>(),adjacent=new Set<string>();
  if(foot.height===undefined||![foot.east,foot.north,foot.height,radius].every(Number.isFinite)||radius<0)return {current,adjacent};
  for(const r of this.roomsAt(domainId,foot.east,foot.north,foot.height))current.add(r.chunkId);
  for(const ref of this.portalGrid.queryRadius(foot.east,foot.north,radius)){
   const p=this.portalGrid.value(ref.id)!;
   if(p.a.domainId!==domainId||p.b.domainId!==domainId||Math.hypot(p.point[0]-foot.east,p.point[1]-foot.north,p.point[2]-foot.height)>radius)continue;
   if(current.has(p.a.chunkId)||current.has(p.b.chunkId)){adjacent.add(p.a.chunkId);adjacent.add(p.b.chunkId)}
  }
  for(const id of current)adjacent.delete(id);
  return {current,adjacent};
 }
 get counts(){return {chunks:this.chunks.size,rooms:this.rooms.size,portals:this.portals.size}}
}
