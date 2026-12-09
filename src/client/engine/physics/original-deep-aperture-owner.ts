/** Fixed old deep seam scoped V/S. The separately reviewed candidate jamb
 * owns removed instance fragments. No entry or production owner switch. */
import {createTriangleSurfaceProvider,createTriangleObstacleProvider,type SupportIndex,type SupportSurfaceProvider} from './support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
type P=readonly [number,number,number];type Mesh={vertices:P[];triangles:P[]};
export type DeepApertureGroup='river'|'city'|'palace';
const pin=(group:DeepApertureGroup,sha256:string,bytes:number)=>Object.freeze({uri:'/models/world-v4/legacy/original-'+group+'-aperture-'+(group==='palace'?'r1':'r2')+'/support.json',sha256,bytes});
export const originalDeepAperturePins=Object.freeze({
 river:pin('river','43ed33d498e399db645163392457dae9c17d8e442da57844b23f59f19257d4d7',74649),
 city:pin('city','e62adc45e273d4ebff91da7570dc24467f6ffe2c28c72fcbb82481b470b0b525',35101),
 palace:pin('palace','1c1ebbc3862c2ca5817b720316a7e3d6db6fab8f37bc542959573727009d9a2a',83219)
});
const identity={
 river:{envelope:'fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca',domain:'underground/mine-2',count:18},
 city:{envelope:'ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253',domain:'underground/warrior-city',count:7},
 palace:{envelope:'02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332',domain:'underground/palace',count:26}
};
export interface OriginalDeepApertureOwner{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';group:DeepApertureGroup;domainId:string;ownerChunk:string;apertureEnvelopeSha256:string;
 oldV:VerifiedVisualPin;newV:VerifiedVisualPin;oldFrame:{rotation:number[][];translation:P};region:{min:P;max:P};oldSafeFoot:P;boundary:P;
 floor:Mesh;closedWall:Mesh;openWall:Mesh;matched:(string|null)[];selectors:{sourceId:string|null}[];
}
export async function verifyOriginalDeepApertureOwner(group:DeepApertureGroup,bytes:ArrayBuffer):Promise<OriginalDeepApertureOwner>{
 const p=originalDeepAperturePins[group];if(!p||bytes.byteLength!==p.bytes)throw Error('old deep aperture S size mismatch');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==p.sha256)throw Error('old deep aperture S hash mismatch');
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function createOriginalDeepApertureOwner(raw:OriginalDeepApertureOwner,chunkId:string,mode:'closed'|'open-review'){
 const id=identity[raw.group];
 if(!id||raw.schemaVersion!==1||raw.candidateOnly!==true||raw.mountAllowed!==false||raw.entryAllowed!==false||raw.authority!=='none'||raw.apertureEnvelopeSha256!==id.envelope||raw.domainId!==id.domain||raw.matched.length!==id.count||raw.selectors.length!==id.count||!['closed','open-review'].includes(mode))throw Error('unreviewed original deep aperture');
 const p=structuredClone(raw),{rotation:r,translation:o}=p.oldFrame,scope=p.region,domainId=p.domainId;
 const inside=(e:number,n:number)=>{const x=e-o[0],y=n-o[1],a=r[0][0]*x+r[1][0]*y,b=r[0][1]*x+r[1][1]*y;return a>=scope.min[0]-1e-7&&a<=scope.max[0]+1e-7&&b>=scope.min[1]-1e-7&&b<=scope.max[1]+1e-7};
 const floor=createTriangleSurfaceProvider({id:'original-deep-floor:'+p.group+':'+chunkId,domainId,...p.floor});
 const wall=createTriangleObstacleProvider({id:'original-deep-wall:'+p.group+':'+chunkId,domainId,...(mode==='closed'?p.closedWall:p.openWall)});
 const providers:SupportSurfaceProvider[]=[
  {...floor,chunkId,sample:(e,n)=>inside(e,n)?floor.sample(e,n):null},
  {...wall,chunkId,blocksBody:q=>inside(q.east,q.north)&&!!wall.blocksBody?.(q)}
 ];
 return {visual:mode==='closed'?p.oldV:p.newV,mode,providers,oldSafeFoot:p.oldSafeFoot,boundary:p.boundary,lease(index:SupportIndex){
  const releases:(()=>void)[]=[];try{for(const provider of providers)releases.push(index.registerSurface(provider))}catch(e){for(const release of releases.reverse())release();throw e}
  let active=true;return ()=>{if(!active)return;active=false;for(const release of releases.reverse())release()};
 }};
}
