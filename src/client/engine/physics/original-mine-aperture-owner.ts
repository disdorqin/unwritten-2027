/** Exact old source wall revision and local S around the original aperture.
 * The new candidate's jamb owns replacement fragments. This module never
 * grants entry, switches a production owner, or broadens the old mine. */
import {createTriangleSurfaceProvider,createTriangleObstacleProvider,type SupportIndex,type SupportSurfaceProvider} from './support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
type P=readonly [number,number,number];
type Mesh={vertices:P[];triangles:P[]};
export const originalMineAperturePin=Object.freeze({uri:'/models/world-v4/legacy/original-return-r2-aperture/support.json',sha256:'9c44eeaf2e30b75bc98ae415142c92f647d779cfe5495302ba758a2d48e09d1d',bytes:16648});
export interface OriginalMineApertureOwner {
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';oldV:VerifiedVisualPin;newV:VerifiedVisualPin;apertureEnvelopeSha256:string;ownerChunk:string;domainId:string;
 selectors:{sourceTriangleIndex:number;returnCutTriangleIndex:number;sha256:string}[];
 scope:{minX:number;maxX:number;minZ:number;maxZ:number};matrix:number[];oldSafeFoot:P;boundary:P;floor:Mesh;closedWall:Mesh;openWall:Mesh;jambOwner:string;
}
export async function verifyOriginalMineApertureOwner(bytes:ArrayBuffer):Promise<OriginalMineApertureOwner>{
 if(bytes.byteLength!==originalMineAperturePin.bytes)throw Error('old mine aperture S size mismatch');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==originalMineAperturePin.sha256)throw Error('old mine aperture S hash mismatch');
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function createOriginalMineApertureOwner(raw:OriginalMineApertureOwner,chunkId:string,mode:'closed'|'open-review'){
 if(raw.schemaVersion!==1||raw.candidateOnly!==true||raw.mountAllowed!==false||raw.entryAllowed!==false||raw.authority!=='none'||raw.apertureEnvelopeSha256!=='edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4'||raw.selectors.length!==12||raw.jambOwner!=='c08-mine-source-jamb-r2'||raw.domainId!=='underground/mine'||!['closed','open-review'].includes(mode))throw Error('unreviewed old mine aperture owner');
 const p=structuredClone(raw),m=p.matrix,s=p.scope,domainId=p.domainId;
 const toLocal=(east:number,north:number)=>{const x=east-m[12],z=-north-m[14];return {x:m[0]*x+m[2]*z,z:m[8]*x+m[10]*z}};
 const inside=(e:number,n:number)=>{const q=toLocal(e,n);return q.x>=s.minX&&q.x<=s.maxX&&q.z>=s.minZ&&q.z<=s.maxZ};
 const floor=createTriangleSurfaceProvider({id:'original-mine-aperture-floor:'+chunkId,domainId,...p.floor});
 const wall=createTriangleObstacleProvider({id:'original-mine-aperture-wall:'+chunkId,domainId,...(mode==='closed'?p.closedWall:p.openWall)});
 const providers:SupportSurfaceProvider[]=[
  {...floor,chunkId,sample:(e,n)=>inside(e,n)?floor.sample(e,n):null},
  {...wall,chunkId,blocksBody:q=>inside(q.east,q.north)&&!!wall.blocksBody?.(q)}
 ];
 return {visual:mode==='closed'?p.oldV:p.newV,mode,providers,oldSafeFoot:p.oldSafeFoot,boundary:p.boundary,lease(index:SupportIndex){
  const releases:(()=>void)[]=[];try{for(const provider of providers)releases.push(index.registerSurface(provider))}catch(e){for(const release of releases.reverse())release();throw e}
  let active=true;return ()=>{if(!active)return;active=false;for(const release of releases.reverse())release()};
 }};
}
