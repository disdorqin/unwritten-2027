/** Exact offline static HLOD group contract. No new physics, permissions,
 * cache or renderer. Source children remain resident for atomic V fallback. */
import type {Entity} from 'playcanvas';
import type {Transform} from '../../../shared/world-v4/schema';
import {decideHlod,screenSpaceError} from './q2/hlod-sse';
export interface HlodGroup {
 id:string;chunkId:string;domainId:string;uri:string;sha256:string;bytes:number;
 dependencyHash:string;transform:Transform;worldErrorM:number;vertexCount:number;
 members:{instanceId:string;assetId:string;sourceSha256:string;transform:Transform}[];
 images:{uri:string;sha256:string;bytes:number}[];
 primitivesBefore:number;primitivesAfter:number;triangles:number;
}
export interface HlodManifest {schemaVersion:1;candidateOnly:true;authority:'none';selectionId:string;registrySha256:string;groups:HlodGroup[]}
export interface HlodView {distance:number;fovY:number;viewportHeight:number;forceChildren?:boolean}
export interface HlodLease {readonly groupId:string;readonly mode:'parent'|'children';update(view:HlodView):'parent'|'children';release():void}
export interface OwnedHlodLease extends HlodLease {members:readonly string[]}
export const validHlodUri=(uri:string)=>/^\/models\/[a-zA-Z0-9_./-]+$/.test(uri)&&!uri.split('/').some(x=>x==='.'||x==='..');
export const validHlodHash=(s:string)=>/^[a-f0-9]{64}$/.test(s);
export async function verifyHlodBytes(uri:string,sha256:string,bytes:number,signal:AbortSignal){
 if(!validHlodUri(uri)||!validHlodHash(sha256)||!Number.isSafeInteger(bytes)||bytes<=0)throw Error('invalid HLOD resource identity');
 const response=await fetch(uri+'?v='+sha256,{signal});
 if(!response.ok)throw Error('HLOD resource HTTP '+response.status);
 const data=await response.arrayBuffer();
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 signal.throwIfAborted();
 if(data.byteLength!==bytes||digest!==sha256)throw Error('HLOD resource integrity mismatch');
}
/** Parent is decoded and explicitly draw-warmed before creating the lease.
 * No frame is rendered between enabling one side and disabling the other. */
export function createHlodLease(group:HlodGroup,parent:Entity,children:readonly Entity[],dispose:()=>void):OwnedHlodLease{
 let mode:'parent'|'children'='children',released=false;
 const set=(next:'parent'|'children')=>{
  if(next===mode)return;
  if(next==='parent'){
   // Reject if an external visibility owner changed a member. Do not
   // override the room/portal or dynamic visibility policy.
   if(children.some(c=>!c.enabled))return;
   parent.enabled=true;for(const c of children)c.enabled=false;
  }else{for(const c of children)c.enabled=true;parent.enabled=false}
  mode=next;
 };
 return {groupId:group.id,members:group.members.map(m=>m.instanceId),get mode(){return mode},
  update(view){
   if(released)return 'children';
   if(view.forceChildren){set('children');return mode}
   const sse=screenSpaceError(group.worldErrorM,view.distance,view.fovY,view.viewportHeight);
   const decision=decideHlod({sse,current:mode,parentReady:true,childrenReady:true});
   if(decision!=='hold')set(decision);
   return mode;
  },
  release(){if(released)return;set('children');released=true;dispose()}
 };
}
