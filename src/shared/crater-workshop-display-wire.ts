/** Read-only original workshop projection. No request lease, identity or grant. */
export const craterDisplayRange=12;
export const craterDisplayIntervalMs=350;
export const craterDisplayMaxAgeMs=1000;
export type CraterWorkshopFrame={dayIndex:number;bellows:{pressure:number;stroke:number;heldMs:number;cast:boolean;inBand:boolean};calibration:{angles:number[];locked:boolean[]};scale:{kg:number};sorting:{bins:{stardust:number;scrap:number;rubble:number}};track:{thrown:boolean}};
export type CraterDisplayPack={cores:{stardust:number;scrap:number;rubble:number};held:{id:number;kind:'stardust'|'scrap'|'rubble'}|null;canEquip:('stardust'|'scrap'|'rubble')[]};
export type CraterDisplaySnapshot={revision:number;workshop:CraterWorkshopFrame;pack:CraterDisplayPack};
const kinds=['stardust','scrap','rubble'] as const;
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const uint=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const range=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function parseCraterDisplaySnapshot(x:unknown):CraterDisplaySnapshot|undefined{
 if(!obj(x)||!uint(x.revision)||!obj(x.workshop)||!obj(x.pack))return;
 const w=x.workshop,p=x.pack,b=w.bellows,c=w.calibration,s=w.scale,t=w.track,k=w.sorting;
 if(!uint(w.dayIndex)||!obj(b)||!range(b.pressure,0,1)||!range(b.stroke,0,1)||!uint(b.heldMs)||typeof b.cast!=='boolean'||typeof b.inBand!=='boolean'||
 !obj(c)||!Array.isArray(c.angles)||c.angles.length!==3||!c.angles.every(a=>range(a,-2*Math.PI,2*Math.PI))||!Array.isArray(c.locked)||c.locked.length!==3||!c.locked.every(v=>typeof v==='boolean')||
 !obj(s)||!range(s.kg,0,18)||!obj(t)||typeof t.thrown!=='boolean'||!obj(k)||!obj(k.bins)||!obj(p.cores)||!Array.isArray(p.canEquip))return;
 const bins=k.bins,cores=p.cores,held=p.held;
 if(!kinds.every(i=>uint(bins[i])&&uint(cores[i]))||held!==null&&(!obj(held)||!uint(held.id)||held.id===0||!kinds.includes(held.kind as typeof kinds[number])))return;
 const canEquip=kinds.filter(i=>held===null&&(cores[i] as number)>0);
 if(p.canEquip.length!==canEquip.length||!canEquip.every((i,j)=>p.canEquip instanceof Array&&p.canEquip[j]===i))return;
 return {revision:x.revision,workshop:{dayIndex:w.dayIndex,bellows:{pressure:b.pressure,stroke:b.stroke,heldMs:b.heldMs,cast:b.cast,inBand:b.inBand},calibration:{angles:[...c.angles],locked:[...c.locked]},scale:{kg:s.kg},sorting:{bins:{stardust:bins.stardust as number,scrap:bins.scrap as number,rubble:bins.rubble as number}},track:{thrown:t.thrown}},pack:{cores:{stardust:cores.stardust as number,scrap:cores.scrap as number,rubble:cores.rubble as number},held:held===null?null:{id:held.id as number,kind:held.kind as typeof kinds[number]},canEquip}};
}
type Foot={east:number;north:number;height:number};
export function craterDisplayNear(foot:Foot,sites:readonly {center:Foot}[]){
 return sites.some(({center:c})=>Math.hypot(foot.east-c.east,foot.north-c.north,foot.height-c.height)<=craterDisplayRange);
}
export function createCraterDisplayReader(now:()=>number){
 let revision=-1,sequence=0,receivedAt=-Infinity,state:(CraterDisplaySnapshot&{domain:'west';receivedAt:number})|undefined;
 function clear(){revision=-1;sequence=0;receivedAt=-Infinity;state=undefined;}
 function receive(m:Record<string,unknown>,domain:string,rev:number){
  if(domain!=='west'||m.domainRevision!==rev||!uint(m.sequence)||m.sequence===0||revision===rev&&m.sequence<=sequence)return false;
  const next=m.state===null?undefined:parseCraterDisplaySnapshot(m.state);
  if(m.state!==null&&!next||next&&state&&revision===rev&&next.revision<state.revision)return false;
  revision=rev;sequence=m.sequence;receivedAt=now();state=next?{...next,domain:'west',receivedAt}:undefined;return true;
 }
 return {clear,receive,read(domain:string,rev:number){const age=now()-receivedAt;return domain==='west'&&revision===rev&&state&&Number.isFinite(age)&&age>=0&&age<=craterDisplayMaxAgeMs?state:undefined;}};
}
