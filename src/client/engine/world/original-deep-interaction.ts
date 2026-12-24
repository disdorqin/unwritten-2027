/** Original source sockets, local-only presentation. The authenticated
 * underground action bridge and mounted server remain the only action owners. */
import {r30DeepFrames,r30LayerWorld} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {guardianTargets,isGuardianTargetActive} from '../../../shared/vault-guardian-protocol';
import {currentForgeOperation,type DeepGameplayView,type DeepGameplayIntent} from '../network/underground-deep-gameplay';
import type {ForgeOperation} from '../../../shared/underground-gameplay-protocol';
type Point=Readonly<{east:number;north:number;height:number}>;
type Pose=Point&Readonly<{yaw:number;grounded:boolean}>;
type Socket=Readonly<{foot:Point;aim:Point;node:string}>;
type Offer=Readonly<{label:string;intent:DeepGameplayIntent}>;
const city='underground/warrior-city',palace='underground/palace',crystal='underground/crystal';
const world=(layer:'minus165'|'minus190',e:number,n:number,h:number)=>r30LayerWorld(r30DeepFrames[layer],{east:e,north:n,height:h});
function socket(e:number,n:number,ae:number,an:number,ah:number,node:string):Socket{
 return Object.freeze({foot:world('minus165',e,n,0),aim:world('minus165',ae,an,ah),node});
}
// Original createWarriorForgeHall, local site (142,4.9,0).
// Test compares every point to the original live hall sockets.
export const originalForgeSockets:Readonly<Record<ForgeOperation,Socket>>=Object.freeze({
 'install-core':socket(144,10.25,144,11.46,1.97,'warrior-city-forge-hall'),
 place:socket(140,8.99,140,10,.8,'forge-stone-table'),
 stoke:socket(145.46,10.76,145.46,11.45,.83,'forge-bellows'),
 collect:socket(144,10.91,144,11.46,1.1,'forge-mouth'),
 fuel:socket(144,10.91,144,11.46,1.1,'forge-mouth'),
});
export const originalNavigationSocket:Socket=Object.freeze({foot:world('minus190',0,142.8,-2.4),aim:world('minus190',0,144,-1.38),node:'vault/navigation-core'});
const crystalFrame={east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682};
const crystalWorld=(e:number,n:number,h:number):Point=>({east:crystalFrame.east+Math.cos(crystalFrame.yaw)*e-Math.sin(crystalFrame.yaw)*n,north:crystalFrame.north+Math.sin(crystalFrame.yaw)*e+Math.cos(crystalFrame.yaw)*n,height:crystalFrame.height+h});
const crystalSocket:Socket={foot:crystalWorld(1.45,-7.8,-.064),aim:crystalWorld(1.29,-7.8,1.016),node:'crystal-gate-return-switch'};
const label:Record<ForgeOperation,string>={'install-core':'安装十二星石核心',place:'放入锻造材料',stoke:'鼓风加热',collect:'领取助推器',fuel:'补充星尘燃料'};
const distance=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const aim=(p:Pose,t:Point,range:number,angle=.35)=>{
 const de=t.east-p.east,dn=t.north-p.north,d=Math.hypot(de,dn),r=Math.hypot(de,dn,t.height-p.height-1.65);
 return r>=.001&&r<=range&&(d<=.2||(de*Math.sin(p.yaw)+dn*Math.cos(p.yaw))/d>=Math.cos(angle));
};
export function originalDeepInteraction(o:{
 domain:string;pose:Pose;view:DeepGameplayView|undefined;
 /** Must refer to actual ready mounted V/S and visible source entity. */
 mounted:(node:string,at:Point)=>boolean;
 certified:()=>boolean;
 cameraDirection:Point;
 requestId:()=>string;
 /** Deliberate stock-table donation; never fall through to a different action. */
 donateStored?:boolean;
}):Offer|undefined{
 const {domain,pose:p,view:v}=o;
 if(!v||!p.grounded||![p.east,p.north,p.height,p.yaw].every(Number.isFinite))return;
 const at=(s:Socket,reach=.85)=>distance(p,s.foot)<=reach&&aim(p,s.aim,2.6)&&o.mounted(s.node,s.aim);
 const stock=domain===city?v.forge?.stock:undefined;
 if(o.donateStored){
  if(stock&&stock.stored>0&&at(originalForgeSockets.place)&&o.certified())
   return {label:'E · 捐入公账 '+stock.stored+' 片',intent:{action:'material-stock',operation:'donate',requestId:o.requestId()}};
  return;
 }
 if(!o.certified())return;
 if(domain===city&&v.forge){
  const f=v.forge;
  // The original material ledger requires carried shards to be stored first.
  if(stock&&stock.carried>0&&at(originalForgeSockets.place))
   return {label:'E · 存入冰晶碎片 '+stock.carried+' 片',intent:{action:'material-stock',operation:'store',requestId:o.requestId()}};
  const op=currentForgeOperation(f);
  if(op&&at(originalForgeSockets[op]))return {label:'E · '+label[op],intent:{action:'forge',operation:op,expectedRevision:f.revision,socketId:'warrior-forge/'+op}};
 }
 if(domain===palace){
  if(v.vault?.open&&!v.vault.navigationClaimed&&at(originalNavigationSocket))return {label:'E · 领取导航核心',intent:{action:'vault',operation:'claim-navigation-core'}};
  const g=v.guardian;if(g?.pose!=='fighting')return;
  const d=o.cameraDirection,r=Math.hypot(d.east,d.north,d.height);
  if(!Number.isFinite(r)||Math.abs(r-1)>.001)return;
  const targets=guardianTargets.map(t=>{
   const w=r30LayerWorld(r30DeepFrames.minus190,t),de=w.east-p.east,dn=w.north-p.north,dh=w.height-p.height-1.65,length=Math.hypot(de,dn,dh);
   return {t,w,length,alignment:length>0?(de*d.east+dn*d.north+dh*d.height)/length:-1};
  }).filter(t=>t.alignment>=Math.cos(.14)&&isGuardianTargetActive(g,t.t)&&o.mounted(t.t.id,t.w)).sort((a,b)=>b.alignment-a.alignment);
  for(const {t,w,length} of targets){
   const pick=((g.stage===1||g.stage===2)&&t.kind==='joint'||g.stage===3&&t.kind==='stone-core'&&(g.coreWindow==='stone'||g.coreWindow==='both'));
   const snow=(g.stage===2&&t.kind==='armour'||g.stage===3&&t.kind==='ice-core'&&(g.coreWindow==='ice'||g.coreWindow==='both'));
   if(pick&&v.heldPickaxe&&aim(p,w,2.6)&&length<=2.6)return {label:'E · 挥镐攻击守卫',intent:{action:'guardian',operation:'strike',targetId:t.id}};
   if(snow&&(v.ammo??0)>0&&aim(p,w,18,.55))return {label:'E · 投掷雪球',intent:{action:'snow-combat',operation:'throw',direction:d}};
  }
 }
 if(domain===crystal&&v.crystalStage==='closed'&&Math.hypot(p.east-crystalSocket.foot.east,p.north-crystalSocket.foot.north)<=.9&&Math.abs(p.height-crystalSocket.foot.height)<=.3&&aim(p,crystalSocket.aim,2.6)&&o.mounted(crystalSocket.node,crystalSocket.aim))
  return {label:'E · 转动返程晶门开关',intent:{action:'crystal-gate',operation:'open-crystal',expectedRevision:0}};
}
