import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {loadOriginalFrontRidgeConnector} from './original-front-ridge-connector';
import {certifyOriginalRidgeGroundStep} from '../physics/legacy-front-ridge';
import {originalFixedTerraceFrame,originalRearGateFrame} from './original-fixed-terrace-frame';
import {loadOriginalRearGround} from './original-rear-ground';
import {loadOriginalRearEntry,loadOriginalRearNorthWall} from './original-rear-entry';
import {a31GateFoot,a31GateNorth} from '../../../../tools/voxel-tavern/town-blockout/town-a31-gate-handoff';
import {a31OutdoorMountainNorth} from '../../../../tools/voxel-tavern/town-blockout/town-a31-outdoor-presence';

type Foot={east:number;north:number;height:number};
export const mountainActivation=(domain:string,p:Foot)=>domain==='summit'||domain==='mountain'||domain==='town'&&p.north>=265&&p.east>=250&&p.east<=625;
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
 let busy=false,installed=false,retryAt=0,delay=1000;
 return (now:number)=>{
  if(installed||busy||now<retryAt)return;
  busy=true;
  return load().then(value=>{install(value);installed=true;}).catch(e=>{
   retryAt=performance.now()+delay;delay=Math.min(delay*2,30_000);failed(e);
  }).finally(()=>{busy=false;});
 };
}

export async function loadMountedMountainRoute(options:Parameters<typeof loadOriginalFrontRidgeConnector>[0]={}){
 const [front,...rear]=await Promise.all([loadOriginalFrontRidgeConnector(options),loadOriginalRearGround(options),loadOriginalRearEntry(options),loadOriginalRearNorthWall(options)] as const);
 const pins=new Map<string,readonly VerifiedVisualPin[]>(front.visualDependencies);
 for(const s of rear)for(const [uri,v] of s.visualDependencies)pins.set(uri,v);
 const chunks:CompiledChunk[]=[],surfaces=new Map<string,SupportSurfaceProvider>();
 for(const t of front.manifest.tiles){
  // The same physical tile straddling N650 has one V/S placement per wire domain,
  // never two in the same domain. Original grid itself decides which cells it owns.
  for(const domain of ['town','mountain'] as const){
   if(domain==='town'&&t.scope.south>a31OutdoorMountainNorth||domain==='mountain'&&t.scope.north<a31OutdoorMountainNorth)continue;
   const id='front-r2/'+domain+'/'+t.id,assetId=id+'.terrain',instanceId=id+'.ground';
   const s=front.support.createProvider(id,t.scope);
   surfaces.set(id,{...s,centreFootOnly:true,id:'ridge-s:'+id,domainId:domain,instanceId,sourceResource:Object.freeze({...front.manifest.support}),allowsGroundStep:(a,b)=>certifyOriginalRidgeGroundStep(front.support.sample,a,b)});
   chunks.push({chunkId:id,domainId:domain,bounds:t.bounds,
    assets:[{assetId,kind:'fixed-static',revision:t.lods[0].sha256,visual:{materialFamily:'original-front-ridge',lods:t.lods.map(l=>({...l,byteLength:l.bytes}))},
      collision:{uri:'source-grid://'+id,supportRequired:true}}],
    instances:[{instanceId,assetId,chunkId:id,domainId:domain,transform:t.transform}]});
  }
 }
 for(const frame of [originalFixedTerraceFrame(),originalRearGateFrame()]){
  chunks.push(frame.chunk);surfaces.set(frame.chunk.chunkId,frame.surface);pins.set(frame.pin.uri,[frame.pin]);
 }
 const registry:CompiledRegistry={schemaVersion:1,domainId:'legacy-mountain-route',chunks:[...chunks,...rear.flatMap(s=>s.registry.chunks)],
  sharedAssets:Object.assign({},...rear.map(s=>s.registry.sharedAssets)),sharedAssetDigests:Object.assign({},...rear.map(s=>s.registry.sharedAssetDigests))};
 const ownsFrontAt=(p:Foot)=>{
  const hit=front.support.sample(p.east,p.north);
  return !!hit&&Math.abs(hit.heightH-p.height)<=.45;
 };
 return {registry,surfaces,pins,ownsFrontAt};
}
