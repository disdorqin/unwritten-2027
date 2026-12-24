/** D19 exact original threshold bytes and source proof. Reading this object is
 * preparation only; the reviewed variant remains candidateOnly/mountAllowed:false.
 * A selected runtime must separately acquire and retire actual V/S resources. */
import {createTriangleSurfaceProvider,type SupportSurfaceProvider} from '../../../client/engine/physics/support.js';
const root='assets-source/world-v4/space/d19-threshold-v2/';
const review='assets-source/world-v4/review-d6-pre/';
export const D19_THRESHOLD_ASSET={assetId:'uw.space.d19-threshold-v2.x01-expedition',revision:'50602405e777284d',visualSha256:'50602405e777284da2dbb6289922da803806d5c7df6673407f9214afd5cf5c91',supportSha256:'cdfb66d437881beff2f53639f2ed7ae9d4e8bb0b638d21c48aa401cc1fd772cb'} as const;
export const D19_THRESHOLD_GRAPH='d19-real-berth-x01-threshold-v2';
export const D19_THRESHOLD_PROOF='c24fa13522345544f4838fcc73820cf7f6efd640b4deca2d85354f343906455d';
export const D19_THRESHOLD_BERTH='weiyang-expedition-berth';
export const D19_THRESHOLD_SHIP='x01-expedition-01';
export const D19_THRESHOLD_REGISTRY='e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16';
export const D19_THRESHOLD_DATUM=[274,444,-6] as const;
export const D19_THRESHOLD_INSTANCE='d19-threshold-expedition';
export const D19_THRESHOLD_VISUAL={uri:'/models/world-v4/space/d19-threshold-v2/threshold-ramps.gltf',bytes:3478,sha256:D19_THRESHOLD_ASSET.visualSha256} as const;
export const D19_THRESHOLD_SUPPORT={path:root+'threshold-ramps.support.json',bytes:1272,sha256:D19_THRESHOLD_ASSET.supportSha256} as const;
export const D19_THRESHOLD_VARIANT={path:root+'variant.json',bytes:720,sha256:'6c84a6103010262630bff663f2aeb293c9491010521ba61fd2b829615be1fb1f'} as const;
export const D19_THRESHOLD_EMBEDDED_BIN={bytes:1296,sha256:'ca736b594bc2cef4d6c3d71cd350785b5bbff1158aa2a84b83417b560b38fbc6'} as const;
const names=['d12-d19-variant-ab-compiler-receipt.json','d19-expedition-berth-route-receipt.json','d19-station-transit-envelope-receipt.json','d19-stowed-hull-corridors-receipt.json','d19-threshold-v2-berth-voyage-receipt.json','d19-threshold-v2-hull-envelope-receipt.json','d19-x01-contact-motion-receipt.json','d19-x01-contact-supplement.json','d19-x01-threshold-v2-controller-receipt.json','d19-x01-threshold-v2-feet.json','d19-x01-threshold-v2-geometry-receipt.json'];
export const D19_THRESHOLD_PROOF_PATHS=Object.freeze(names.map(n=>review+n).concat(D19_THRESHOLD_VARIANT.path).sort());
type Vec=readonly [number,number,number];type Tri=readonly [number,number,number];
type Slope=Readonly<{id:string;vertices:readonly Vec[];triangles:readonly Tri[]}>;
const brand:unique symbol=Symbol('verified original D19 threshold bytes');
export type D19ThresholdVerified=Readonly<{[brand]:true;visualBytes:ArrayBuffer;supportBytes:ArrayBuffer;embeddedBytes:ArrayBuffer;slopes:readonly Slope[];proofVerified:boolean}>;
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
const vec=(v:unknown):v is Vec=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const near=(a:Vec,b:Vec)=>Math.hypot(...a.map((n,i)=>n-b[i]!))<1e-6;
async function pin(read:(name:string)=>Promise<ArrayBuffer>,p:{uri?:string;path?:string;bytes:number;sha256:string}):Promise<ArrayBuffer>{
 const b=await read(p.path??p.uri!);if(b.byteLength!==p.bytes||await sha(b)!==p.sha256)throw Error('D19 exact resource pin mismatch '+(p.path??p.uri));return b;
}
export async function readVerifiedD19Threshold(read:(name:string)=>Promise<ArrayBuffer>,verifyProof=false):Promise<D19ThresholdVerified>{
 const [variant,visualBytes,supportBytes]=await Promise.all([pin(read,D19_THRESHOLD_VARIANT),pin(read,D19_THRESHOLD_VISUAL),pin(read,D19_THRESHOLD_SUPPORT)]);
 const v=json(variant),s=json(supportBytes),g=json(visualBytes);
 if(v.candidateOnly!==true||v.mountAllowed!==false||v.assetId!==D19_THRESHOLD_ASSET.assetId||v.uri!==D19_THRESHOLD_VISUAL.uri||v.sha256!==D19_THRESHOLD_VISUAL.sha256||v.sidecar!==D19_THRESHOLD_SUPPORT.path||v.sidecarSha256!==D19_THRESHOLD_SUPPORT.sha256||v.placement!=='same expedition assembly ENH origin'||v.originalPressureLeafAndSillPreserved!==true||v.exclusiveCandidate!==true)throw Error('D19 original variant policy drift');
 if(s.schemaVersion!==2||s.assetId!==v.assetId||s.source!==v.uri||s.frame?.space!=='instance-local'||s.frame?.axes!=='ENH'||s.floors?.length!==0||s.colliders?.length!==0||s.surfaces?.length!==2)throw Error('D19 threshold original S drift');
 const slopes=s.surfaces as Slope[];
 if(slopes.some((x,i)=>x.id!=='threshold-'+i||x.vertices.length!==4||!x.vertices.every(vec)||x.triangles.length!==2||x.triangles.some(t=>t.length!==3||!t.every(k=>Number.isSafeInteger(k)&&k>=0&&k<4))))throw Error('D19 exact slope source mismatch');
 // Original self-contained BIN is explicitly checked, never fetched as a
 // replacement resource. Reconcile the visual top triangles to exact ENH S.
 const uri=g.buffers?.[0]?.uri;
 if(g.asset?.version!=='2.0'||g.buffers?.length!==1||g.buffers[0].byteLength!==D19_THRESHOLD_EMBEDDED_BIN.bytes||typeof uri!=='string'||!uri.startsWith('data:application/octet-stream;base64,')||g.nodes?.length!==1||g.nodes[0].mesh!==0||g.nodes[0].matrix||g.nodes[0].translation||g.nodes[0].rotation||g.nodes[0].scale||g.meshes?.length!==1||g.meshes[0].primitives?.length!==1)throw Error('D19 embedded V layout mismatch');
 const embeddedBytes=Uint8Array.from(atob(uri.slice(uri.indexOf(',')+1)),x=>x.charCodeAt(0)).buffer;
 if(embeddedBytes.byteLength!==D19_THRESHOLD_EMBEDDED_BIN.bytes||await sha(embeddedBytes)!==D19_THRESHOLD_EMBEDDED_BIN.sha256)throw Error('D19 embedded BIN drift');
 const p=g.meshes[0].primitives[0],a=g.accessors[p.attributes.POSITION],i=g.accessors[p.indices],av=g.bufferViews[a.bufferView],iv=g.bufferViews[i.bufferView];
 if(a.componentType!==5126||a.count!==48||a.type!=='VEC3'||i.componentType!==5123||i.count!==72||i.type!=='SCALAR'||av.buffer!==0||iv.buffer!==0||av.byteOffset!==0||iv.byteOffset!==1152||a.byteOffset||i.byteOffset||av.byteStride||iv.byteStride)throw Error('D19 visual topology drift');
 const b=new DataView(embeddedBytes),verts:Vec[]=Array.from({length:a.count},(_,k)=>[b.getFloat32(k*12,true),-b.getFloat32(k*12+8,true),b.getFloat32(k*12+4,true)]);
 const faces:Vec[][]=[];for(let k=0;k<i.count;k+=3)faces.push([0,1,2].map(j=>verts[b.getUint16(iv.byteOffset+(k+j)*2,true)]!));
 if(!verts.every(vec)||faces.some(f=>f.some(x=>!x)))throw Error('D19 V vertex drift');
 for(const slope of slopes)for(const tri of slope.triangles){
  const t=tri.map(k=>slope.vertices[k]!);if(!faces.some(f=>t.every(x=>f.some(y=>near(x,y)))))throw Error('D19 visual/physical top face mismatch');
 }
 if(verifyProof){
  const rows=[];for(const path of D19_THRESHOLD_PROOF_PATHS)rows.push([path,await sha(path===D19_THRESHOLD_VARIANT.path?variant:await read(path))]);
  if(await sha(new TextEncoder().encode(JSON.stringify(rows)).buffer)!==D19_THRESHOLD_PROOF)throw Error('D19 original threshold proof drift');
 }
 return {[brand]:true,visualBytes,supportBytes,embeddedBytes,slopes,proofVerified:verifyProof};
}
export function createD19ThresholdSurfaces(v:D19ThresholdVerified):readonly SupportSurfaceProvider[]{
 if(v?.[brand]!==true)throw Error('D19 source must be verified first');
 return v.slopes.map(s=>createTriangleSurfaceProvider({id:D19_THRESHOLD_INSTANCE+':'+s.id,domainId:'weiyang-hub',vertices:s.vertices.map(p=>p.map((x,i)=>x+D19_THRESHOLD_DATUM[i]!) as unknown as Vec),triangles:s.triangles}));
}
