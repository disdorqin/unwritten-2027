import pin from './original-weiyang-rooms-pin.json' with {type:'json'};
import type {WeiyangStaticRoom} from './weiyang-static-room-support.js';
export const originalWeiyangRoomsPin=Object.freeze(pin);
export const originalWeiyangRoomPrefix='/models/world-v4/weiyang/original-rooms-v1/';
export const originalWeiyangRoomHeights:Readonly<Record<string,number>>=Object.freeze({docking:0,bridge:6,broadcast:0,captain:6,reactor:-6,'life-band':0,'upper-west-observatory':6,'lower-west-cargo':-6,'lower-east-maintenance':-6,'expedition-port':0});
export interface OriginalWeiyangRoomAsset {id:string;height:number;uri:string;bytes:number;sha256:string;bounds:{min:[number,number,number];max:[number,number,number]};drawBefore:number;drawAfter:number;triangles:number}
export interface OriginalWeiyangRoomsManifest {schemaVersion:1;domainId:'weiyang-hub';assets:OriginalWeiyangRoomAsset[];rooms:WeiyangStaticRoom[]}
export function parseOriginalWeiyangRooms(bytes:Uint8Array):OriginalWeiyangRoomsManifest{
 const m=JSON.parse(new TextDecoder().decode(bytes)) as OriginalWeiyangRoomsManifest;
 const ids=Object.keys(originalWeiyangRoomHeights);
 if(m.schemaVersion!==1||m.domainId!=='weiyang-hub'||m.assets.length!==ids.length||m.rooms.length!==ids.length)throw Error('Weiyang room manifest identity');
 for(const id of ids){
  const assets=m.assets.filter(a=>a.id===id),rooms=m.rooms.filter(r=>r.id===id),a=assets[0],r=rooms[0];
  if(assets.length!==1||rooms.length!==1||!a||!r||a.height!==originalWeiyangRoomHeights[id]||r.height!==a.height||a.uri!==originalWeiyangRoomPrefix+id+'.glb'||!Number.isSafeInteger(a.bytes)||a.bytes<=0||!/^[a-f0-9]{64}$/.test(a.sha256)||a.bounds.min.length!==3||a.bounds.max.length!==3||!a.bounds.min.every((v,i)=>Number.isFinite(v)&&Number.isFinite(a.bounds.max[i])&&v<=a.bounds.max[i])||![r.east,r.north,r.yaw].every(Number.isFinite)||!['north','z'].includes(r.axis)||!['union16','inset','edges','entrance','expedition-locked'].includes(r.rule)||!r.floor.length||![...r.floor,...r.blocks].every(b=>[b.minX,b.maxX,b.minV,b.maxV].every(Number.isFinite)&&b.minX<=b.maxX&&b.minV<=b.maxV))throw Error('Weiyang room manifest invalid '+id);
 }
 return m;
}
