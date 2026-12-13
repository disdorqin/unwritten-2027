import {skyDreamResidentStations,skyDreamResidentAt,type SkyDreamResident} from '../../../shared/sky-dream-residents';

type State=Readonly<{revision:number;active:boolean;mask:number}>;
type Dialogue=Readonly<{who:SkyDreamResident;handoff:boolean;lines:readonly string[];ticket:string;revision:number}>;
type Intent={action:'begin'|'cancel'}|{action:'finish';ticket:{id:string}};
const maskOK=(m:unknown):m is number=>typeof m==='number'&&Number.isInteger(m)&&(m>=0&&m<=7||m===15);
const resident=(v:unknown):v is SkyDreamResident=>skyDreamResidentStations.some(([name])=>name===v);
export function createSkyDreamBridge(send:(s:string)=>boolean){
 let domain='',revision=-1,connected=false,state:State|undefined,dialogue:Dialogue|undefined;
 const reset=()=>{state=undefined;dialogue=undefined;};
 function join(d:string,r:number){domain=d;revision=r;connected=true;reset();}
 function disconnect(){connected=false;reset();}
 function receive(m:Record<string,unknown>){
  if(!connected||domain!=='sky'||m.domainRevision!==revision||m.type!=='event')return false;
  if(m.kind==='sky-dream-state'){
   if(typeof m.active!=='boolean'||!maskOK(m.mask))return false;
   state=Object.freeze({revision,active:m.active,mask:m.mask});dialogue=undefined;return true;
  }
  if(m.kind!=='sky-dream-dialogue'||!state?.active||!resident(m.who)||typeof m.handoff!=='boolean'||m.review!=='candidate'||
    !Array.isArray(m.lines)||m.lines.length<1||m.lines.length>8||!m.lines.every(x=>typeof x==='string'&&x.length>0&&x.length<=300))return false;
  const ticket=(m.ticket as {id?:unknown}|undefined)?.id;
  if(typeof ticket!=='string'||!/^[0-9a-f]{48}$/.test(ticket))return false;
  dialogue=Object.freeze({who:m.who,handoff:m.handoff,lines:Object.freeze([...m.lines] as string[]),ticket,revision});
  return true;
 }
 function request(intent:Intent){
  if(!connected||domain!=='sky'||!state?.active)return false;
  if(intent.action==='finish'&&(!dialogue||dialogue.ticket!==intent.ticket.id))return false;
  if(intent.action==='begin'&&dialogue)return false;
  const ok=send(JSON.stringify({type:'event',kind:'sky-dream-dialogue',domainRevision:revision,intent}));
  if(ok&&intent.action!=='begin')dialogue=undefined;
  return ok;
 }
 return {join,disconnect,receive,request,state:()=>state,dialogue:()=>dialogue};
}
/** Hint only; server verifies certified feet, visit history and mask CAS. */
export function skyDreamOffer(state:State|undefined,foot:{east:number;north:number;height:number}){
 if(!state?.active||state.mask===15)return;
 const who=skyDreamResidentAt(foot.east,foot.height-750,-foot.north);
 if(!who)return;
 const bit=1<<skyDreamResidentStations.findIndex(([name])=>name===who);
 return !(state.mask&bit)||who==='陈星垣'&&state.mask===7?who:undefined;
}
