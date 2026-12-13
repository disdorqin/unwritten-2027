import {originalWeiyangRingSelection} from './original-weiyang-ring';
import {originalWeiyangRoomsPin,parseOriginalWeiyangRooms} from '../../../shared/original-weiyang-rooms-manifest';
import {staticRoomSupports,staticRoomFloor,staticRoomLocal} from '../../../shared/weiyang-static-room-support';
import type {ElevatorPacket} from '../../../shared/goal-b-elevator-wire';
import {weiyangOpenCarWalk} from '../../../shared/weiyang-elevator-presentation';

/** Extend the existing ring owner; no second competing support lease, no
 * transfer/admission grant. The full deck is staged as one V/S transaction. */
export async function loadOriginalWeiyangRooms(options:{signal?:AbortSignal;fetchBytes?:(url:string)=>Promise<ArrayBuffer>;readElevator?:()=>ElevatorPacket|undefined}={}){
 const pin=originalWeiyangRoomsPin,url=pin.uri+'?v='+pin.sha256;
 const bytes=options.fetchBytes?await options.fetchBytes(url):await fetch(url,{signal:options.signal}).then(r=>{if(!r.ok)throw Error('Weiyang rooms HTTP '+r.status);return r.arrayBuffer()});
 options.signal?.throwIfAborted();
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==pin.bytes||sha!==pin.sha256)throw Error('Weiyang rooms manifest pin mismatch');
 const manifest=parseOriginalWeiyangRooms(new Uint8Array(bytes)),selection=originalWeiyangRingSelection();
 for(const chunk of selection.registry.chunks){
  const base=selection.sourceGridSurfaces.get(chunk.chunkId)!,h=base.bounds.bottomH+.01;
  const rooms=manifest.rooms.filter(r=>Math.abs(r.height-h)<1e-6),assets=manifest.assets.filter(a=>Math.abs(a.height-h)<1e-6);
  for(const a of assets){
   const assetId='original-weiyang-room-'+a.id;
   selection.visualDependencies.set(a.uri,[{uri:a.uri,bytes:a.bytes,sha256:a.sha256}]);
   chunk.assets!.push({assetId,kind:'fixed-static',revision:a.sha256,visual:{materialFamily:'original-weiyang-room',lods:[{level:0,uri:a.uri,sha256:a.sha256,byteLength:a.bytes}]},collision:{uri:'unresolved://original-weiyang-deck-support',supportRequired:false}});
   chunk.instances.push({instanceId:assetId+'.instance',assetId,domainId:chunk.domainId,chunkId:chunk.chunkId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}});
   for(let i=0;i<3;i++){chunk.bounds.min[i]=Math.min(chunk.bounds.min[i],a.bounds.min[i]);chunk.bounds.max[i]=Math.max(chunk.bounds.max[i],a.bounds.max[i]);}
  }
  const legal=(east:number,north:number,radius:number)=>rooms.some(r=>staticRoomSupports(r,east,north,Math.max(.28,radius)));
  const openCar=(east:number,north:number,radius:number)=>weiyangOpenCarWalk(options.readElevator?.(),h,east,north,Math.max(.28,radius));
  const ringLegal=(east:number,north:number,radius:number)=>base.walkSupport!({east,north,radius,standH:h,maxStep:.01})===h||openCar(east,north,radius);
  selection.sourceGridSurfaces.set(chunk.chunkId,{...base,sourceResource:pin,bounds:{...base.bounds,west:chunk.bounds.min[0],east:chunk.bounds.max[0],south:chunk.bounds.min[1],north:chunk.bounds.max[1]},
   sample:(e,n)=>base.sample(e,n)??(legal(e,n,.28)||openCar(e,n,.28)?{heightH:h,normal:[0,0,1]}:null),
   walkSupport:q=>Math.abs(q.standH-h)>q.maxStep?undefined:(ringLegal(q.east,q.north,q.radius)||legal(q.east,q.north,q.radius)?h:null),
   blocksBody:q=>Math.abs(q.standH-h)<.05&&!ringLegal(q.east,q.north,q.radius)&&rooms.some(r=>{const p=staticRoomLocal(r,q.east,q.north);return staticRoomFloor(r,p.x,p.v)})&&!legal(q.east,q.north,q.radius)
  });
 }
 return {...selection,manifest};
}
