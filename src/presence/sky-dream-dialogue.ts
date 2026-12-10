import {skyDreamResidentAt,skyDreamResidentStations,type SkyDreamResident} from '../shared/sky-dream-residents.js';
/** Stored mask: each of the three original conversations; then stationmaster's
 * separate handoff. No mask on its own grants flight, passage or equipment. */
export const validSkyDreamMask=(x:unknown):x is number=>typeof x==='number'&&Number.isInteger(x)&&(x>=0&&x<=7||x===15);
type Scene=Readonly<{principal:string;revision:number;dream:boolean;domain:string;certified:boolean;x:number;y:number;z:number}>;
type Ports={
 scene(owner:object):Scene|undefined;
 read(owner:object,principal:string):number|undefined;
 /** CAS on existing guest row; guards must run synchronously with the write. */
 commit(owner:object,principal:string,before:number,after:number,guard:()=>boolean):boolean;
 /** Existing server's presentation receipt, NOT a client 'heard' bit. */
 finished(owner:object,ticket:object):boolean;
 /** Accepted walking visits to observatory, star platform and giant-tree root. */
 walkedAll(owner:object,principal:string):boolean;
};
export function createSkyDreamDialogue(h:Ports){
 const open=new WeakMap<object,{ticket:object;id:string;revision:number;who:SkyDreamResident;before:number;after:number}>();
 const at=(p:Scene|undefined)=>p?.certified&&p.dream&&p.domain==='sky'?skyDreamResidentAt(p.x,p.y,p.z):undefined;
 return {
  /** Called by ordinary explicit interact. Ticket is a private presentation handle. */
  begin(owner:object){open.delete(owner);const s=h.scene(owner),who=at(s);if(!s||!who)return;
   const before=h.read(owner,s.principal);if(!validSkyDreamMask(before))return;
   const bit=1<<skyDreamResidentStations.findIndex(r=>r[0]===who);
   const handoff=who==='陈星垣'&&before===7&&h.walkedAll(owner,s.principal);
   const after=before|(handoff?8:bit);if(before===after)return;
   const ticket={};open.set(owner,{ticket,id:s.principal,revision:s.revision,who,before,after});
   return {ticket,who,handoff};},
  /** Only the matching server-delivered final line can complete the transition. */
  finish(owner:object,ticket:object){const p=open.get(owner);if(!p||p.ticket!==ticket)return false;
   const guard=()=>{const s=h.scene(owner);return s?.principal===p.id&&s.revision===p.revision&&at(s)===p.who&&
    (p.after!==15||h.walkedAll(owner,p.id))&&h.finished(owner,ticket);};
   if(!guard())return false;
   open.delete(owner);return h.commit(owner,p.id,p.before,p.after,guard);},
  cancel(owner:object){open.delete(owner);}
 };
}
