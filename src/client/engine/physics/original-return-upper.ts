/** Original return-shaft upper landing, scoped exact cut terrain + authored
 * original headframe blockers. Does not replace unrelated west terrain S. */
import {createTriangleSurfaceProvider,type SupportIndex,type SupportSurfaceProvider} from './support';
type Point={east:number;north:number;height:number};
type P=readonly [number,number,number];
export const originalReturnUpperPin=Object.freeze({uri:'/models/world-v4/legacy/original-return-r1/upper-support-r1.json',sha256:'70dcca41dc51017e2bbe68c8522bf4be2f979e596bedbae2b98a4ed5bfc42b78',bytes:739461});
export interface OriginalReturnUpper{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';manifestSha256:string;surfaceSha256:string;
 scope:{west:number;east:number;south:number;north:number};
 axis:Point;approach:Point;bend:Point;yaw:number;apertureSide:number;worldBoxes:{min:P;max:P}[];
 vertices:P[];triangles:P[];
}
export async function verifyOriginalReturnUpper(bytes:ArrayBuffer):Promise<OriginalReturnUpper>{
 if(bytes.byteLength!==originalReturnUpperPin.bytes)throw Error('original return upper S size mismatch');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==originalReturnUpperPin.sha256)throw Error('original return upper S hash mismatch');
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function createOriginalReturnUpper(raw:OriginalReturnUpper,chunkId:string):SupportSurfaceProvider{
 if(raw.schemaVersion!==1||raw.candidateOnly!==true||raw.mountAllowed!==false||raw.entryAllowed!==false||raw.authority!=='none'||raw.manifestSha256!=='ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9'||raw.surfaceSha256!=='2518a60e649f2f49ef604e6318c7d18d135ffd9b73a26e647f559451ed629410')throw Error('unreviewed original return upper S');
 const p=structuredClone(raw),{scope,axis,yaw}=p,c=Math.cos(yaw),s=Math.sin(yaw);
 const provider=createTriangleSurfaceProvider({id:'original-return-upper:'+chunkId,domainId:'west',vertices:p.vertices,triangles:p.triangles});
 const owns=(e:number,n:number)=>e>=scope.west&&e<=scope.east&&n>=scope.south&&n<=scope.north;
 const sample=(e:number,n:number)=>owns(e,n)?provider.sample(e,n):null;
 return {...provider,chunkId,bounds:{...provider.bounds,...scope},sample,
  blocksBody(q){
   if(!owns(q.east,q.north))return false;
   const de=q.east-axis.east,dn=q.north-axis.north,x=c*de+s*dn,z=s*de-c*dn;
   // Original production blocks ordinary walking into the bore even when
   // the cover is visually present or the cage docked; boarding is separate.
   if(Math.abs(x)<p.apertureSide/2+q.radius&&Math.abs(z)<p.apertureSide/2+q.radius)return true;
   return p.worldBoxes.some(b=>q.standH<b.max[1]&&q.standH+q.bodyHeight>b.min[1]&&q.east>b.min[0]-q.radius&&q.east<b.max[0]+q.radius&&-q.north>b.min[2]-q.radius&&-q.north<b.max[2]+q.radius);
  }
 };
}
export function leaseOriginalReturnUpper(index:SupportIndex,raw:OriginalReturnUpper,chunkId:string){return index.registerSurface(createOriginalReturnUpper(raw,chunkId))}
