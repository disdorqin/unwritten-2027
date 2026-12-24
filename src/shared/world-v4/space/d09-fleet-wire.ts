import {readD19ThresholdBinding,type D19ThresholdBinding} from './d19-threshold-wire.js';
/** Isolated fleet selection and gate wire. A source-selection packet is not
 * an entitlement; only the real server may emit it. Epoch binds gate and V/S
 * to a single active near berth across retire and replacement. */
import {d09Ships,type D09Ship} from './d09-hatch-geometry.js';
import {readD09ShipPacket,type D09ShipPacket} from './d09-ship-selection.js';
export type D09FleetPacket=Readonly<{domain:'weiyang-hub';domainRevision:number;epoch:number;ship:D09Ship|null;pending:boolean;ready:boolean;gate:D09ShipPacket|null;threshold?:D19ThresholdBinding;landing?:true}>;
export type D09FleetIntent=Readonly<{ship:D09Ship;epoch:number;action:'open'|'close';expectedRevision:number}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nat=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const ship=(v:unknown):v is D09Ship=>typeof v==='string'&&d09Ships.includes(v as D09Ship);
export function readD09FleetPacket(v:unknown):D09FleetPacket|undefined{
 if(!object(v)||!['domain,domainRevision,epoch,gate,pending,ready,ship','domain,domainRevision,epoch,gate,pending,ready,ship,threshold','domain,domainRevision,epoch,gate,landing,pending,ready,ship,threshold'].includes(Object.keys(v).sort().join(','))||
  v.domain!=='weiyang-hub'||!nat(v.domainRevision)||!nat(v.epoch)||typeof v.pending!=='boolean'||typeof v.ready!=='boolean')return;
 if(v.ship===null){if(v.landing!==undefined||v.threshold!==undefined||v.pending||v.ready||v.gate!==null)return;return {domain:v.domain,domainRevision:v.domainRevision,epoch:v.epoch,ship:null,pending:false,ready:false,gate:null};}
 if(!ship(v.ship)||v.pending===v.ready)return;
 if(v.pending){if(v.landing!==undefined||v.threshold!==undefined||v.gate!==null)return;return {domain:v.domain,domainRevision:v.domainRevision,epoch:v.epoch,ship:v.ship,pending:true,ready:false,gate:null};}
 const gate=readD09ShipPacket(v.gate,v.ship);if(!gate||gate.domainRevision!==v.domainRevision)return;
 const threshold=v.threshold===undefined?undefined:readD19ThresholdBinding(v.threshold);
 if(v.threshold!==undefined&&(!threshold||v.ship!=='expedition'))return;
 if(v.landing!==undefined&&(v.landing!==true||!threshold||v.ship!=='expedition'))return;
 return {domain:v.domain,domainRevision:v.domainRevision,epoch:v.epoch,ship:v.ship,pending:false,ready:true,gate,...(threshold?{threshold}:{}),...(v.landing===true?{landing:true as const}:{})};
}
export function readD09FleetIntent(v:unknown):D09FleetIntent|undefined{
 if(!object(v)||Object.keys(v).sort().join(',')!=='action,epoch,expectedRevision,ship'||!ship(v.ship)||!nat(v.epoch)||!nat(v.expectedRevision)||v.action!=='open'&&v.action!=='close')return;
 return {ship:v.ship,epoch:v.epoch,action:v.action,expectedRevision:v.expectedRevision};
}
