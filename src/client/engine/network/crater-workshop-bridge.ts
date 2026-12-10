/** Two-step request on the existing guest session. Never apply local
 * machine state, grant inventory, or retry an ambiguous committed action. */
export type CraterWorkshopStation='bellows'|'calibration'|'sorting'|'weighing'|'turnout';
export type CraterWorkshopAction={kind:'operate';station:CraterWorkshopStation;reverse?:boolean}|{kind:'equip';mineral:'stardust'|'scrap'|'rubble'}|{kind:'return'};
type Pose={east:number;north:number;height:number;yaw:number};
type Context={domain:string;revision:number;pose:Pose;allowed:boolean};
type Pending={id:string;revision:number;pose:Pose;action:CraterWorkshopAction;deadline:number;phase:'view'|'receipt';lease?:string};
const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
export const isCraterWorkshopEvent=(value:string|Uint8Array)=>{if(typeof value!=='string')return false;try{const m=JSON.parse(value);return m?.type==='event'&&['crater-workshop-view','crater-workshop-action','crater-workshop-carry'].includes(m.kind);}catch{return false;}};
const samePose=(a:Pose,b:Pose)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<=.015&&Math.abs(angle(a.yaw-b.yaw))<=.005;
export function createCraterWorkshopBridge(o:{now:()=>number;context:()=>Context;id:()=>string;send:(s:string)=>boolean;clearQueued:(id:string)=>void;result:(m:Record<string,unknown>)=>void}){
 let pending:Pending|undefined;
 function clear(){if(pending)o.clearQueued(pending.id);pending=undefined;}
 function current(){
  if(!pending)return;
  const c=o.context();
  if(!c.allowed||c.domain!=='west'||c.revision!==pending.revision||o.now()>pending.deadline||!samePose(c.pose,pending.pose)){clear();return;}
  return pending;
 }
 function request(action:CraterWorkshopAction,sequence:number,heading:number,pitch:number){
  if(current())return false;
  const c=o.context();
  if(!c.allowed||c.domain!=='west'||!Number.isInteger(sequence)||sequence<0||sequence>65535||!Number.isFinite(heading)||!Number.isFinite(pitch)||Math.abs(pitch)>Math.PI/2)return false;
  if(action.kind==='operate'&&!['bellows','calibration','sorting','weighing','turnout'].includes(action.station)||action.kind==='equip'&&!['stardust','scrap','rubble'].includes(action.mineral))return false;
  const id=o.id();
  pending={id,revision:c.revision,pose:{...c.pose},action,deadline:o.now()+1800,phase:'view'};
  if(!o.send(JSON.stringify({type:'event',kind:'crater-workshop-view',requestId:id,domainRevision:c.revision,sequence,heading:angle(heading),pitch}))){clear();return false;}
  return true;
 }
 function receive(m:Record<string,unknown>){
  const p=current();if(!p||m.requestId!==p.id)return false;
  if(m.type==='crater-workshop-receipt'){
   if(p.phase!=='receipt'||typeof m.accepted!=='boolean'||m.beforeRevision!==p.lease||typeof m.revision!=='string')return false;
   clear();o.result(m);return true;
  }
  if(m.type!=='crater-workshop-view'||p.phase!=='view'||m.domainRevision!==p.revision||typeof m.revision!=='string'||m.revision.length>192||!m.revision)return false;
  const a=p.action;
  if(a.kind==='operate'&&m.station!==a.station){clear();o.result({type:'crater-workshop-local-refusal',reason:'aim-changed'});return false;}
  const base={type:'event',requestId:p.id,domainRevision:p.revision,revision:m.revision};
  const msg=a.kind==='operate'?{...base,kind:'crater-workshop-action',...(a.reverse?{reverse:true}:{})}:a.kind==='equip'?{...base,kind:'crater-workshop-carry',operation:'equip-existing-core',mineral:a.mineral}:{...base,kind:'crater-workshop-carry',operation:'return-carried-core'};
  p.phase='receipt';p.lease=m.revision;
  if(!o.send(JSON.stringify(msg))){clear();return false;}
  return true;
 }
 return {request,receive,clear,busy:()=>!!current()};
}
