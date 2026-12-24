/** Native 4.0 adapter for the original ice-palace rite frames. No local inventory
 * writer, clock, eligibility override or retry of a material mutation. */
import {isIcePalaceRite,type IcePalaceRite,type IcePalaceRiteState} from '../../../shared/ice-palace-rites';
type Pending={id:string;rite:IcePalaceRite;sentAt:number};
export function createIcePalaceRiteBridge(now:()=>number,id:()=>string){
 let enabled=false,view:IcePalaceRiteState|undefined,pending:Pending|undefined;
 let result:{rite:IcePalaceRite;accepted:boolean}|undefined;
 const expire=()=>{if(pending&&now()-pending.sentAt>=6000){result={rite:pending.rite,accepted:false};pending=undefined;}};
 const available=(rite:IcePalaceRite)=>!!view&&(rite==='lever'?view.leverAvailable:rite==='harvest'?view.harvestAvailable:view.solsticeRite==='ready');
 return {
  join(supported:boolean){enabled=supported;view=undefined;pending=undefined;result=undefined;},
  changeDomain(){view=undefined;pending=undefined;result=undefined;},
  read(){expire();return enabled&&view?{state:{...view},busy:!!pending,result}:undefined;},
  receive(raw:unknown){
   if(!enabled||!raw||typeof raw!=='object')return false;
   const m=raw as Record<string,unknown>;
   if(m.type==='ice-palace-rite'){
    const s=m.state as IcePalaceRiteState|undefined;
    if(!s||typeof s.frozen!=='boolean'||typeof s.leverAvailable!=='boolean'||typeof s.harvestAvailable!=='boolean'||!['closed','ready','completed'].includes(s.solsticeRite))return false;
    view={frozen:s.frozen,leverAvailable:s.leverAvailable,harvestAvailable:s.harvestAvailable,solsticeRite:s.solsticeRite};return true;
   }
   if(m.type==='ice-palace-rite-result'){
    expire();
    if(!pending||m.requestId!==pending.id||typeof m.accepted!=='boolean')return false;
    result={rite:pending.rite,accepted:m.accepted};pending=undefined;return true;
   }
   return false;
  },
  canRequest(rite:IcePalaceRite){expire();return enabled&&!pending&&available(rite);},
  request(rite:IcePalaceRite,send:(m:string)=>boolean){
   expire();if(!enabled||pending||!isIcePalaceRite(rite)||!available(rite))return false;
   const requestId=id();if(!/^[a-z0-9_-]{1,64}$/i.test(requestId))return false;
   pending={id:requestId,rite,sentAt:now()};result=undefined;
   if(send(JSON.stringify({type:'event',kind:'ice-palace-rite',requestId,rite})))return true;
   pending=undefined;return false;
  }
 };
}
