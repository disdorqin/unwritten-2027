import {LAYERID_WORLD,type Application,type MeshInstance} from 'playcanvas';
import {mountOriginalCraterStation,type OriginalCraterStation} from './original-crater-workshop-display';
import {originalCraterStationPins} from '../../../shared/original-crater-workshop-pins';
import {originalCraterWorkshopSites as sites} from '../../../shared/original-crater-workshop-sites';
import {createWorkshopAim} from '../../../shared/crater-workshop-aim';
import type {DomainLoader} from './domain-loader';
import type {CraterDisplaySnapshot} from '../../../shared/crater-workshop-display-wire';
type Frame=CraterDisplaySnapshot&{receivedAt:number;domain:string};
type Mounted=Awaited<ReturnType<typeof mountOriginalCraterStation>>;
type Entry={dispose:()=>void;mounted?:Mounted;show:(value:boolean)=>void;lastFrame?:Frame};
const aim=createWorkshopAim(sites);
export function createOriginalCraterWorkshopRuntime(app:Application,loader:DomainLoader,report:(e:unknown)=>void){
 const live=new Map<OriginalCraterStation,Entry>(),retry=new Map<string,number>();
 const worldLayer=app.scene.layers.getLayerById(LAYERID_WORLD);
 if(!worldLayer)throw Error('missing workshop world render layer');
 const layer=worldLayer;
 let active=false,closed=false;
 function begin(site:typeof sites[number]){
  const id=site.id,pin=originalCraterStationPins[id],owner=site.owner;
  let reservation:ReturnType<DomainLoader['reserveScopedVisual']>;
  try{reservation=loader.reserveScopedVisual(owner,pin);}catch(e){report(e);retry.set(id,performance.now()+3000);return;}
  const abort=new AbortController();
  let retired=false,untrack:()=>void=()=>{},draws:MeshInstance[]=[],shown=false,attached=false;
  const gateLayer={addMeshInstances(items:MeshInstance[]){draws=items;attached=true;if(shown)layer.addMeshInstances(items);},
   removeMeshInstances(items:MeshInstance[]){if(shown&&attached)layer.removeMeshInstances(items);attached=false;draws=[];}};
  const e:Entry={
   show(value){if(retired||shown===value)return;shown=value;if(attached){if(value)layer.addMeshInstances(draws);else layer.removeMeshInstances(draws);}},
   dispose(){if(retired)return;retired=true;abort.abort();untrack();e.mounted?.dispose();reservation.release();if(live.get(id)===e)live.delete(id);}
  };
  live.set(id,e);
  try{untrack=loader.trackScopedCompanion(owner,e.dispose);}catch(error){e.dispose();report(error);return;}
  void (async()=>{
   const r=await fetch(pin.uri+'?v='+pin.sha256,{signal:abort.signal});if(!r.ok)throw Error('workshop HTTP '+r.status);
   const bytes=await r.arrayBuffer();abort.signal.throwIfAborted();if(bytes.byteLength!==pin.bytes)throw Error('workshop byte length mismatch');
   const b=JSON.parse(new TextDecoder().decode(bytes)).site;
   if(b.id!==site.id||JSON.stringify(b.center)!==JSON.stringify(site.center)||JSON.stringify(b.foot)!==JSON.stringify(site.foot)||JSON.stringify(b.target)!==JSON.stringify(site.target)||b.yaw!==site.yaw)throw Error('workshop survey mismatch');
   const m=await mountOriginalCraterStation(id,bytes,app.graphicsDevice,app.root,gateLayer);
   if(retired||closed||loader.getSlot(owner)?.state!=='mounted'){m.dispose();e.dispose();return;}
   e.mounted=m;e.show(active);
  })().catch(error=>{const cancelled=retired||abort.signal.aborted;e.dispose();if(!cancelled){report(error);retry.set(id,performance.now()+3000);}});
 }
 function clear(){for(const e of [...live.values()])e.dispose();}
 function sync(enabled:boolean,domain:string,now:number,frame:Frame|undefined){
  if(closed)return;
  active=enabled&&domain==='west';
  if(!active){if(live.size)clear();return;}
  // At most one allocation starts per host update, all drawing is owner-bound.
  // Do not scan the rest of the world or publish any additional foot traffic.
  for(const s of sites){
   const e=live.get(s.id);
   if(e&&loader.getSlot(s.owner)?.state!=='mounted')e.dispose();
  }
  if(![...live.values()].some(e=>!e.mounted)){
   const s=sites.find(s=>!live.has(s.id)&&loader.getSlot(s.owner)?.state==='mounted'&&now>=(retry.get(s.id)??0));
   if(s)begin(s);
  }
  for(const e of live.values())if(e.mounted&&e.lastFrame!==frame){e.mounted.project(frame,'west',now);e.lastFrame=frame;}
 }
 function offer(p:{east:number;north:number;height:number;yaw:number;pitch:number;grounded:boolean},frame:Frame|undefined){
  if(!active||!frame||!p.grounded)return;
  const target=aim.aimControl(p,p.yaw,p.pitch,1.6);
  const site=target&&sites.find(s=>s.id===target.station);
  if(!site||!live.get(site.id)?.mounted||loader.getSlot(site.owner)?.state!=='mounted')return;
  return {site,target};
 }
 return {sync,offer,clear,dispose(){closed=true;clear();},diagnostics:()=>({mounted:[...live].filter(([,e])=>!!e.mounted).map(([id])=>id),pending:[...live].filter(([,e])=>!e.mounted).map(([id])=>id),budget:loader.scopedVisualBudgetDiagnostics})};
}
