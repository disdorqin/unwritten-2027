import {createUndergroundMineLayout} from '../../../shared/underground-mine-layout';
import {spec} from '../physics/original-mine-return-link';
import {createOriginalReturnRoom,type OriginalReturnRoomPolicy} from '../physics/original-return-room';
import type {SupportSurfaceProvider} from '../physics/support';
import type {CompiledChunk,CompiledRegistry} from './domain-loader';
const uri='/models/world-v4/legacy/original-mine-camp-recovery-r1/';
const visual={id:'camp-geometry',uri:uri+'camp.glb',sha256:'ff3f1fd9d5b2122a74358b741921caf36be85ebedcbb330a4f3232be4a5f3c54',bytes:149756};
const side={uri:uri+'support.json',sha256:'dddd36b390f31ff7838d5ab64fb90d92d592438cf5686278adbc3b2479253238',bytes:5151};
export const campRecoveryPins=[visual,side] as const;
export const campRecoveryChunk='original-mine-camp-recovery-r1';
const domainId='underground/mine',assetId=campRecoveryChunk+'.asset',instanceId=campRecoveryChunk+'.scene',stature={standing:1.8,low:1.1},walls:ReadonlySet<string>=new Set();
type Foot={east:number;north:number;height:number};
type Box={min:number[];max:number[]};
const near=(a:Foot,b:Foot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
export async function loadOriginalCampRecovery(policy:OriginalReturnRoomPolicy,get:(p:{uri:string;sha256:string})=>Promise<ArrayBuffer>){
 const raw=await get(side);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
 if(raw.byteLength!==side.bytes||sha!==side.sha256)throw Error('original camp support bytes');
 const packed=JSON.parse(new TextDecoder().decode(raw));
 if(packed.authority!=='none'||packed.domain!==domainId||packed.candidateOnly!==true||packed.mountAllowed!==false||packed.colliders.length!==45)throw Error('original camp scope');
 const boundsData=packed.colliders as Box[];
 const room=createOriginalReturnRoom(policy),layout=createUndergroundMineLayout(spec);
 const w=(x:number,z:number,h:number)=>room.toWorld(x,z,h);
 const expectedRecovery=w(2.5,40,-91);
 if(near(expectedRecovery,{east:-81.30073149342284,north:183.61342835664468,height:-91})>.001)throw Error('original camp datum mismatch');
 function floor(x:number,z:number,r:number,height:number){
  const p=layout.queryPassage(x,z,r,height,'closed',walls,true);
  if(!p)return;
  if(p.zone==='camp'&&boundsData.some(({min,max})=>{
   if(max[1]<=p.floor||min[1]>=p.floor+height)return false;
   const dx=Math.max(min[0]-x,x-max[0],0),dz=Math.max(min[2]-z,z-max[2],0);return dx*dx+dz*dz<=r*r;
  }))return;
  return p;
 }
 const owns=(x:number,z:number)=>x>=-4&&x<=8&&z>16.5&&z<=45;
 const corners=[w(-4,16.5,-93),w(8,16.5,-93),w(-4,45,-93),w(8,45,-93)];
 const b={west:Math.min(...corners.map(x=>x.east)),east:Math.max(...corners.map(x=>x.east)),
  south:Math.min(...corners.map(x=>x.north)),north:Math.max(...corners.map(x=>x.north)),bottomH:-93,topH:-86};
 const surface:SupportSurfaceProvider={id:campRecoveryChunk,chunkId:campRecoveryChunk,domainId,instanceId,bounds:b,sourceResource:side,
  sample(e,n){const {x,z}=room.toLocal(e,n),g=owns(x,z)&&floor(x,z,0,stature.low);
   return g?{heightH:w(x,z,g.floor).height,normal:[0,0,1]}:null;},
  walkSupport(q){const {x,z}=room.toLocal(q.east,q.north);if(!owns(x,z))return undefined;
   const p=floor(x,z,q.radius,stature.low);return p?w(x,z,p.floor).height:null;},
  blocksBody(q){const {x,z}=room.toLocal(q.east,q.north);if(!owns(x,z))return false;
   const p=floor(x,z,q.radius,q.bodyHeight);
   return !p||q.standH<w(x,z,p.floor).height-.025||q.standH+q.bodyHeight>w(x,z,p.floor+p.clearance).height+.001;}
 };
 function usesOriginalLow(a:Foot,b:Pick<Foot,'east'|'north'>){
  const u=room.toLocal(a.east,a.north),v=room.toLocal(b.east,b.north),d=Math.hypot(v.x-u.x,v.z-u.z);
  if(!Number.isFinite(d)||d>2||Math.max(u.z,v.z)<layout.crouchInterval[0]-.08||Math.min(u.z,v.z)>layout.crouchInterval[1]+.08)return false;
  let low=false;
  const count=Math.max(1,Math.ceil(d/.08));
  for(let i=0;i<=count;i++){
   const x=u.x+(v.x-u.x)*i/count,z=u.z+(v.z-u.z)*i/count;
   if(floor(x,z,.27,stature.standing))continue;
   if(!owns(x,z)||Math.abs(x)>.8||z<layout.crouchInterval[0]-.001||z>layout.crouchInterval[1]+.001||!floor(x,z,.27,stature.low)?.requiresCrouch)return false;
   low=true;
  }
  return low;
 }
 const bounds:CompiledChunk['bounds']={min:[b.west,b.south,b.bottomH],max:[b.east,b.north,b.topH]};
 const chunk:CompiledChunk={chunkId:campRecoveryChunk,domainId,bounds,
  assets:[{assetId,kind:'fixed-static',revision:visual.sha256,visual:{materialFamily:'original-mine-camp',lods:[{level:0,uri:visual.uri,sha256:visual.sha256,byteLength:visual.bytes}]},
    collision:{uri:'source-grid://'+campRecoveryChunk,supportRequired:true}}],
  instances:[{instanceId,assetId,chunkId:campRecoveryChunk,domainId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]};
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[chunk]};
 return {registry,sourceGridSurfaces:new Map([[campRecoveryChunk,surface]]),visualDependencies:new Map([[visual.uri,[visual]]]),usesOriginalLow,expectedRecovery};
}
