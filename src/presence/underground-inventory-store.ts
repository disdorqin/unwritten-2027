import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { UndergroundMiningReward, UndergroundMiningState } from './underground-mining.js';

type Inventory = { pickaxe:boolean; fragments:Record<string,number>; cores:Record<string,number> };
type State = { version:1; mining:UndergroundMiningState; players:Record<string,Inventory> };
const principal=(id:string)=>/^[a-f0-9]{32}$/.test(id);
const mineral=(id:string)=>/^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
const empty=():State=>({version:1,mining:{deposits:[],cores:[],players:[]},players:{}});
/** Used under the anonymous guest ledger's existing single-writer lock. World
 * mining state and player credits share one atomic rename, never two files. */
export function createUndergroundInventoryStore(dir:string){
 const file=join(dir,'underground-inventory-v1.json');
 let state:State=existsSync(file)?JSON.parse(readFileSync(file,'utf8')) as State:empty();
 function valid(s:State){
  return !!s&&s.version===1&&!!s.mining&&Array.isArray(s.mining.deposits)&&Array.isArray(s.mining.cores)&&Array.isArray(s.mining.players)&&
   !!s.players&&typeof s.players==='object'&&Object.entries(s.players).every(([id,p])=>principal(id)&&typeof p.pickaxe==='boolean'&&
    [p.fragments,p.cores].every(b=>!!b&&typeof b==='object'&&Object.entries(b).every(([k,v])=>mineral(k)&&Number.isSafeInteger(v)&&v>=0)));
 }
 if(!valid(state))throw Error('Invalid underground inventory state');
 function save(next:State){
  if(!valid(next))throw Error('Invalid underground inventory transaction');
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{writeFileSync(tmp,JSON.stringify(next),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);state=next;}
  catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}
 }
 function bag(s:State,id:string){return s.players[id]??(s.players[id]={pickaxe:false,fragments:{},cores:{}});}
 return {
  mining:()=>structuredClone(state.mining),
  inventory(id:string){if(!principal(id))return;return structuredClone(state.players[id]??{pickaxe:false,fragments:{},cores:{}});},
  async grantPickaxeOnce(id:string){
   if(!principal(id))return 'rejected' as const;
   if(state.players[id]?.pickaxe)return 'already-granted' as const;
   const next=structuredClone(state);bag(next,id).pickaxe=true;save(next);return 'granted' as const;
  },
  commitMiningAndInventory(id:string,mining:UndergroundMiningState,reward?:UndergroundMiningReward){
   if(!principal(id)||reward&&(!mineral(reward.mineral)||!Number.isSafeInteger(reward.amount)||reward.amount<1||
    !['fragment','core'].includes(reward.kind)))return false;
   const next=structuredClone(state);next.mining=structuredClone(mining);
   if(reward){const b=bag(next,id),items=reward.kind==='fragment'?b.fragments:b.cores;
    const count=(items[reward.mineral]??0)+reward.amount;if(!Number.isSafeInteger(count))return false;items[reward.mineral]=count;}
   save(next);return true;
  },
 };
}
