import {mineWinchArt,type MineGateStage} from '../../../shared/original-crystal-winch';
import {originalCrystalMineGatePin} from '../../../shared/original-crystal-pins';
import {originalMineFrontier} from '../physics/original-mine-frontier';
import {snowSiteVisual} from '../../../shared/original-mine-encounter-pins';
import {waterlineSupport,waterlineVisual} from '../../../shared/original-workface-pins';
import type {VerifiedVisualPin} from "../assets/verified-texture-pool";
import {loadWorkfaceProps,workfaceVisual} from './original-workface-props';
import {loadOriginalCampRecovery} from './original-mine-camp-recovery';
import {appendReturnCage} from './original-upper-tile';
import {verifyOriginalReturnShaftManifest,originalReturnShaftManifestPin} from './original-return-shaft';
import {createOriginalReturnRoom,originalReturnRoomPin,verifyOriginalReturnRoom} from '../physics/original-return-room';
import {createOriginalMineReturnLink} from '../physics/original-mine-return-link';
import {firstFallBed} from './first-fall-landing';
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';

const policy={uri:'/models/world-v4/legacy/original-return-r1/room-policy.json',...originalReturnRoomPin};
export const lowerReturnChunks=['original-lower-return-mine-cut','original-lower-return-receiving-room'] as const;
/** Only the old rock and room in an otherwise empty mine, never an outdoor overlay,
 * a substitute floor at the waterline, or a transport authorization. */
export async function loadOriginalLowerReturn(signal:AbortSignal,bed:SupportSurfaceProvider,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('lower return HTTP '+r.status);return r.arrayBuffer()},crystalStage?:()=>MineGateStage|undefined){
 const read=(p:{uri:string;sha256:string})=>get(p.uri+'?v='+p.sha256,signal);
 const [m,p]=await Promise.all([read(originalReturnShaftManifestPin).then(verifyOriginalReturnShaftManifest),read(policy).then(verifyOriginalReturnRoom)]);signal.throwIfAborted();
 if(bed.id!=='original-first-bed:original-first-fall-bed-r1'||bed.domainId!==firstFallBed.domainId)throw Error('missing original bed owner');
 const props=await loadWorkfaceProps(read);signal.throwIfAborted();
 const raw=await read(waterlineSupport),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
 if(raw.byteLength!==waterlineSupport.bytes||sha!==waterlineSupport.sha256)throw Error('paired original waterline sidecar');
 const late=JSON.parse(new TextDecoder().decode(raw));
 if(late.authority!=='none'||late.schemaVersion!==1||late.visual.sha256!==waterlineVisual.sha256||late.visual.bytes!==waterlineVisual.bytes)throw Error('late mine V/S pair mismatch');
 const g=late.grid,scope=(x:number,z:number)=>{const col=Math.floor((x-g.x0)/g.step),row=g.rows[Math.floor((z-g.z0)/g.step)];
   if(!row||col<0||col>=g.nx)return false;for(let i=0;i<row.length;i+=2)if(col>=row[i]&&col<=row[i+1])return true;return false;};
 const domainId=firstFallBed.domainId,link=createOriginalMineReturnLink(p,lowerReturnChunks[0],props,scope,originalMineFrontier(m.assets.find(a=>a.id==='mine-cut')?.sha256),crystalStage),room=createOriginalReturnRoom(p);
 const land=room.provider(lowerReturnChunks[1]),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]};
 const gateVisual=crystalStage?originalCrystalMineGatePin:mineWinchArt;
 const assets=['mine-cut','receiving-room'].map(id=>{const v=m.assets.find(a=>a.id===id);if(!v)throw Error('missing original '+id);return v;});
 for(let i=0;i<2;i++){
  const chunkId=lowerReturnChunks[i]!,v=assets[i]!,assetId=chunkId+'.asset',instanceId=chunkId+'.scene',origin=i===0?link.provider:land;
  // The lower-return link begins on the original bed. The dedicated first-fall
  // owner must remain its only provider through the exact protected landing.
  const bedCore=(e:number,n:number)=>!!bed.sample(e,n);
  const surface:SupportSurfaceProvider={...origin,sourceResource:policy,instanceId,
   ...(i===0?{sample:(e:number,n:number)=>bedCore(e,n)?null:origin.sample(e,n),walkSupport:(q:Parameters<NonNullable<SupportSurfaceProvider['walkSupport']>>[0])=>bedCore(q.east,q.north)?undefined:origin.walkSupport!(q)}:{})};
  const b=surface.bounds;
  const c:CompiledChunk={chunkId,domainId,bounds:{min:[b.west,b.south,b.bottomH-.2],max:[b.east,b.north,b.topH+2]},assets:[{assetId,kind:'fixed-static',revision:v.sha256,visual:{materialFamily:'original-lower-mine',lods:[{level:0,uri:v.uri,sha256:v.sha256,byteLength:v.bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],instances:[{instanceId,assetId,chunkId,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]};
  if(i===1){const extra:NonNullable<CompiledRegistry['sharedAssets']>={};const cage=appendReturnCage(c,m,extra);c.assets!.push(...Object.values(extra));assets.push(cage);}
  if(i===0){
   const propsId='original-first-mine-workface-props';
   c.assets!.push({assetId:propsId,kind:'fixed-static',revision:workfaceVisual.sha256,visual:{materialFamily:'original-mine-props',lods:[{level:0,uri:workfaceVisual.uri,sha256:workfaceVisual.sha256,byteLength:workfaceVisual.bytes}]},collision:{uri:'',supportRequired:false}});
   c.instances.push({instanceId:propsId+'.scene',assetId:propsId,chunkId,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}});
   for(const [lateId,visual] of [['original-mine-waterline-props',waterlineVisual],['original-mine-snow-sources',snowSiteVisual],['original-crystal-gate-winch',gateVisual]] as const){
   c.assets!.push({assetId:lateId,kind:'fixed-static',revision:visual.sha256,visual:{materialFamily:'original-mine-props',lods:[{level:0,uri:visual.uri,sha256:visual.sha256,byteLength:visual.bytes}]},collision:{uri:'',supportRequired:false}});
   c.instances.push({instanceId:lateId+'.scene',assetId:lateId,chunkId,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}});
   }
  }
  registry.chunks.push(c);sourceGridSurfaces.set(chunkId,surface);
 }
 const camp=await loadOriginalCampRecovery(p,read);signal.throwIfAborted();
 registry.chunks.push(...camp.registry.chunks);
 for(const [id,s] of camp.sourceGridSurfaces)sourceGridSurfaces.set(id,s);
 return {registry,sourceGridSurfaces,visualDependencies:new Map([...assets.map(a=>[a.uri,[a]] as [string,VerifiedVisualPin[]]),...camp.visualDependencies,[workfaceVisual.uri,[workfaceVisual]],[waterlineVisual.uri,[waterlineVisual]],[snowSiteVisual.uri,[snowSiteVisual]],[gateVisual.uri,[gateVisual]]]),waypoints:link.waypoints,camp};
}
