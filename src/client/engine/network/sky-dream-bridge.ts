import {skyDreamResidentStations,type SkyDreamResident} from '../../../shared/sky-dream-residents';
export type SkyDreamView=Readonly<{active:boolean;mask:number;revision:number}>;
export type SkyDreamConversation=Readonly<{who:SkyDreamResident;handoff:boolean;lines:readonly string[];ticket:Readonly<{id:string}>;revision:number}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function createSkyDreamBridge(){
 let domain='',revision=-1,view:SkyDreamView|undefined,conversation:SkyDreamConversation|undefined;
 let awaiting=false;
 function reset(d='',r=-1){domain=d;revision=r;view=undefined;conversation=undefined;awaiting=false;}
 function receive(m:Record<string,unknown>){
  if(domain!=='sky'||m.type!=='event'||m.domainRevision!==revision)return false;
  if(m.kind==='sky-dream-state'){
   if(typeof m.active!=='boolean'||typeof m.mask!=='number'||!Number.isInteger(m.mask)||!(m.mask>=0&&m.mask<=7||m.mask===15)||view&&(m.mask&view.mask)!==view.mask)return false;
   view=Object.freeze({active:m.active,mask:m.mask,revision});if(!view.active||view.mask===15){conversation=undefined;awaiting=false;}return true;
  }
  if(m.kind!=='sky-dream-dialogue'||!view?.active||!awaiting||conversation||m.review!=='candidate'||typeof m.handoff!=='boolean'||!skyDreamResidentStations.some(r=>r[0]===m.who)||!Array.isArray(m.lines)||m.lines.length<1||m.lines.length>12||!m.lines.every(l=>typeof l==='string'&&l.length>0&&l.length<=500)||!object(m.ticket)||Object.keys(m.ticket).length!==1||typeof m.ticket.id!=='string'||!/^[a-f0-9]{48}$/.test(m.ticket.id))return false;
  if(m.handoff&&(m.who!=='陈星垣'||view.mask!==7))return false;
  awaiting=false;conversation=Object.freeze({who:m.who as SkyDreamResident,handoff:m.handoff,lines:Object.freeze([...m.lines]),ticket:Object.freeze({id:m.ticket.id}),revision});return true;
 }
 const send=(intent:object,dispatch:(s:string)=>boolean)=>dispatch(JSON.stringify({type:'event',kind:'sky-dream-dialogue',domainRevision:revision,intent}));
 return {reset,receive,view:()=>view,conversation:()=>conversation,
  begin(dispatch:(s:string)=>boolean){if(!view?.active||conversation)return false;awaiting=send({action:'begin'},dispatch);return awaiting;},
  finish(dispatch:(s:string)=>boolean){if(!conversation||!view?.active)return false;const sent=send({action:'finish',ticket:conversation.ticket},dispatch);if(sent)conversation=undefined;return sent;},
  cancel(dispatch:(s:string)=>boolean){const had=!!conversation||awaiting;conversation=undefined;awaiting=false;return had&&send({action:'cancel'},dispatch);}
 };
}
