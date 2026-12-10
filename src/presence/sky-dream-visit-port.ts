import type {GuestCheckpoint} from './anonymous-guest-ledger.js';

/** Binds resident-walk geometry to the one durable story-event owner. The
 * geometry callback is never consulted while the global dream is closed. */
export function createSkyDreamVisitPort(p:{
 active:()=>boolean;
 visit:(id:string,owner:object,foot:NonNullable<GuestCheckpoint['foot']>)=>0|1|2|4;
}){
 return (id:string,owner:object,foot:NonNullable<GuestCheckpoint['foot']>):0|1|2|4=>{
  try{return p.active()===true?p.visit(id,owner,foot):0;}catch{return 0;}
 };
}
