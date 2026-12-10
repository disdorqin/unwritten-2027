import {createWorkshopAim} from '../shared/crater-workshop-aim.js';
import {createCraterWorkshopRequest} from './crater-workshop-request.js';
import {createCraterWorkshopView} from './crater-workshop-view.js';
import {createCalibration,bellowsBand} from '../../tools/voxel-tavern/town-blockout/town-crater-surface-play.js';
import type {MachineIntent,CraterMachines} from './crater-workshop-machines.js';
import type {StockIntent,readCraterStock} from './crater-workshop-stock.js';
type View=ReturnType<typeof createCraterWorkshopView>;
type Store={craterStock(id:string):ReturnType<typeof readCraterStock>;
 craterMachines(day:number,at:number):CraterMachines|undefined;
 transactCraterStock(id:string,rev:number,i:StockIntent,guard:()=>boolean):boolean;
 transactCraterMachine(id:string,rev:number,day:number,at:number,i:MachineIntent,guard:()=>boolean):boolean;};
/** Scope to a single authenticated peer lifetime; disconnect discards view and this port.
 * The original frame/session/revision request bridge is reused. Only server clock,
 * accepted eye, original modeled target and the one current ledger are consulted. */
export function mountCraterWorkshop(o:{owner:string;session:string;aim:ReturnType<typeof createWorkshopAim>;view:View;store:Store;now:()=>number;day:()=>number;mounted:()=>boolean}){
 function read(){
  if(!o.session||!o.mounted())return;
  const v=o.view.read(),stock=o.store.craterStock(o.owner);if(!v||!stock)return;
  const day=o.day(),m=o.store.craterMachines(day,o.now());if(!m)return;
  const locks=createCalibration(day,m.angles).locked() as [boolean,boolean,boolean];
  return {...v,session:o.session,revision:o.session+'/'+v.at+'/'+stock.revision,receivedAt:v.at,
   stockRevision:stock.revision,held:stock.held,workshop:{dayIndex:day,bellows:{pressure:m.pressure,heldMs:m.heldMs,inBand:m.pressure>=bellowsBand.low&&m.pressure<=bellowsBand.high,cast:m.cast,stroke:m.pressure},
    calibration:{angles:m.angles,locked:locks},sorting:{bins:stock.bins},scale:{kg:stock.scaleKg},track:{thrown:m.thrown}}};
 }
 const activate=createCraterWorkshopRequest(o.aim,{now:o.now,accepted:read,applyIfCurrent:(_peer,revision,intent)=>{
  const f=read();if(!f||f.revision!==revision)return false;const guard=()=>read()?.revision===revision;
  return intent.kind==='weigh-carried-lump'||intent.kind==='sort-carried-lump'?
   o.store.transactCraterStock(o.owner,f.stockRevision,intent as StockIntent,guard):
   o.store.transactCraterMachine(o.owner,f.stockRevision,o.day(),o.now(),intent as MachineIntent,guard);
 }});
 return {read,activate:(revision:string,reverse=false)=>activate(o.owner,{revision,reverse}),
  carry:(revision:string,intent:Extract<StockIntent,{kind:'equip-existing-core'}>|{kind:'return-carried-core'})=>{
   const f=read();if(!f||f.revision!==revision||!intent||!['equip-existing-core','return-carried-core'].includes(intent.kind))return false;
   return o.store.transactCraterStock(o.owner,f.stockRevision,intent,()=>read()?.revision===revision);
  }};
}
