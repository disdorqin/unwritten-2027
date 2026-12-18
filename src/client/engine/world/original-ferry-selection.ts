/** Original ferry V only. Water and dock S are independent bank owners.
 * The moving boat must never become a static walkable floor or grant motion. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {originalFerryChunk,originalFerryRoot,originalFerryVisualFoot} from './original-ferry-interaction';
import {ferryDomain,type FerryView} from '../network/original-ferry-wire';
import {secondMineToWorld,secondMineWorldFrame as frame} from '../../../shared/underground-second-mine-presence-domain';
import {originalFerryPin} from '../../../shared/original-deep-river-pins';
export {originalFerryPin};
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
type Part={setLocalEulerAngles(x:number,y:number,z:number):unknown};
type Lamp={enabled:boolean;entity:{name:string}};
type Root={name:string;enabled:boolean;setLocalPosition(x:number,y:number,z:number):unknown;findByName(name:string):Part|null;findComponents?(name:'light'):readonly Lamp[]};
const parts=new WeakMap<Root,{pole:Part|null;lamp:Lamp|undefined}>();
function ferryParts(boat:Root){
 let found=parts.get(boat);
 if(!found){found={pole:boat.findByName('single-pole-ferry/pole-pivot'),lamp:boat.findComponents?.('light').find(l=>l.entity.name==='single-pole-ferry/only-real-light')};parts.set(boat,found);}
 return found;
}
export function syncOriginalFerryArt(roots:readonly Root[]|undefined,v:FerryView|undefined){
 const boat=roots?.find(r=>r.name===originalFerryRoot),foot=originalFerryVisualFoot(v);
 if(!boat)return;
 const {pole,lamp}=ferryParts(boat);
 if(lamp&&lamp.enabled!==!!foot)lamp.enabled=!!foot;
 if(boat.enabled!==!!foot)boat.enabled=!!foot;
 if(!foot||!v)return;
 boat.setLocalPosition(foot.east,foot.height,-foot.north);
 const t=v.state==='traveling-to-far'?v.progress:v.state==='traveling-to-near'?1-v.progress:v.state.startsWith('far-')?1:0;
 const a=.20+(v.state.endsWith('-ready')||v.state.startsWith('traveling-')?Math.sin(t*Math.PI*8)*.13:0);
 pole?.setLocalEulerAngles(0,0,a*180/Math.PI);
 return v.owned?foot:undefined;
}
