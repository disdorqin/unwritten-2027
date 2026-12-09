/** D19 single expedition/X01 first-piece host readback guard.
 * No clock, lease, actor movement, state machine, CAS, or permissions here.
 * Inputs must come from the one authorized host, never client assertions.
 * Caller must atomically recheck revision/occupancy before any actual apply. */
import type {ENH} from './system.ts';
export type ExpeditionOperation='depart'|'arrive'|'fold'|'unfold'|'gear-deploy'|'gear-retract'|'contact'|'lift'|'ramp-deploy'|'ramp-retract'|'walk-out'|'walk-in';
type Place='cockpit'|'cabin'|'ground'|'sweep'|'station';
type Station='berth'|'free-air-top'|'hover'|'contact';
export interface ExpeditionBinding {
 readonly shipId:string;readonly actorId:string;readonly tick:number;readonly generation:number;readonly revision:number;
 readonly graphRevision:string;readonly selectionDigest:string;
}
export interface ExpeditionHostReadback extends ExpeditionBinding{
 readonly role:'expedition';readonly site:'candidate-x01';readonly stance:Station;
 readonly localDatum:ENH;
 readonly selectedShipLeaseReady:boolean;readonly exactPoseVerified:boolean;readonly sweptHullClear:boolean;
 readonly hatch:'closed'|'open'|'moving';readonly pressureEqualized:boolean;
 readonly gearFraction:number;readonly rampFraction:number;readonly foldFraction:number;
 readonly moving:boolean;readonly sweepClear:boolean;
 readonly occupants:readonly {id:string;place:Place;acceptedFootENH:ENH|null}[];
 readonly controlOwner:string|null;readonly supportedWalkRoute:boolean;
}
export interface ExpeditionCatalog {
 readonly graphRevision:string;readonly selectionDigest:string;
 readonly berthENH:ENH;readonly freeAirTopENH:ENH;readonly hoverENH:ENH;readonly contactENH:ENH;
 readonly cockpitFootENH:ENH;readonly groundFootENH:ENH;
}
const id=(s:string)=>typeof s==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(s);
const hash=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const finite=(p:ENH)=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const near=(a:ENH,b:ENH,r:number)=>Math.hypot(...a.map((v,i)=>v-b[i]))<=r;
const operations:readonly ExpeditionOperation[]=['depart','arrive','fold','unfold','gear-deploy','gear-retract','contact','lift','ramp-deploy','ramp-retract','walk-out','walk-in'];
export function createExpeditionInterlockCatalog(c:ExpeditionCatalog){
 if(!id(c.graphRevision)||!hash(c.selectionDigest)||![c.berthENH,c.freeAirTopENH,c.hoverENH,c.contactENH,c.cockpitFootENH,c.groundFootENH].every(finite)
 ||!near(c.berthENH,[274,444,-6],1e-8)||!near(c.freeAirTopENH,[274,444,428],1e-8)||!near(c.contactENH,[64,64,25.82],1e-8)||!near(c.hoverENH,[64,64,25.92],1e-8))throw Error('invalid first-piece catalog');
 return Object.freeze({...c,berthENH:Object.freeze([...c.berthENH]) as ENH,freeAirTopENH:Object.freeze([...c.freeAirTopENH]) as ENH,hoverENH:Object.freeze([...c.hoverENH]) as ENH,contactENH:Object.freeze([...c.contactENH]) as ENH,cockpitFootENH:Object.freeze([...c.cockpitFootENH]) as ENH,groundFootENH:Object.freeze([...c.groundFootENH]) as ENH});
}
/** Returned candidate is only a proposal to the existing host. */
export function checkExpeditionOperation(c:ExpeditionCatalog,b:ExpeditionBinding,op:ExpeditionOperation,readHost:(binding:Readonly<ExpeditionBinding>)=>ExpeditionHostReadback|null){
 if(!operations.includes(op)||![b.shipId,b.actorId,b.graphRevision].every(id)||b.graphRevision!==c.graphRevision||b.selectionDigest!==c.selectionDigest||
 ![b.tick,b.generation,b.revision].every(n=>Number.isSafeInteger(n)&&n>=0)||b.generation===0)throw Error('invalid operation binding');
 // Snapshot the seven contract fields explicitly before invoking the host.
 // Extra fields and caller mutations cannot change the returned intent.
 const binding=Object.freeze({shipId:b.shipId,actorId:b.actorId,tick:b.tick,generation:b.generation,revision:b.revision,graphRevision:b.graphRevision,selectionDigest:b.selectionDigest});
 const h=readHost(binding);
 if(!h||Object.keys(binding).some(k=>h[k as keyof ExpeditionHostReadback]!==binding[k as keyof ExpeditionBinding])||h.role!=='expedition'||h.site!=='candidate-x01'||
 !['berth','free-air-top','hover','contact'].includes(h.stance)||!finite(h.localDatum)||!['closed','open','moving'].includes(h.hatch)||
 ![h.gearFraction,h.rampFraction,h.foldFraction].every(n=>n===0||n===1)||h.moving!==false||h.selectedShipLeaseReady!==true||h.exactPoseVerified!==true||h.sweptHullClear!==true||
 !Array.isArray(h.occupants)||h.occupants.length===0||h.occupants.length>64||new Set(h.occupants.map(o=>o.id)).size!==h.occupants.length||
 h.occupants.some(o=>!id(o.id)||!['cockpit','cabin','ground','sweep','station'].includes(o.place)||(o.acceptedFootENH!==null&&!finite(o.acceptedFootENH))))throw Error('invalid or stale host readback');
 const datum={berth:c.berthENH,'free-air-top':c.freeAirTopENH,hover:c.hoverENH,contact:c.contactENH}[h.stance];
 if(!near(h.localDatum,datum,1e-8))throw Error('not at exact certified datum');
 const actor=h.occupants.find(o=>o.id===binding.actorId);
 if(!actor)throw Error('actor not in authoritative occupancy');
 const [g,r,f]=[h.gearFraction,h.rampFraction,h.foldFraction],closed=h.hatch==='closed',clear=h.sweepClear===true&&!h.occupants.some(o=>o.place==='sweep'),
 onboard=h.occupants.every(o=>(o.place==='cockpit'||o.place==='cabin')&&o.acceptedFootENH!==null),pilot=h.controlOwner===binding.actorId&&actor.place==='cockpit';
 const safeMotion=closed&&clear&&onboard&&pilot;
 let ok=false;
 switch(op){
  case 'depart':ok=safeMotion&&h.stance==='berth'&&g===0&&r===0&&f===1;break;
  case 'arrive':ok=safeMotion&&h.stance==='free-air-top'&&g===0&&r===0&&f===1;break;
  case 'fold':case 'unfold':ok=safeMotion&&h.stance==='free-air-top'&&g===0&&r===0&&f===(op==='fold'?0:1);break;
  case 'gear-deploy':case 'gear-retract':ok=safeMotion&&h.stance==='hover'&&r===0&&f===0&&g===(op==='gear-deploy'?0:1);break;
  case 'contact':case 'lift':ok=safeMotion&&h.stance===(op==='contact'?'hover':'contact')&&g===1&&r===0&&f===0;break;
  case 'ramp-deploy':case 'ramp-retract':ok=safeMotion&&h.stance==='contact'&&g===1&&f===0&&r===(op==='ramp-deploy'?0:1);break;
  case 'walk-out':case 'walk-in':ok=clear&&h.stance==='contact'&&g===1&&r===1&&f===0&&h.hatch==='open'&&h.pressureEqualized===true&&h.supportedWalkRoute===true&&h.controlOwner===null&&actor.acceptedFootENH!==null&&actor.place===(op==='walk-out'?'cockpit':'ground')&&near(actor.acceptedFootENH,op==='walk-out'?c.cockpitFootENH:c.groundFootENH,.15);break;
 }
 if(!ok)throw Error('operation interlock denied');
 return Object.freeze({kind:'expedition-operation-intent-only' as const,...binding,operation:op,requiresAuthority:true as const,mountAllowed:false as const});
}
