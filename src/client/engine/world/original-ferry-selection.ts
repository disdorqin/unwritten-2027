/** Original ferry V only. Water and dock S are independent bank owners.
 * The moving boat must never become a static walkable floor or grant motion. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {originalFerryChunk,originalFerryRoot,originalFerryVisualFoot} from './original-ferry-interaction';
import {ferryDomain,type FerryView} from '../network/original-ferry-wire';
import {secondMineToWorld,secondMineWorldFrame as frame} from '../../../shared/underground-second-mine-presence-domain';
export const originalFerryPin=Object.freeze({uri:'/models/world-v4/legacy/original-river-ferry-r1/ferry.glb',bytes:9084,sha256:'7ec09533995aac52aba08f768e6cbaccc693cb05a9811e8e1fea8b4763e476b1',kind:'V' as const});
export function originalFerrySelection(){
 const p=originalFerryPin,assetId=originalFerryChunk+'.asset',domainId=ferryDomain,chunkId=originalFerryChunk;
 const corners=[[-4,122],[4,122],[-4,152],[4,152]].map(([east,north])=>secondMineToWorld({east,north,height:0}));
 const bounds={min:[Math.min(...corners.map(q=>q.east)),Math.min(...corners.map(q=>q.north)),frame.height-2] as [number,number,number],
 max:[Math.max(...corners.map(q=>q.east)),Math.max(...corners.map(q=>q.north)),frame.height+4] as [number,number,number]};
 const initial=secondMineToWorld({east:0,north:126,height:-.18});
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId,domainId,bounds,assets:[{assetId,kind:'dynamic-interactive',revision:p.sha256,visual:{lods:[{level:0,uri:p.uri,byteLength:p.bytes,sha256:p.sha256}],materialFamily:'original-pole-ferry'},collision:{uri:'',supportRequired:false}}],
 instances:[{assetId,instanceId:originalFerryRoot,domainId,chunkId,transform:{position:[initial.east,initial.north,initial.height],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)],scale:[1,1,1]}}]}]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>([[p.uri,[p]]])};
}
type Pole={setLocalEulerAngles(x:number,y:number,z:number):unknown};
type Root={name:string;enabled:boolean;setLocalPosition(x:number,y:number,z:number):unknown;findByName(name:string):Pole|null};
export function syncOriginalFerryArt(roots:readonly Root[]|undefined,v:FerryView|undefined){
 const boat=roots?.find(r=>r.name===originalFerryRoot),foot=originalFerryVisualFoot(v);
 if(!boat)return;
 boat.enabled=!!foot;if(!foot||!v)return;
 boat.setLocalPosition(foot.east,foot.height,-foot.north);
 const t=v.state==='traveling-to-far'?v.progress:v.state==='traveling-to-near'?1-v.progress:v.state.startsWith('far-')?1:0;
 const a=.20+(v.state.endsWith('-ready')||v.state.startsWith('traveling-')?Math.sin(t*Math.PI*8)*.13:0);
 boat.findByName('single-pole-ferry/pole-pivot')?.setLocalEulerAngles(0,0,a*180/Math.PI);
 return v.owned?foot:undefined;
}
