import {stepCraterMachines,validCraterMachines,type CraterMachines,type MachineIntent} from './crater-workshop-machines.js';
// Same anonymous-ledger single-writer transaction as mining reward and the player's
// pack. The caller must provide a cloned draft and persist only an accepted change.
import {createScale,createSorting,sortBasketCapacity,type OreKind} from '../../tools/voxel-tavern/town-blockout/town-crater-surface-play.js';
const kinds=['stardust','scrap','rubble'] as const;
type Lump={id:number;kind:OreKind};
export type CraterStock={machines?:CraterMachines;revision:number;lastId:number;hands:Record<string,Lump>;bins:Record<OreKind,number>;scaleKg:number};
export type StockIntent={kind:'equip-existing-core';mineral:OreKind}|{kind:'return-carried-core'|'weigh-carried-lump'}|{kind:'sort-carried-lump';bin:OreKind};
type Draft={players:Record<string,{cores:Record<string,number>}>;craterStock?:CraterStock};
const uint=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0;
const principal=(s:string)=>/^[0-9a-f]{32}$/.test(s);
const fresh=():CraterStock=>({revision:0,lastId:0,hands:{},bins:{stardust:0,scrap:0,rubble:0},scaleKg:0});
export function validCraterStock(s:CraterStock|undefined){
 if(s===undefined)return true;
 if(!s||!validCraterMachines(s.machines)||!uint(s.revision)||!uint(s.lastId)||s.lastId>s.revision||!Number.isFinite(s.scaleKg)||s.scaleKg<0||s.scaleKg>18||!s.bins||!s.hands||
  !kinds.every(k=>uint(s.bins[k])&&s.bins[k]<=sortBasketCapacity))return false;
 const ids=new Set<number>();return Object.entries(s.hands).every(([id,l])=>{if(!principal(id)||!l||!kinds.includes(l.kind)||!uint(l.id)||!l.id||l.id>s.lastId||ids.has(l.id))return false;ids.add(l.id);return true;});
}
export function applyCraterStock(d:Draft,id:string,revision:number,intent:StockIntent){
 if(!principal(id)||!intent||!validCraterStock(d.craterStock))return false;
 const s=d.craterStock??fresh(),bag=d.players[id]?.cores,l=s.hands[id];
 if(!bag||revision!==s.revision||revision>=Number.MAX_SAFE_INTEGER)return false;
 switch(intent.kind){
 case 'equip-existing-core':{const k=intent.mineral;if(l||!kinds.includes(k)||!uint(bag[k])||bag[k]<1)return false;
  bag[k]--;s.hands[id]={kind:k,id:++s.lastId};break;}
 case 'return-carried-core':if(!l||!uint(bag[l.kind]??0)||(bag[l.kind]??0)>=Number.MAX_SAFE_INTEGER)return false;
  bag[l.kind]=(bag[l.kind]??0)+1;delete s.hands[id];break;
 case 'weigh-carried-lump':if(!l)return false;s.scaleKg=createScale().weigh(l.id).kg;break;
 case 'sort-carried-lump':{if(!l||!kinds.includes(intent.bin))return false;const sorting=createSorting();
  for(let i=0;i<s.bins[intent.bin];i++)sorting.place(intent.bin,intent.bin);
  if(sorting.place(l.kind,intent.bin)!=='sorted')return false;
  s.bins[intent.bin]++;delete s.hands[id];break;}
 default:return false;
 }
 s.revision++;d.craterStock=s;return true;
}
export function readCraterStock(d:Draft,id:string){if(!principal(id))return;const s=d.craterStock??fresh();
 return {revision:s.revision,held:s.hands[id]?{...s.hands[id]}:null,bins:{...s.bins},scaleKg:s.scaleKg};}

export function applyCraterMachine(d:Draft,id:string,revision:number,day:number,at:number,intent:MachineIntent){
 if(!principal(id)||!validCraterStock(d.craterStock)||!intent)return false;
 const s=d.craterStock??fresh();if(revision!==s.revision||revision>=Number.MAX_SAFE_INTEGER)return false;
 const machines=stepCraterMachines(s.machines,day,at,intent);if(!machines)return false;
 s.machines=machines;s.revision++;d.craterStock=s;return true;
}
export function readCraterMachines(d:Draft,day:number,at:number){return stepCraterMachines(d.craterStock?.machines,day,at);}
