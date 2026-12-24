import dock from './original-front-base-dock-pin.json';
import type {Bounds,Vec3} from '../../../shared/world-v4/schema';
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {loadOriginalFrontRidgeConnector} from './original-front-ridge-connector';
import {certifyOriginalRidgeGroundStep} from '../physics/legacy-front-ridge';
import {LEGACY_TOWN_TERRAIN_SOURCES} from '../physics/legacy-town-terrain';
import {originalFixedTerraceFrame,originalRearGateFrame} from './original-fixed-terrace-frame';
import {loadOriginalRearGround} from './original-rear-ground';
import {loadCandidateRegistry} from './candidate-registry';
export const ORIGINAL_RAILWAY_HALL_PIN=Object.freeze({selectionId:'original-railway-hall-r1',envelopeUri:'/models/world-v4/legacy/original-railway-hall-r1/envelope.json',envelopeSha256:'5515030c98a12a7a3dcc0bba3a21bdef3801a9665f7e48470362ddb76d43ec0d'});
import {loadOriginalRearEntry,loadOriginalRearNorthWall} from './original-rear-entry';
import {a31GateFoot,a31GateNorth} from '../../../../tools/voxel-tavern/town-blockout/town-a31-gate-handoff';
import {a31OutdoorMountainNorth} from '../../../../tools/voxel-tavern/town-blockout/town-a31-outdoor-presence';

/** The original H140 middle platform is on the town side of the authoritative
 * front-line boundary. Rebind the single pinned V/S owner, not a duplicate
 * scene and not the old preview's broad procedural support. */
export function rebindOriginalMiddleStation(registry:CompiledRegistry):CompiledRegistry{
 const id='uw.mountain.north-ridge.middle-station.01';
 const pin='cb5038b245d0931e16c18a3da4c1191a2fc75df6701088349296896182d7578f';
 if(registry.sharedAssets?.[id]?.visual.lods[0]?.sha256!==pin)return registry;
 const chunks=registry.chunks.map(c=>{
  if(c.chunkId!=='north-ridge'||c.domainId!=='mountain'||c.bounds.max[1]>=a31OutdoorMountainNorth||
     c.instances.length!==1||c.instances[0]!.assetId!==id||c.instances[0]!.domainId!=='mountain')return c;
  return {...c,domainId:'town',instances:[{...c.instances[0]!,domainId:'town'}]};
 });
 return {...registry,chunks};
}

/** Surveyed from the installed original frontRepair.anchors, not the old proposed sites. */
export const originalFrontRepairAnchors=Object.freeze({
 brake:{east:525.65,north:326.6},cableWheel:{east:481.7,north:424.5},
 weightTower:{east:437.85,north:523.2},weightFrame:{east:440.6,north:514.9},
});
type Foot={east:number;north:number;height:number};
export const originalFrontDockRestoreOwner=dock.assetId;
/** The signed H26 dock seam overlaps a lower canonical hillside. A saved
 * foot in this exact authored footprint must not start gravity on a ridge-
 * only provisional frame before the matching dock lease is resident. */
export function originalFrontDockRestoreNeedsOwner(domain:string,p:{east:number;north:number;height?:number}){
 const {min,max}=dock.bounds;
 return domain==='town'&&p.height!==undefined&&Math.abs(p.height-dock.origin[2]!)<=.035&&
  p.east>=min[0]!&&p.east<=max[0]!&&p.north>=min[1]!&&p.north<=max[1]!;
}
// Include the western grid cell of the middle-station detour on a cold resume (E249.5).
export const mountainActivation=(domain:string,p:Foot)=>domain==='summit'||domain==='mountain'||domain==='town'&&p.north>=265&&p.east>=249&&p.east<=625;
/** Clip only a requested grounded step that crosses an original domain plane.
 * No position injection: the ordinary walk controller still tests body, ground
 * and step at the shortened point; the server must accept that very foot. */
export function mountainCrossing(domain:string,from:Foot,to:{east:number;north:number}){
 const dn=to.north-from.north;
 if(!dn)return;
 const front=domain==='town'&&dn>0||domain==='mountain'&&dn<0;
 const rear=domain==='mountain'&&dn>0||domain==='summit'&&dn<0;
 if(!front&&!rear)return;
 const plane=front?a31OutdoorMountainNorth:a31GateNorth,t=(plane-from.north)/dn;
 if(t<0||t>1)return;
 const p={east:from.east+(to.east-from.east)*t,north:plane,height:from.height};
 if(rear&&!a31GateFoot(p))return;
 return {point:p,target:front?(domain==='town'?'mountain':'town'):(domain==='summit'?'mountain':'summit')};
}

/** One in-flight intake per host. A temporary fetch failure may retry while the
 * player is still nearby, but never on every frame or after successful indexing. */
export function mountainIntakeGate<T>(load:()=>Promise<T>,install:(value:T)=>void,failed:(e:unknown)=>void){
 let pending:Promise<void>|undefined,installed=false,retryAt=0,delay=1000;
 return (now:number)=>{
  // A transfer preparation must await the same fetch already started by the
  // proximity prefetch, rather than falsely observing an empty target.
  if(pending)return pending;
  if(installed||now<retryAt)return;
  pending=Promise.resolve().then(load).then(value=>{install(value);installed=true;}).catch(e=>{
   retryAt=performance.now()+delay;delay=Math.min(delay*2,30_000);failed(e);
  }).finally(()=>{pending=undefined;});
  return pending;
 };
}

export async function loadMountedFrontRidge(options:Parameters<typeof loadOriginalFrontRidgeConnector>[0]={}){
 const front=await loadOriginalFrontRidgeConnector(options);
 const chunks:CompiledChunk[]=[],surfaces=new Map<string,SupportSurfaceProvider>();
 for(const t of front.manifest.tiles){
  // The same physical tile straddling N650 has one V/S placement per wire domain,
  // never two in the same domain. Original grid itself decides which cells it owns.
  for(const domain of ['town','mountain'] as const){
   if(domain==='town'&&t.scope.south>a31OutdoorMountainNorth||domain==='mountain'&&t.scope.north<a31OutdoorMountainNorth)continue;
   const id='front-r2/'+domain+'/'+t.id,assetId=id+'.terrain',instanceId=id+'.ground';
   const s=front.support.createProvider(id,t.scope);
   surfaces.set(id,{...s,centreFootOnly:true,id:'ridge-s:'+id,domainId:domain,instanceId,sourceResource:Object.freeze({...front.manifest.support}),
    // The independently captured 4m town terrain proxies (including b3x
    // floor:4859 at E507/N533) are not authored decks. The exact 1m ridge
    // claims them only where this mounted provider has a valid source cell.
    // SupportIndex still keeps every non-walkable collider and unrelated floor.
    ...(domain==='town'?{replacesSourceCanonicalIds:LEGACY_TOWN_TERRAIN_SOURCES}:{}),
    allowsGroundStep:(a,b)=>certifyOriginalRidgeGroundStep(front.support.sample,a,b)});
   chunks.push({chunkId:id,domainId:domain,bounds:t.bounds,
    assets:[{assetId,kind:'fixed-static',revision:t.lods[0].sha256,visual:{materialFamily:'original-front-ridge',lods:t.lods.map(l=>({...l,byteLength:l.bytes}))},
      collision:{uri:'source-grid://'+id,supportRequired:true}}],
    instances:[{instanceId,assetId,chunkId:id,domainId:domain,transform:t.transform}]});
  }
 }
 const registry:CompiledRegistry={schemaVersion:1,domainId:'legacy-mountain-front-ridge',chunks};
 const ownsFrontAt=(p:Foot)=>{
  const hit=front.support.sample(p.east,p.north);
  return !!hit&&Math.abs(hit.heightH-p.height)<=.45;
 };
 const townRidgeOwners=front.manifest.tiles.filter(t=>t.scope.south<=a31OutdoorMountainNorth).map(t=>({id:'front-r2/town/'+t.id,scope:t.scope,maxHeight:t.bounds.max[2]}));
 // A confirmed rider near the original domain seam may retain a bounded adjacent visual set.
 // This selects existing V only; the domain loader's normal authority still owns all support.
 const scenicNeighbors=(domain:string,foot:Foot)=>{
  const other=domain==='town'?'mountain':domain==='mountain'?'town':undefined;
  if(!other||![foot.east,foot.north,foot.height].every(Number.isFinite)||Math.abs(foot.north-a31OutdoorMountainNorth)>64)return [];
  return chunks.filter(c=>c.domainId===other).map(c=>{
   const e=Math.max(c.bounds.min[0]-foot.east,0,foot.east-c.bounds.max[0]);
   const n=Math.max(c.bounds.min[1]-foot.north,0,foot.north-c.bounds.max[1]);
   return {c,d:Math.hypot(e,n)};
  }).filter(v=>v.d<=96).sort((a,b)=>a.d-b.d||a.c.chunkId.localeCompare(b.c.chunkId)).slice(0,3)
   .map(({c})=>({domainId:other,chunkId:c.chunkId,foot}));
 };
 return {registry,surfaces,pins:front.visualDependencies,ownsFrontAt,ownsRidgeCell:front.support.ownsCell,townRidgeOwners,scenicNeighbors};
}

// Near-route admission still owns the hall, terrace, rear route and travel.
// A host that has indexed the exact front selection passes it back so no V/S
// publication is repeated; callers without one get the same combined closure.
export async function loadMountedMountainRoute(options:Parameters<typeof loadOriginalFrontRidgeConnector>[0]={},indexedFront?:Awaited<ReturnType<typeof loadMountedFrontRidge>>){
 const [front,hall,...rear]=await Promise.all([indexedFront??loadMountedFrontRidge(options),loadCandidateRegistry(ORIGINAL_RAILWAY_HALL_PIN,options),loadOriginalRearGround(options),loadOriginalRearEntry(options),loadOriginalRearNorthWall(options)] as const);
 const pins=new Map<string,readonly VerifiedVisualPin[]>(indexedFront?[]:front.pins);
 for(const p of hall.envelope.resources)if(p.kind==='V')pins.set(p.uri,[Object.freeze({...p})]);
 for(const s of rear)for(const [uri,v] of s.visualDependencies)pins.set(uri,v);
 const chunks:CompiledChunk[]=indexedFront?[]:front.registry.chunks.slice();
 const surfaces=new Map<string,SupportSurfaceProvider>(indexedFront?[]:front.surfaces);
 for(const frame of [originalFixedTerraceFrame(),originalRearGateFrame()]){
  chunks.push(frame.chunk);surfaces.set(frame.chunk.chunkId,frame.surface);pins.set(frame.pin.uri,[frame.pin]);
 }
 // The original cabin exits onto the deck, not the R2 soil underneath.
 const {assetId,visual,collision}=dock;
 pins.set(visual.uri,[{kind:'V',uri:visual.uri,bytes:visual.byteLength,sha256:visual.sha256}]);
 chunks.push({chunkId:assetId,domainId:'town',bounds:dock.bounds as Bounds,
  assets:[{assetId,kind:'fixed-static',revision:visual.sha256,visual:{materialFamily:assetId,lods:[{level:0,...visual}]},
   collision:{...collision,supportRequired:true}}],
  instances:[{instanceId:assetId+'.i01',assetId,chunkId:assetId,domainId:'town',transform:{position:dock.origin as Vec3,rotation:[0,0,0,1],scale:[1,1,1]}}]});
 const registry:CompiledRegistry={schemaVersion:1,domainId:'legacy-mountain-route',chunks:[...chunks,...hall.registry.chunks,...rear.flatMap(s=>s.registry.chunks)],
  sharedAssets:Object.assign({},hall.registry.sharedAssets,...rear.map(s=>s.registry.sharedAssets)),sharedAssetDigests:Object.assign({},hall.registry.sharedAssetDigests,...rear.map(s=>s.registry.sharedAssetDigests))};
 return {...front,registry,surfaces,pins};
}
