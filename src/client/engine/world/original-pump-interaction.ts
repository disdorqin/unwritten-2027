import {currentPumpRole,type PumpIntent,type PumpRole,type PumpView} from '../network/original-pump-wire';
import {secondMineToWorld} from '../../../shared/underground-second-mine-presence-domain';
type Point=Readonly<{east:number;north:number;height:number}>;
type Pose=Point&Readonly<{yaw:number;grounded:boolean}>;
const site=(east:number,north:number,height=0)=>secondMineToWorld({east,north,height});
const socket=(foot:Point,aim:Point,node:string)=>Object.freeze({foot,aim,node});
/** Exact original C2 fixture mapped into its registered -140 frame.
 * Regression compares every foot and aim with the live original source. */
export const originalPumpSockets=Object.freeze({
 journal:socket(site(-35.25,120.9),site(-35.12,119.32,.97),'pump-house/paper'),
 pump:socket(site(-29.75,119.45),site(-29.85,118.82,1.19),'pump-mechanical-hand-crank'),
 'open-cover':socket(site(-31.6,116.75),site(-31,116.82,.99),'pump-removable-maintenance-lid'),
 'strike-blockage':socket(site(-31.6,116.75),site(-31,116.83,.8),'pump-blockage-stones'),
 'reset-lever':socket(site(-31.55,118.25),site(-31.01,117.7,1.25),'pump-reset-iron-lever'),
});
const labels:Record<PumpRole,string>={pump:'长按排水机','journal':'阅读值守簿','open-cover':'拆开维护盖','strike-blockage':'敲除堵塞石','reset-lever':'压下复位杆'};
export function originalPumpOffer(o:{domain:string;view:PumpView|undefined;pose:Pose;locked:boolean;certified:()=>boolean;mounted:(node:string)=>boolean}){
 const {view:v,pose:p}=o;
 if(o.domain!=='underground/mine-2'||!v||o.locked||!p.grounded||![p.east,p.north,p.height,p.yaw].every(Number.isFinite)||!o.certified())return;
 const current=currentPumpRole(v);
 for(const role of [current,'journal'] as const){
  if(!role)continue;const s=originalPumpSockets[role],de=s.aim.east-p.east,dn=s.aim.north-p.north,d=Math.hypot(de,dn);
  if(Math.hypot(p.east-s.foot.east,p.north-s.foot.north,p.height-s.foot.height)>1.45||Math.hypot(d,s.aim.height-p.height-1.65)>3||
   d>.2&&(de*Math.sin(p.yaw)+dn*Math.cos(p.yaw))/d<Math.cos(.35)||!o.mounted(s.node))continue;
  return {label:'E · '+labels[role],intent:{action:'pump',role,hold:role==='pump',expectedRevision:v.revision} as PumpIntent};
 }
}
/** Never interpolate authority: only an accepted snapshot drives mechanics. */
type Node={enabled:boolean;setLocalEulerAngles(x:number,y:number,z:number):unknown;setLocalPosition(x:number,y:number,z:number):unknown};
type Root={findByName(n:string):Node|null;findComponents?(kind:'light'):readonly {enabled:boolean}[]};
const presented=new WeakMap<Root,PumpView|undefined>();
const degrees=(a:number)=>a*180/Math.PI;
export function syncOriginalPumpArt(root:Root|undefined,v:PumpView|undefined){
 if(!root)return false;
 if(presented.has(root)&&presented.get(root)===v)return !!v;
 const cap=root.findByName('pump-removable-maintenance-lid'),block=root.findByName('pump-blockage-stones'),reset=root.findByName('pump-reset-iron-lever'),needle=root.findByName('pump-pressure-needle'),crank=root.findByName('pump-mechanical-hand-crank'),ruler=root.findByName('pump-water-ruler-moving-pointer'),water=root.findByName('pump-gallery-live-water-surface');
 if(!cap||!block||!reset||!needle||!crank||!ruler||!water)return false;
 cap.enabled=!v||v.stage!=='cover-open'&&v.stage!=='blockage-cleared';block.enabled=v?.stage==='cover-open';
 reset.setLocalEulerAngles(0,0,degrees(v?.stage==='running'?-.25:.41));
 needle.setLocalEulerAngles(0,0,degrees(Math.PI*((v?.water??1)-.5)*.85));
 crank.setLocalEulerAngles(0,0,degrees((v?.pumpedMs??0)/1000*Math.PI*1.3));
 ruler.setLocalPosition(0,v?v.water*1.45:1.49,0);
 water.setLocalPosition(0,v?-.18+v.water*1.66:1.48,-17.38);
 root.findComponents?.('light').forEach((light,i)=>{light.enabled=!!v&&i<2;});
 presented.set(root,v);return !!v;
}
