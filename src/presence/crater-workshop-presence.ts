import {createCraterWorkshopView} from './crater-workshop-view.js';
import {mountCraterWorkshop} from './mounted-crater-workshop.js';
type Options=Omit<Parameters<typeof mountCraterWorkshop>[0],'view'>&{
 accepted:Parameters<typeof createCraterWorkshopView>[1];domainRevision:()=>number;send:(frame:unknown)=>void;
};
const requestPattern=/^[a-zA-Z0-9_-]{1,64}$/;
const exact=(m:Record<string,unknown>,keys:string[],optional:string[]=[])=>keys.every(k=>Object.hasOwn(m,k))&&Object.keys(m).every(k=>keys.includes(k)||optional.includes(k));
/** One authenticated connection, one accepted movement anchor and one store.
 * View prepares a short lease; action consumes it. A client supplies angles,
 * never coordinates, item counts, station, day, elapsed time or grant. */
export function createCraterWorkshopPresence(o:Options){
 const view=createCraterWorkshopView(o.now,o.accepted),workshop=mountCraterWorkshop({...o,view});
 type Receipt={type:'crater-workshop-receipt';requestId:string;accepted:boolean;station:string|null;beforeRevision:string;revision:string;reason?:string};
 const receipts=new Map<string,Receipt>();
 let pending:{id:string;revision:string;domainRevision:number;station:string|null}|undefined;
 const snapshot=()=>{const f=workshop.read();if(!f)return;const p=f.pose;const target=o.aim.aimControl(p,p.heading,p.pitch,p.eyeHeight);return {revision:f.revision,station:target?.station??null,workshop:f.workshop,held:f.held};};
 const sendReceipt=(r:Receipt)=>{receipts.set(r.requestId,r);while(receipts.size>64)receipts.delete(receipts.keys().next().value!);o.send(r);};
 function event(m:Record<string,unknown>){
  if(typeof m.requestId!=='string'||!requestPattern.test(m.requestId)||m.type!=='event')return false;
  const id=m.requestId;
  if(m.kind==='crater-workshop-view'){
   if(!exact(m,['type','kind','requestId','domainRevision','sequence','heading','pitch'])||m.domainRevision!==o.domainRevision()||!o.mounted())return false;
   if(receipts.has(id)){o.send(receipts.get(id));return true;}
   pending=undefined;view.clear();
   if(typeof m.sequence!=='number'||typeof m.heading!=='number'||typeof m.pitch!=='number'||!view.record(m.sequence,m.heading,m.pitch))return false;
   const f=snapshot();if(!f)return false;
   pending={id,revision:f.revision,domainRevision:o.domainRevision(),station:f.station};
   o.send({type:'crater-workshop-view',requestId:id,domainRevision:pending.domainRevision,...f});return true;
  }
  if(m.kind!=='crater-workshop-action'&&m.kind!=='crater-workshop-carry')return false;
  if(m.kind==='crater-workshop-action'&&!exact(m,['type','kind','requestId','revision','domainRevision'],['reverse']))return false;
  if(m.kind==='crater-workshop-carry'&&!exact(m,['type','kind','requestId','revision','domainRevision','operation'],['mineral']))return false;
  if(m.domainRevision!==o.domainRevision())return false;
  const old=receipts.get(id);if(old){o.send(old);return old.accepted;}
  const lease=pending,f=snapshot();pending=undefined;
  const reject=(reason:string)=>{sendReceipt({type:'crater-workshop-receipt',requestId:id,accepted:false,station:lease?.station??null,beforeRevision:typeof m.revision==='string'&&m.revision.length<=192?m.revision:'',revision:f?.revision??'',reason});return false;};
  if(!lease||lease.id!==id||!f||m.revision!==lease.revision||lease.revision!==f.revision||lease.domainRevision!==o.domainRevision()||lease.station!==f.station)return reject('stale-view');
  let accepted=false;
  try{
   if(m.kind==='crater-workshop-action'){
    if(!lease.station||m.reverse!==undefined&&typeof m.reverse!=='boolean')return reject('invalid-control');
    accepted=workshop.activate(lease.revision,m.reverse===true);
   }else if(m.operation==='equip-existing-core'&&typeof m.mineral==='string'&&['stardust','scrap','rubble'].includes(m.mineral)){
    accepted=workshop.carry(lease.revision,{kind:'equip-existing-core',mineral:m.mineral as 'stardust'|'scrap'|'rubble'});
   }else if(m.operation==='return-carried-core'&&m.mineral===undefined)accepted=workshop.carry(lease.revision,{kind:'return-carried-core'});
   else return reject('invalid-carry');
  }catch{return reject('transaction-failed');}
  if(!accepted)return reject('refused');
  const next=snapshot();
  // The accepted transaction has already persisted. Never repeat it if a
  // later view expiry prevents a new projection.
  const committedStock=o.store.craterStock(o.owner)?.revision;
  const committedRevision=next?.revision??lease.revision.slice(0,lease.revision.lastIndexOf('/')+1)+committedStock;
  sendReceipt({type:'crater-workshop-receipt',requestId:id,accepted:true,station:lease.station,beforeRevision:lease.revision,revision:committedRevision});
  if(next)o.send({type:'crater-workshop-state',domainRevision:o.domainRevision(),...next});
  return true;
 }
 return {event,clear(){view.clear();pending=undefined;}};
}
