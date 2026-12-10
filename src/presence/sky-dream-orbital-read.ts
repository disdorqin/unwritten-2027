import type {GoalBStoredAssembly} from '../shared/goal-b-starport-assembly.js';
/** A reader over one existing writer; no clock sample or socket list from the
 * client. inventory.readAssembly().ignited is earned at the ignition footprint
 * with the authoritative first key + shared overlap minute, in its original CAS. */
type Active={principal:string;owner:object;domain:string;fresh:boolean;connected:boolean};
type Ports={
 active(id:string):Active|undefined;
 skyDreamFor(owner:object,id:string):number|undefined;
 readAssembly(id:string):GoalBStoredAssembly|undefined;
};
export function createSkyDreamOrbitalRead(p:Ports){
 return (id:string,direction:'enter'|'return')=>{
  if(direction!=='enter'&&direction!=='return')return false;
  try{
   const a=p.active(id);
   if(!a||a.principal!==id||!a.connected||!a.fresh||a.domain!==(direction==='enter'?'sky':'weiyang-hub')||
    p.skyDreamFor(a.owner,id)!==15)return false;
   const s=p.readAssembly(id);
   return !!s&&s.ignited===true&&Number.isSafeInteger(s.revision)&&s.revision>=4&&
    s.installed.length===3&&s.installed.includes('booster')&&s.installed.includes('snow-wing')&&s.installed.includes('navigation-core');
  }catch{return false;}
 };
}
