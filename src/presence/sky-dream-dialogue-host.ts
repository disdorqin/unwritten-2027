/** Mount adapter for the original Sky City dream conversations.
 *
 * This is the D-owned, fail-closed glue between the already-authored
 * `createSkyDreamDialogue` state machine and the authoritative guest ledger.
 * It deliberately performs NO presentation itself: the server owns the final
 * line delivery receipt, and a client 'heard' bit never advances the story.
 *
 * Single-writer note: this file is D domain. The server.ts message branches
 * that call `begin`/`finish`/`activate` are delivered to Solar as an executable
 * patch (tools/f4-handoff/close-d-host.patch); no public file is edited here.
 */
import {createSkyDreamDialogue,validSkyDreamMask} from './sky-dream-dialogue.js';

/** Wire shape. `begin` carries no client position: the server reads its own
 * certified foot. `finish` carries only the private ticket; the final line
 * must already have been delivered by the server to this same principal. */
export type SkyDreamDialogueIntent=
 |{action:'begin'}
 |{action:'finish';ticket:object}
 |{action:'cancel'};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function parseSkyDreamDialogueIntent(x:unknown):SkyDreamDialogueIntent|undefined{
 if(!obj(x))return;
 const keys=Object.keys(x).sort().join(',');
 if((x.action==='begin'||x.action==='cancel')&&keys==='action')return {action:x.action};
 if(x.action==='finish'&&keys==='action,ticket'&&obj(x.ticket))return {action:'finish',ticket:x.ticket};
 return;
}

type Scene=Readonly<{principal:string;revision:number;dream:boolean;domain:string;certified:boolean;x:number;y:number;z:number}>;
export type SkyDreamDialogueHostPorts={
 /** Authoritative per-owner context, never a client-supplied pose.
  * `local` is the certified foot converted into the sky district-local frame
  * by the wiring layer (which owns `skyCityApproachSite.toLocal`); the guest
  * ledger itself has no district transform. */
 context(owner:object):{principal:string;domain:string;revision:number;local:Readonly<{x:number;y:number;z:number}>;fresh:boolean;connected:boolean}|undefined;
 /** True only when the one-time dream presentation is active for this guest. */
 dreamActive(owner:object):boolean;
 readMask(owner:object,principal:string):number|undefined;
 commitMask(owner:object,principal:string,before:number,after:number,guard:()=>boolean):boolean;
 /** Server delivered the final authored line to this principal in this scene. */
 lineDelivered(owner:object,ticket:object):boolean;
 /** Accepted walks to observatory + star platform + giant-tree root. */
 walkedAll(owner:object,principal:string):boolean;
};

export function createSkyDreamDialogueHost(h:SkyDreamDialogueHostPorts){
 const engine=createSkyDreamDialogue({
  scene(owner:object):Scene|undefined{
   const c=h.context(owner);
   if(!c||!c.fresh||!c.connected||c.domain!=='sky'||!h.dreamActive(owner))return;
   if(![c.local.x,c.local.y,c.local.z].every(Number.isFinite))return;
   return {principal:c.principal,revision:c.revision,dream:true,domain:c.domain,certified:true,x:c.local.x,y:c.local.y,z:c.local.z};
  },
  read:(owner,id)=>h.readMask(owner,id),
  commit:(owner,id,b,a,g)=>h.commitMask(owner,id,b,a,g),
  finished:(owner,ticket)=>h.lineDelivered(owner,ticket),
  walkedAll:(owner,id)=>h.walkedAll(owner,id),
 });
 return {
  /** Returns the presentation handle when a conversation actually advances. */
  begin(owner:object){return engine.begin(owner);},
  finish(owner:object,ticket:object){return engine.finish(owner,ticket);},
  cancel(owner:object){engine.cancel(owner);},
  validMask:validSkyDreamMask,
 };
}
