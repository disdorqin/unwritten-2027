/** Derived CPU patch serialization, no authority or GPU state. Canonical
 * algorithm and mesh hash stay in the existing C17 runtime bundle. */
import type {DerivedCacheKey} from '../assets/derived-data-cache';
import {direction,hashPatch,type Patch,type Region} from './cosmos-selection.generated.js';
import artifacts from './cosmos-runtime-artifacts.generated.json';
const res=65,count=res*res,indexCount=(res-1)**2*6,bodyBytes=24+count*4+count*12*2+indexCount*2;
const maxHeader=4096,hex=/^[a-f0-9]{64}$/;
const regionKey=(r:Region)=>[r.face,r.level,r.i,r.j];
export function cosmosPatchCacheKey(planetId:string,region:Region):DerivedCacheKey {
 return {namespace:'uw4-cosmos-native',key:JSON.stringify([planetId,...regionKey(region),res]),sourceHash:artifacts.worker.sha256,algorithm:'raw-patch-binary-v1'};
}
function valid(p:Patch,planetId:string,region:Region,meshHash:string){
 if(!hex.test(meshHash)||p.res!==res||p.radius!==500000||JSON.stringify(regionKey(p.region))!==JSON.stringify(regionKey(region))
   ||p.origin.length!==3||p.heights.length!==count||p.positions.length!==count*3||p.normals.length!==count*3
   ||p.indices.length!==indexCount||p.bytes!==bodyBytes||!p.heights.every(Number.isFinite)||!p.positions.every(Number.isFinite)
   ||!p.normals.every(Number.isFinite)||!p.indices.every(i=>i<count))return false;
 const family=JSON.parse(p.family),d=direction(region,.5,.5);
 if(family[0]!=='cosmos'||family[1]!==artifacts.canonicalRevision+'+uw-three-landforms-v1'||family[2]?.id!==planetId
   ||family[2]?.radius!==p.radius||family[3]!=='radial-triangle-normal-v2'||family[4]!=='no-old-domain-replacement'
   ||p.key!==JSON.stringify([p.family,...regionKey(region),res])||[d.x,d.y,d.z].some((v,i)=>Math.abs(p.origin[i]-v*p.radius)>1e-8))return false;
 return hashPatch(p)===meshHash;
}
export function encodeCosmosPatch(p:Patch,meshHash:string):Uint8Array{
 const header=new TextEncoder().encode(JSON.stringify({key:p.key,family:p.family,region:p.region,res:p.res,radius:p.radius,meshHash}));
 if(header.length>maxHeader||p.bytes!==bodyBytes)throw Error('unexpected native patch size');
 const out=new Uint8Array(4+header.length+bodyBytes);
 new DataView(out.buffer).setUint32(0,header.length,true);out.set(header,4);
 let at=4+header.length;
 for(const a of [p.origin,p.heights,p.positions,p.indices,p.normals]){
  const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);out.set(bytes,at);at+=bytes.length;
 }
 if(at!==out.length)throw Error('unexpected native patch length');
 return out;
}
export function decodeCosmosPatch(bytes:Uint8Array,planetId:string,region:Region):{patch:Patch;meshHash:string}|undefined{
 try{
  if(bytes.length<4+bodyBytes||bytes.length>4+maxHeader+bodyBytes)return;
  const n=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0,true);
  if(!n||n>maxHeader||4+n+bodyBytes!==bytes.length)return;
  const h=JSON.parse(new TextDecoder().decode(bytes.subarray(4,4+n)));
  let at=4+n;const take=(length:number)=>{const out=bytes.slice(at,at+length).buffer;at+=length;return out};
  const patch:Patch={key:h.key,family:h.family,region:h.region,res:h.res,radius:h.radius,
    origin:new Float64Array(take(24)),heights:new Float32Array(take(count*4)),positions:new Float32Array(take(count*12)),
    indices:new Uint16Array(take(indexCount*2)),normals:new Float32Array(take(count*12)),bytes:bodyBytes};
  if(valid(patch,planetId,region,h.meshHash))return {patch,meshHash:h.meshHash};
 }catch{/* Bad cache data must regenerate, not fail world entry. */}
 return undefined;
}
