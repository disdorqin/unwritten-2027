import type {Transform} from '../../../shared/world-v4/schema';
/** Immutable source-pinned, discrete dynamic blocker endpoints. Host owns
 * authority and swept/occupied transition policy; this port only commits V/S. */
export interface DynamicBlockerSpec {
 chunkId:string;domainId:string;instanceId:string;assetId:string;
 sourceVisualSha256:string;collisionSha256:string;sourceTransform:Transform;
 poses:{open:Transform;closed:Transform};
}
export type DynamicBlockerState='source'|'open'|'closed';
export interface DynamicBlockerBinding {
 readonly instanceId:string;
 readonly state:DynamicBlockerState;
 readonly revision:number;
 valid():boolean;
 /** Only invoke on a server-accepted state revision. No authority is granted
  * here; a false result must not be treated as applied by the host. */
 setStateFromAuthority(state:'open'|'closed',revision:number):boolean;
}
const hash=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function transform(t:Transform){
 return t&&Array.isArray(t.position)&&t.position.length===3&&t.position.every(Number.isFinite)
 &&Array.isArray(t.rotation)&&t.rotation.length===4&&t.rotation.every(Number.isFinite)
 &&Math.abs(Math.hypot(...t.rotation)-1)<1e-6&&Math.abs(t.rotation[0])<1e-8&&Math.abs(t.rotation[1])<1e-8
 &&Array.isArray(t.scale)&&t.scale.length===3&&t.scale.every(v=>Number.isFinite(v)&&v>0);
}
export function validateDynamicBlocker(spec:DynamicBlockerSpec){
 if(!spec||![spec.chunkId,spec.domainId,spec.instanceId,spec.assetId].every(v=>typeof v==='string'&&v.length>0)
 ||!hash(spec.sourceVisualSha256)||!hash(spec.collisionSha256)||!transform(spec.sourceTransform)
 ||!spec.poses||!transform(spec.poses.open)||!transform(spec.poses.closed)
 ||[spec.poses.open,spec.poses.closed].some(t=>t.scale.some((v,i)=>v!==spec.sourceTransform.scale[i])))throw Error('invalid pinned dynamic blocker');
}
