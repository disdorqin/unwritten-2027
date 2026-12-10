import type {CompiledChunk,CompiledRegistry} from './domain-loader';
import type {OriginalFirstShaftManifest} from './original-first-shaft';
import {originalFirstShaftSupportPin,originalWellBody,originalWellRim,type OriginalFirstShaftSupport} from '../physics/original-first-shaft';
import {createTriangleSurfaceProvider,type SupportSurfaceProvider} from '../physics/support';
import {firstShaftWinchAnchors,winchAnchorId} from './first-shaft-winch-intake';
import {bindOriginalFirstShaftVisual} from './original-first-shaft';
import type {FirstShaftPresentation} from '../../../shared/underground-trip-presentation';
import type {Entity} from 'playcanvas';

export const firstWinchChunk='original-west-first-shaft-r1';
/** Exact original machinery over the existing west terrain, not a second west ground policy. */
export function originalFirstWinch(manifest:OriginalFirstShaftManifest,s:OriginalFirstShaftSupport){
 const chunkId=firstWinchChunk,domainId='west',shaft=s.geometry.shaft,handle=s.geometry.winch;
 const assets=manifest.assets.filter(a=>a.id!=='pool-rail-wreck');
 const c:CompiledChunk={chunkId,domainId,bounds:{min:[s.scope.west,s.scope.south,shaft.height-2],max:[s.scope.east,s.scope.north,shaft.height+3]},assets:[],instances:[]};
 for(const v of assets){
  const assetId=chunkId+'.'+v.id,instanceId=assetId+'.scene',winch=v.id==='winch';
  c.assets!.push({assetId,kind:winch?'dynamic-interactive':'fixed-static',revision:v.sha256,visual:{materialFamily:'original-first-well',lods:[{level:0,uri:v.uri,sha256:v.sha256,byteLength:v.bytes}]},
   collision:winch?{uri:'source-grid://'+chunkId,supportRequired:false,sha256:originalFirstShaftSupportPin.sha256,byteLength:originalFirstShaftSupportPin.bytes}:{uri:'',supportRequired:false},
   ...(winch?{anchors:[{id:winchAnchorId,position:[handle.east,handle.north,handle.height]}]}:{})});
  c.instances.push({instanceId,assetId,chunkId,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}});
 }
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[c]},anchors=firstShaftWinchAnchors(registry);
 if(anchors.length!==1||assets.length!==3)throw Error('incomplete original well fixture selection');
 const cover=createTriangleSurfaceProvider({id:'original-well-cover:'+chunkId,domainId,...s.cover});
 let closed:boolean|undefined;
 const surface:SupportSurfaceProvider={...cover,chunkId,instanceId:anchors[0]!.instanceId,sourceResource:originalFirstShaftSupportPin,
  bounds:{...cover.bounds,...s.scope,bottomH:shaft.height-2,topH:shaft.height+3},
  sample:(e,n)=>closed===true?cover.sample(e,n):null,
  blocksBody:q=>originalWellBody(s,q.east,q.north,q.standH,q.radius,q.bodyHeight)};
 let bound:ReturnType<typeof bindOriginalFirstShaftVisual>|undefined,lastRoots:readonly Entity[]|undefined,live=false;
 // Use mounted semantic root identity, not a whole-scene search each frame; bind once per V tier.
 function present(roots:readonly Entity[]|undefined,state:(FirstShaftPresentation&{now:number})|undefined){
  if(roots!==lastRoots){lastRoots=roots;bound=undefined;closed=undefined;live=false;
   if(roots?.length)bound=bindOriginalFirstShaftVisual({findByName:name=>{
    for(const root of roots){const e=root.findByName(name);if(e)return e;}
    return null;
   }},manifest.geometry);
  }
  live=false;
  if(!bound)return;
  if(!state){closed=undefined;bound.cover.enabled=false;bound.root.enabled=false;return;}
  bound.updateAccepted(state,state.now);closed=!state.coverOpen;live=true;
 }
 return {registry,anchors,visualDependencies:new Map(assets.map(v=>[v.uri,[v]])),sourceGridSurfaces:new Map([[chunkId,surface]]),
  rim:(from:Pick<typeof shaft,"east"|"north"|"height">,to:{east:number;north:number})=>originalWellRim(shaft,from,{...to,height:from.height},closed!==true),
  present,live:()=>live};
}
