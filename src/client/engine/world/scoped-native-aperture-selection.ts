/** Real isolated native owner selection, before either original or candidate
 * chunk is indexed. No ordinary-loader flag or public entry grant. */
import nativeManifest from '../../../shared/original-c-native-aperture-variants.json';
import type {Application} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import {originalDeepAperturePins,verifyOriginalDeepApertureOwner,createOriginalDeepApertureOwner} from '../physics/original-deep-aperture-owner';
import type {CompiledRegistry,DomainLoader,PreparedWorkset} from './domain-loader';
import {loadJoinedUndergroundSelection} from './joined-underground-selection';
type Group='river'|'city';
type Selection={registry:CompiledRegistry;visualDependencies:ReadonlyMap<string,readonly VerifiedVisualPin[]>;sourceGridSurfaces:ReadonlyMap<string,SupportSurfaceProvider>};
type Get=(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
const read: Get=async(uri,signal)=>{const r=await fetch(uri,{signal});if(!r.ok)throw Error('isolated native source HTTP '+r.status);return r.arrayBuffer();};
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const check=(v:unknown,m:string)=>{if(!v)throw Error('isolated native aperture '+m);};
const grants=new WeakSet<object>();
type ClientGrant=Readonly<{group:Group;principalId:string;generation:number;candidateOnly:true}>;
/** Call only from the isolated host once its server-owned, same-guest
 * mounted-owner response has been validated. Not a URL/local-storage flag. */
export function isolatedNativeApertureGrant(group:Group,principalId:string,generation:number):ClientGrant{
 check(['river','city'].includes(group)&&/^[a-f0-9]{32}$/.test(principalId)&&Number.isSafeInteger(generation)&&generation>0,'invalid isolated visitor');
 const g=Object.freeze({group,principalId,generation,candidateOnly:true as const});grants.add(g);return g;
}
export async function selectScopedNativeAperture(o:{grant:ClientGrant;original:Selection;signal:AbortSignal;fetchBytes?:Get}){
 const {grant,original,signal}=o,get=o.fetchBytes??read;check(grants.has(grant),'unrecognized guest grant');
 const row=nativeManifest.rows.find(r=>r.group===grant.group)!;
 check(nativeManifest.candidateOnly===true&&nativeManifest.mountAllowed===false&&nativeManifest.entryAllowed===false&&nativeManifest.authority==='none','source review scope');
 const sourcePin=originalDeepAperturePins[grant.group],raw=await verifyOriginalDeepApertureOwner(grant.group,await get(sourcePin.uri+'?v='+sourcePin.sha256,signal));
 check(raw.apertureEnvelopeSha256===row.apertureEnvelopeSha256&&sourcePin.sha256===row.oldSourceSupportSha256,'exact source pin');
 const opened=await get(row.open.uri+'?v='+row.open.sha256,signal);check(opened.byteLength===row.open.bytes&&await sha(opened)===row.open.sha256,'native open V bytes');
 const reviewed=await loadJoinedUndergroundSelection([grant.group],{signal,fetchBytes:get});
 const candidate=reviewed.registry.chunks.find(c=>c.chunkId===raw.ownerChunk)!;
 const old=structuredClone(original.registry);check(old.chunks.length===1&&old.chunks[0]!.domainId===raw.domainId&&candidate?.domainId===raw.domainId,'single native and candidate owner');
 const native=old.chunks[0]!,grid=original.sourceGridSurfaces.get(native.chunkId)!;check(grid?.domainId===raw.domainId,'native old S grid');
 let replaced=0;
 for(const a of native.assets??[])for(const lod of a.visual.lods){
  if(lod.uri!==row.original.uri)continue;
  check(lod.sha256===row.original.sha256&&lod.byteLength===row.original.bytes&&a.revision===row.original.sha256,'original full native V');
  lod.uri=row.open.uri;lod.sha256=row.open.sha256;lod.byteLength=row.open.bytes;a.revision=row.open.sha256;replaced++;
 }
 check(replaced===1,'exact single original V replacement');
 const {rotation:r,translation:t}=raw.oldFrame,s=raw.region;
 const inScope=(east:number,north:number)=>{
  const x=east-t[0],n=north-t[1],a=r[0]![0]!*x+r[1]![0]!*n,b=r[0]![1]!*x+r[1]![1]!*n;
  return a>=s.min[0]-1e-7&&a<=s.max[0]+1e-7&&b>=s.min[1]-1e-7&&b<=s.max[1]+1e-7;
 };
 // Retire old S only in exact surveyed source scope. Preserve original
 // water/floor/clearance callbacks bit-for-bit outside the source region.
 const masked:SupportSurfaceProvider={
  ...grid,sample:(e,n)=>inScope(e,n)?null:grid.sample(e,n),
  walkSupport:q=>inScope(q.east,q.north)?undefined:grid.walkSupport?.(q),
  blocksBody:q=>!inScope(q.east,q.north)&&grid.blocksBody?.(q)===true,
 };
 const companion=createOriginalDeepApertureOwner(raw,native.chunkId,'open-review');
 const ids=candidate.assetIds??[],assets=Object.fromEntries(ids.map(id=>[id,reviewed.registry.sharedAssets![id]!]));
 const visual=new Map(original.visualDependencies);visual.delete(row.original.uri);visual.set(row.open.uri,[{...row.open,kind:'V'}]);
 for(const asset of Object.values(assets))for(const lod of asset.visual.lods){
  const p=reviewed.visualDependencies.get(lod.uri);check(p?.length,'candidate V closure');visual.set(lod.uri,p!);
 }
 const registry:CompiledRegistry={...old,chunks:[native,candidate],sharedAssets:assets,sharedAssetDigests:Object.fromEntries(ids.map(id=>[id,reviewed.registry.sharedAssetDigests![id]!]))};
 const selection={registry,visualDependencies:visual,sourceGridSurfaces:new Map([[native.chunkId,masked]])};
 const route=reviewed.oldSources[0]!.worldRoute;
 function routeDistance(e:number,n:number){
  let best=Infinity;
  for(let i=1;i<route.length;i++){
   const a=route[i-1]!,b=route[i]!,dx=b[0]-a[0],dn=b[1]-a[1],l=dx*dx+dn*dn;
   if(l){const k=Math.max(0,Math.min(1,((e-a[0])*dx+(n-a[1])*dn)/l));best=Math.min(best,Math.hypot(e-a[0]-dx*k,n-a[1]-dn*k));}
  }
  return best;
 }
 const bounds=candidate.bounds,fence:SupportSurfaceProvider={
  id:'isolated-native-c-fence:'+grant.group,domainId:raw.domainId,chunkId:candidate.chunkId,obstacleOnly:true,sourceResource:'inline',
  bounds:{west:bounds.min[0],east:bounds.max[0],south:bounds.min[1],north:bounds.max[1],bottomH:bounds.min[2],topH:bounds.max[2]},
  sample:()=>null,
  blocksBody(q){
   if(q.east<bounds.min[0]||q.east>bounds.max[0]||q.north<bounds.min[1]||q.north>bounds.max[1])return false;
   // Never interfere with already existing original public route outside
   // the exact replacement aperture scope.
   if(!inScope(q.east,q.north)&&grid.sample(q.east,q.north))return false;
   return routeDistance(q.east,q.north)>.45;
  }
 };
 return Object.freeze({grant,raw,selection,nativeChunk:native.chunkId,candidateChunk:candidate.chunkId,originalV:row.original,openV:row.open,masked,inScope,companion,fence,sourcePin,route,authority:'none' as const});
}
type Prepared=Awaited<ReturnType<typeof selectScopedNativeAperture>>;
/** Stage both native and candidate V/S in one loader workset, no duplicate
 * local companion V. Actual support and source fence lease only after both
 * exact native/candidate chunks are mounted. Host must keep avatar blocked
 * until readback and same-guest server receipt; on retirement reload closed
 * old selection only after server durable-drain acknowledgement. */
export async function mountScopedNativeAperture(o:{app:Application;loader:DomainLoader;support:SupportIndex;containers:ContainerRegistry;prepared:Prepared;signal:AbortSignal;retirementAllowed:()=>boolean}){
 const p=o.prepared,ids=[p.nativeChunk,p.candidateChunk],loader=o.loader;
 check(!loader.report().chunks.some(c=>ids.includes(c.chunkId)),'requires fresh pre-index owner, never overlays a live original');
 loader.indexVerifiedSelection(p.selection);
 const budget=loader.reserveScopedSupport(p.candidateChunk,p.sourcePin);
 let workset:PreparedWorkset|undefined,sourceOff:(()=>void)|undefined,fenceOff:(()=>void)|undefined,unbind:(()=>void)|undefined,untrack:(()=>void)|undefined,released=false;
 function release(){
  if(released)return;released=true;unbind?.();untrack?.();fenceOff?.();sourceOff?.();budget.release();workset?.release();
 }
 try{
  untrack=loader.trackScopedCompanion(p.candidateChunk,release);
  workset=await loader.stageWorkset(ids,o.signal);
  check(workset.ready(),'actual owner V/S mount');
  unbind=loader.bindScopedCompanionWorkset(p.candidateChunk,workset,release);
  sourceOff=p.companion.lease(o.support);fenceOff=o.support.registerSurface(p.fence);
  const probe=(x:readonly number[])=>{
   const foot={domainId:p.raw.domainId,east:x[0]!,north:x[1]!,height:x[2]!};
   return !!o.support.query({...foot,heightH:foot.height+.035,maxDrop:.075})&&!o.support.bodyBlocked({...foot,standH:foot.height,bodyHeight:1.8,radius:.27});
  };
  check(probe(p.raw.oldSafeFoot)&&probe(p.raw.boundary),'mounted original/candidate seam S readback');
  const ready=()=>!released&&workset?.ready()===true&&!!sourceOff&&!!fenceOff&&probe(p.raw.oldSafeFoot)&&probe(p.raw.boundary);
  return Object.freeze({ready,diagnostic:()=>({ready:ready(),ids,originalVRetained:false,duplicateCompanionV:false,originalScopeOutsideProtected:true}),retire:()=>{if(!o.retirementAllowed())return false;release();return true;},authority:'none' as const});
 }catch(e){release();throw e;}
}
