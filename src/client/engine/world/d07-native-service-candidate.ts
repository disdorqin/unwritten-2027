/** Exact service selection on the SAME lower-ring support owner. */
import type {loadOriginalWeiyangRooms} from './original-weiyang-rooms';
import {originalWeiyangRingChunk} from './original-weiyang-ring';
import {d07ServiceRegion,d07ServiceRouteFloor,d07ServiceRouteBodyBlocked,d07ServiceLeafTransform,type D07ServiceVerified} from '../../../shared/world-v4/space/d07-service-route-support';
import {readD07ServicePacket,serviceLeafIds,type D07ServicePacket} from '../../../shared/world-v4/space/d07-service-wire';
import {enToRender,quatToRender} from '../../../shared/world-v4/coordinates';
type Selection=Awaited<ReturnType<typeof loadOriginalWeiyangRooms>>;
export function d07NativeServiceCandidate(base:Selection,v:D07ServiceVerified,readStep:(id:string)=>number,fullPortSpine=false):Selection{
 const registry=structuredClone(base.registry),visualDependencies=new Map(base.visualDependencies),sourceGridSurfaces=new Map(base.sourceGridSurfaces);
 const id=originalWeiyangRingChunk('lower'),chunk=registry.chunks.find(c=>c.chunkId===id),old=sourceGridSurfaces.get(id);
 if(!chunk||!chunk.assets||!old||!chunk.instances.some(i=>i.instanceId==='df2-joint-left'))throw Error('D07 service requires exact canonical selection');
 for(const row of v.rows){
  const pin=row.visual,uri=pin.uri;if(!uri||!v.visualDependencies.has(uri))throw Error('service visual pin missing');
  const assetId='d07-service:'+row.assetId;
  const dynamic=serviceLeafIds.some(x=>x===row.instanceId);
  // A visual asset reused for fixed and movable rows uses separate roots.
  const key=assetId+(dynamic?':leaf':':fixed');
  if(!chunk.assets.some(a=>a.assetId===key)){
   chunk.assets.push({assetId:key,kind:dynamic?'dynamic-interactive':'fixed-static',revision:pin.sha256,visual:{materialFamily:'original-weiyang-service',lods:[{level:0,uri,byteLength:pin.bytes,sha256:pin.sha256}]},collision:{uri:'unresolved://d07-service-source-grid',supportRequired:false}});
  }
  if(chunk.instances.some(a=>a.instanceId===row.instanceId))throw Error('service duplicate instance');
  chunk.instances.push({assetId:key,instanceId:row.instanceId,domainId:chunk.domainId,chunkId:id,transform:{position:[...row.transform.position],rotation:[...row.transform.rotation],scale:[...row.transform.scale]}});
  visualDependencies.set(uri,v.visualDependencies.get(uri)!.map(p=>({uri:p.uri!,bytes:p.bytes,sha256:p.sha256})));
 }
 chunk.bounds.max[1]=425;chunk.bounds.max[0]=Math.max(chunk.bounds.max[0],fullPortSpine?311:273);if(fullPortSpine)chunk.bounds.min[0]=Math.min(chunk.bounds.min[0],201);
 sourceGridSurfaces.set(id,{...old,bounds:{...old.bounds,north:425,east:Math.max(old.bounds.east,fullPortSpine?311:273),west:Math.min(old.bounds.west,fullPortSpine?201:old.bounds.west)},
  sample:(e,n)=>{const h=d07ServiceRegion({east:e,north:n,height:-6},fullPortSpine)?d07ServiceRouteFloor(v,e,n,-6,.04,.28):undefined;return h===undefined?old.sample(e,n):h===null?null:{heightH:h,normal:[0,0,1]};},
  walkSupport:q=>d07ServiceRegion({east:q.east,north:q.north,height:q.standH},fullPortSpine)?d07ServiceRouteFloor(v,q.east,q.north,q.standH,q.maxStep,Math.max(.28,q.radius)):q.north>old.bounds.north?undefined:old.walkSupport?.(q),
  blocksBody:q=>d07ServiceRegion({east:q.east,north:q.north,height:q.standH},fullPortSpine)?d07ServiceRouteBodyBlocked(v,readStep,{east:q.east,north:q.north,height:q.standH,radius:Math.max(.28,q.radius),bodyHeight:Math.max(1.8,q.bodyHeight)}):!!old.blocksBody?.(q),
 });
 return {...base,registry,visualDependencies,sourceGridSurfaces};
}
type Root={setLocalPosition(x:number,y:number,z:number):unknown;setLocalRotation(x:number,y:number,z:number,w:number):unknown};
export function createD07ServicePresentation(v:D07ServiceVerified,find:(id:string)=>Root|undefined,domainRevision:number){
 let packet:D07ServicePacket|undefined,roots:Root[]|undefined;
 const current=()=>!!roots&&serviceLeafIds.every((id,i)=>find(id)===roots![i]);
 const apply=(p:Readonly<Record<string,number>>,rs:Root[])=>{
  for(let i=0;i<serviceLeafIds.length;i++){const id=serviceLeafIds[i]!,t=d07ServiceLeafTransform(v,id,p[id]??0),r=rs[i];if(!t||!r)throw Error('service leaf unavailable');r.setLocalPosition(...enToRender([...t.position]));r.setLocalRotation(...quatToRender([...t.rotation]));}
 };
 return {step:(id:string)=>current()?packet?.steps[id]??0:0,revision:()=>packet?.revision??-1,
  applyWire(raw:unknown){
   const p=readD07ServicePacket(raw);if(!p||p.domainRevision!==domainRevision||packet&&p.revision<packet.revision)return false;
   const rs=serviceLeafIds.map(find);if(rs.some(x=>!x))return false;const next=rs as Root[];
   if(packet&&p.revision===packet.revision&&serviceLeafIds.some(id=>p.steps[id]!==packet!.steps[id]))return false;
   if(packet&&p.revision===packet.revision&&current())return true;
   try{apply(p.steps,next);}catch{try{apply(current()?packet?.steps??{}:{},next);}catch{}return false;}
   packet=p;roots=next;return true;
  }};
}
