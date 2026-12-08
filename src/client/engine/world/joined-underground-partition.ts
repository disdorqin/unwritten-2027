/** Selection-specific spatial metadata derived from immutable closed v3,
 * reviewed replacement links and the actual selected connector S sidecars.
 * Never maps an old-source frontier to a fictitious registered old room. */
import {loadCandidatePartition} from './candidate-registry';
import type {loadJoinedUndergroundSelection} from './joined-underground-selection';
import type {PartitionManifest,PartitionRoom,PartitionPortal} from './world-partition';
import type {Vec3} from '../../../shared/world-v4/schema';
type Selection=Awaited<ReturnType<typeof loadJoinedUndergroundSelection>>;
type FetchBytes=(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
const pin={uri:'/models/world-v4/underground/runtime/c-full-closed-r2.partition-v3.json',sha256:'640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35'};
const hash=async(b:ArrayBuffer|Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const vec=(p:readonly number[])=>p as Vec3;
const dot=(a:readonly number[],b:readonly number[])=>a.reduce((n,x,i)=>n+x*b[i],0);
const contains=(r:PartitionRoom,p:readonly number[])=>r.axes.every((axis,i)=>{const v=dot(axis,p.map((x,k)=>x-r.origin[k]));return v>=-1e-5&&v<=r.size[i]+1e-5});
const endpoint=(r:PartitionRoom)=>({roomId:r.id,chunkId:r.chunkId,domainId:r.domainId});
async function fetchBytes(uri:string,signal?:AbortSignal){const r=await fetch(uri,{signal});if(!r.ok)throw Error('joined partition HTTP '+r.status);return r.arrayBuffer()}
export async function loadJoinedUndergroundPartition(selection:Selection,options:{signal?:AbortSignal;fetchBytes?:FetchBytes}={}):Promise<PartitionManifest>{
 const {signal}=options,get=options.fetchBytes??fetchBytes;
 signal?.throwIfAborted();
 const base=await loadCandidatePartition(pin,selection.baseEnvelope,options);
 if(!selection.selection.length)return base;
 const rooms=[...base.rooms],portals=[...base.portals],unresolved=[...base.unresolved],pins=new Map(selection.resources.map(p=>[p.uri,p]));
 for(const source of selection.oldSources){
  const {group,ownerChunk,domainId,links}=source,c=selection.registry.chunks.find(c=>c.chunkId===ownerChunk);
  if(!c||c.domainId!==domainId)throw Error('joined partition owner mismatch');
  const pack=group==='city'?'c08-city-dogleg-r2':'r4-legacy-bridge-'+group+'-0';
  const count=group==='city'?7:1,additions:PartitionRoom[]=[];
  for(let i=0;i<count;i++){
   const suffix='.'+pack+'.shell.floor'+(group==='city'?'-'+i:'');
   const candidates=c.instances.filter(x=>x.assetId.endsWith(suffix));if(candidates.length!==1)throw Error('joined connector floor identity');
   const inst=candidates[0],a=selection.registry.sharedAssets![inst.assetId],p=pins.get(a.collision.uri);
   if(!p||p.kind!=='S'||p.sha256!==a.collision.sha256||p.bytes!==a.collision.byteLength)throw Error('joined connector S pin missing');
   const bytes=await get(p.uri+'?v='+p.sha256,signal);signal?.throwIfAborted();
   if(bytes.byteLength!==p.bytes||await hash(bytes)!==p.sha256)throw Error('joined connector S hash mismatch');
   const raw=JSON.parse(new TextDecoder().decode(bytes)),t=inst.transform;
   check(raw.schemaVersion===2&&raw.assetId===inst.assetId&&raw.frame.space==='instance-local'&&raw.frame.axes==='THREE'&&raw.floors.length===1&&raw.colliders.length===0,'joined connector S schema');
   check(t.scale.every(x=>x===1)&&t.rotation[0]===0&&t.rotation[1]===0,'joined connector transform');
   const floor=raw.floors[0],min=[floor.min[0],-floor.max[2],floor.min[1]],max=[floor.max[0],-floor.min[2],floor.max[1]];
   const angle=2*Math.atan2(t.rotation[2],t.rotation[3]),cos=Math.cos(angle),sin=Math.sin(angle),axes=[vec([cos,sin,0]),vec([-sin,cos,0]),vec([0,0,1])] as const;
   const map=(q:readonly number[])=>vec(t.position.map((v,j)=>v+axes.reduce((s,axis,k)=>s+axis[j]*q[k],0)));
   const origin=map([min[0],min[1],max[2]]),size=vec([max[0]-min[0],max[1]-min[1],3.5]);
   const corners=[0,1].flatMap(x=>[0,1].flatMap(y=>[0,1].map(z=>origin.map((v,k)=>v+x*size[0]*axes[0][k]+y*size[1]*axes[1][k]+z*size[2]*axes[2][k]))));
   const bounds={min:vec([0,1,2].map(k=>Math.min(...corners.map(p=>p[k])))),max:vec([0,1,2].map(k=>Math.max(...corners.map(p=>p[k]))))};
   check(size.every(x=>x>0)&&bounds.min.every((x,k)=>x>=c.bounds.min[k]-1e-5)&&bounds.max.every((x,k)=>x<=c.bounds.max[k]+1e-5),'connector volume exceeds selected owner');
   const room={id:ownerChunk+'/'+pack+'/walk'+(group==='city'?'-'+i:''),chunkId:ownerChunk,domainId,layerId:domainId+'@'+Number(origin[2].toFixed(6)),origin,axes,size,bounds,source:{kind:'exact-selected-connector-support-volume',assetId:inst.assetId,instanceId:inst.instanceId,collisionUri:p.uri,collisionSha256:p.sha256,authority:'none'}};
   additions.push(room);rooms.push(room);
  }
  const add=(id:string,a:PartitionRoom,b:PartitionRoom,point:Vec3,width:number,height:number)=>{
   check(contains(a,point)&&contains(b,point),'joined portal endpoint not in exact volume '+id);
   portals.push({id,a:endpoint(a),b:endpoint(b),point,width,height,kind:'walk',authority:'none',prefetchOnly:true,transferAllowed:false});
  };
  // The reviewed mouth recipes preserve the exact old room volumes;
  // the fixed mouth link names one of those volumes, not a new alias room.
  const link=links[0],mouth=rooms.find(r=>r.id===ownerChunk+'/'+link.a.split('/').at(-1)),bridge=additions.find(r=>r.id===link.b);
  if(!mouth||!bridge||link.enabled!==false||link.authority!=='unbound')throw Error('joined mouth endpoint mismatch');
  add('joined/'+group+'/mouth',mouth,bridge,vec(link.point),link.width,link.height);
  // Six dogleg internal source portals; compute their centers from
  // the true common edge of each pair of consecutive floor volumes.
  for(let i=1;i<additions.length;i++){
   const a=additions[i-1],b=additions[i],offset=b.origin.map((x,k)=>x-a.origin[k]),q=a.axes.map(axis=>dot(axis,offset));
   const lo=q.map((x,k)=>Math.max(0,x)),hi=q.map((x,k)=>Math.min(a.size[k],x+b.size[k]));
   check(lo.every((v,k)=>v<=hi[k]+1e-5)&&Math.abs(hi[0]-lo[0])<1e-5!== (Math.abs(hi[1]-lo[1])<1e-5),'connector floors lack exact shared edge');
   const point=vec(a.origin.map((v,k)=>v+a.axes[0][k]*(lo[0]+hi[0])/2+a.axes[1][k]*(lo[1]+hi[1])/2));
   const width=Math.max(hi[0]-lo[0],hi[1]-lo[1]);check(Math.abs(width-3.4)<1e-5,'dogleg portal width mismatch');
   add('joined/'+group+'/internal-'+i,a,b,point,3.4,3.5);
  }
  const frontier=links[1],end=additions.find(r=>r.id===frontier.b);
  check(end&&contains(end,frontier.point)&&frontier.enabled===false&&frontier.authority==='unbound','old frontier mismatch');
  unresolved.push({id:'joined/'+group+'/original-frontier',a:frontier.a,b:frontier.b,point:frontier.point,oldSafeFoot:frontier.oldSafeFoot,reason:'original-owner-transaction-required',authority:'none',transferAllowed:false});
 }
 signal?.throwIfAborted();
 const registrySha256=await hash(new TextEncoder().encode(JSON.stringify(selection.registry)));
 return {schemaVersion:1,selectionId:'c-joined-'+selection.selection.join('-')+'-review',registrySha256,authority:'none',rooms,portals,unresolved};
}
