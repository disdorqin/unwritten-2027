/** C17 consumer boundary. Uses one existing selection, no second generator or owner.
 * Host stages actual V/S and owns collision, occupancy, transfer and permissions.
 * Sampling is synchronous on the selected mesh; an absent hit is not landable. */
import {directionToFace} from './vendor/inertialref/packages/universe/src/regions.ts';
import {bindSelectedSiteSurface} from './selected-site-surface.ts';
import {unit,scale,type V,type Hit} from './site-surface.ts';
import type {createTerrainSelection,SiteResource,MeshIdentity} from './terrain-selection.ts';
type Selection=ReturnType<typeof createTerrainSelection>;
type Bound=Awaited<ReturnType<typeof bindSelectedSiteSurface>>;
export type TerrainProviderHit=Hit&{identity:MeshIdentity;selectionRevision:number;authority:'none';mountAllowed:false};
export const TERRAIN_PROVIDER_VERSION=1 as const;
export function createTerrainProvider(selection:Selection){
 const bindings=new Map<SiteResource,Bound>();let disposed=false;
 const valid=(d:V)=>Array.isArray(d)&&d.length===3&&d.every(Number.isFinite)&&Math.hypot(...d)>0&&Number.isFinite(Math.hypot(...d));
 // Query the finest address, then resolve actual resident ancestors. This
 // supports L13+ without treating a fixed L12 query as an absent owner.
 function locate(d:V){const f=directionToFace({x:d[0],y:d[1],z:d[2]}),level=22,N=2**level,u=(f.u+1)*N/2,v=(f.v+1)*N/2,i=Math.max(0,Math.min(N-1,Math.floor(u))),j=Math.max(0,Math.min(N-1,Math.floor(v)));return {region:{face:f.face,level,i,j},u:Math.min(1,Math.max(0,u-i)),v:Math.min(1,Math.max(0,v-j))};}
 async function bindSite(site:SiteResource,grid:Float32Array,lock:Uint8Array){
  if(disposed)throw Error('provider disposed');
  const b=await bindSelectedSiteSurface(selection,site,grid,lock);
  if(disposed){b.dispose();throw Error('provider disposed');}
  bindings.get(site)?.dispose();bindings.set(site,b);
 }
 function query(direction:V):TerrainProviderHit|undefined{
  if(disposed||!valid(direction))return;
  const d=unit(direction),{region,u,v}=locate(d),owner=selection.supportOwner(region),selectionRevision=selection.currentRevision();
  if(!owner)return;
  let hit:Hit|undefined,identity:MeshIdentity;
  if(owner.kind==='native'){
   const n=owner.resource,h=selection.sampleNative(region,u,v);if(!h)return;
   hit={...h,kind:'native',bodyFixed:scale(d,n.patch.radius+h.height)};
   identity={key:n.patch.key,meshHash:n.meshHash,generation:n.generation};
  }else{
   const s=owner.resource;hit=bindings.get(s)?.sampleTerrain(d);if(!hit||hit.kind==='native')return;
   identity={key:s.selectionKey,meshHash:s.meshHash,generation:s.generation};
  }
  return {...hit,identity,selectionRevision,authority:'none',mountAllowed:false};
 }
 function route(site:SiteResource){return !disposed&&selection.isSiteActive(site)?bindings.get(site):undefined;}
 return {version:TERRAIN_PROVIDER_VERSION,authority:'none' as const,mountAllowed:false as const,bindSite,query,
  sampleWalk(site:SiteResource,d:V){return route(site)?.sampleWalk(d);},
  probeSegment(site:SiteResource,from:V,to:V){return route(site)?.probeSegment(from,to);},
  releaseSite(site:SiteResource){bindings.get(site)?.dispose();bindings.delete(site);},
  dispose(){if(!disposed){disposed=true;for(const b of bindings.values())b.dispose();bindings.clear();}}
 };
}
