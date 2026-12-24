/** Presentation and input only: no client-side mission simulation, rewards,
 * departure, landing or movement authority. A stale snapshot does not unlock
 * the last known spacecraft; only a fresh authoritative join can do that. */
import {readX01PrelaunchFrame,X01_BERTH_HANDOFF_TICK,type X01PrelaunchFrame} from '../../../shared/world-v4/space/x01-prelaunch-wire';
import {parseSpaceMissionIntent,type SpaceMissionPilot,type SpaceMissionIntent,type SpaceMissionVector} from '../../../presence/mounted-space-mission';
type Quaternion=Readonly<{x:number;y:number;z:number;w:number}>;
type Actor=Readonly<{id:string;role:string;team:'allied'|'hostile';position:SpaceMissionVector;orientation:Quaternion;shield:number;hull:number}>;
type Bolt=Readonly<{id:number;team:'allied'|'hostile';position:SpaceMissionVector;velocity:SpaceMissionVector}>;
export type SpaceMissionPresentation=Readonly<{
 domainId:string;domainRevision:number;missionId:string;shipId:string;generation:number;departureEventId:string;inputSequence:number;hostTick:number;missionTick:number;
 outcome:'active'|'victory'|'defeat';role:'expedition';fuel:number;body:Readonly<{frame:'uw-system-01';position:SpaceMissionVector;velocity:SpaceMissionVector;orientation:Quaternion;angularVelocity:SpaceMissionVector}>;actors:readonly Actor[];bolts:readonly Bolt[];wave:number
}>;
export function spaceMissionDepartureOffer(o:{enabled:boolean;domain:string;anchor:Readonly<{east:number;north:number;height:number}>|undefined;foot:Readonly<{east:number;north:number;height:number}>;worldGroundReady:boolean;grounded:boolean;certified:boolean}){
 return o.enabled&&o.domain==='weiyang-hub'&&!!o.anchor&&o.worldGroundReady&&o.grounded&&o.certified&&
  [o.anchor.east,o.anchor.north,o.anchor.height,o.foot.east,o.foot.north,o.foot.height].every(Number.isFinite)&&
  Math.hypot(o.anchor.east-o.foot.east,o.anchor.north-o.foot.north,o.anchor.height-o.foot.height)<=3;
}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(v);
const nat=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const nonnegative=(v:unknown):v is number=>finite(v)&&v>=0;
const vector=(v:unknown):v is SpaceMissionVector=>object(v)&&finite(v.x)&&finite(v.y)&&finite(v.z);
const quaternion=(v:unknown):v is Quaternion=>object(v)&&finite(v.x)&&finite(v.y)&&finite(v.z)&&finite(v.w)&&Math.abs(Math.hypot(v.x,v.y,v.z,v.w)-1)<1e-5;
const team=(v:unknown)=>v==='allied'||v==='hostile';
function parseState(v:unknown,domain:string,revision:number):SpaceMissionPresentation|undefined{
 if(!object(v)||v.domainId!==domain||v.domainRevision!==revision||!id(v.missionId)||!id(v.shipId)||!nat(v.generation)||v.generation===0||!id(v.departureEventId)||
 !nat(v.inputSequence)||!nat(v.hostTick)||!nat(v.missionTick)||v.missionTick>6000||v.hostTick<v.missionTick||!['active','victory','defeat'].includes(String(v.outcome))||
 v.role!=='expedition'||!nonnegative(v.fuel)||!nat(v.wave)||v.wave<1||v.wave>3||!object(v.body)||v.body.frame!=='uw-system-01'||!vector(v.body.position)||!vector(v.body.velocity)||!quaternion(v.body.orientation)||!vector(v.body.angularVelocity)||
 !Array.isArray(v.actors)||v.actors.length<1||v.actors.length>32||!Array.isArray(v.bolts)||v.bolts.length>256)return;
 const actors=v.actors,bolts=v.bolts;
 if(actors.some(a=>!object(a)||!id(a.id)||!['interceptor','escort','expedition','transport-engineering'].includes(String(a.role))||!team(a.team)||!vector(a.position)||!quaternion(a.orientation)||!nonnegative(a.shield)||!nonnegative(a.hull))||
 new Set(actors.map(a=>a.id)).size!==actors.length||!actors.some(a=>a.id==='player'&&a.role==='expedition'&&a.team==='allied')||
 bolts.some(b=>!object(b)||!nat(b.id)||!team(b.team)||!vector(b.position)||!vector(b.velocity))||new Set(bolts.map(b=>b.id)).size!==bolts.length)return;
 // Keep only the validated projection; it carries no host permission.
 return structuredClone(v) as unknown as SpaceMissionPresentation;
}
/** Freeze validated scene data once per wire receipt, rather than cloning it
 * again for each render, camera, HUD and input read. The public copy API stays detached. */
function freezeProjection(s:SpaceMissionPresentation):SpaceMissionPresentation{
 const body=s.body;
 Object.freeze(body.position);Object.freeze(body.velocity);
 Object.freeze(body.orientation);Object.freeze(body.angularVelocity);Object.freeze(body);
 for(const a of s.actors){Object.freeze(a.position);Object.freeze(a.orientation);Object.freeze(a);}
 for(const b of s.bolts){Object.freeze(b.position);Object.freeze(b.velocity);Object.freeze(b);}
 Object.freeze(s.actors);Object.freeze(s.bolts);
 return Object.freeze(s);
}
export function createSpaceMissionBridge(now:()=>number){
 let supported=false,connected=false,owned=false,domain='',revision=-1,version=0,sequence=0,receivedAt=-Infinity,lastControl=-Infinity,state:SpaceMissionPresentation|undefined,prelaunch:X01PrelaunchFrame|undefined,terminalOutcome:'victory'|'defeat'|undefined;
 function join(d:string,r:number,enabled:boolean,active:boolean){domain=d;revision=r;supported=enabled;owned=enabled&&active;connected=true;version=0;sequence=0;state=undefined;prelaunch=undefined;terminalOutcome=undefined;receivedAt=lastControl=-Infinity;}
 function disconnect(){connected=false;state=undefined;prelaunch=undefined;receivedAt=lastControl=-Infinity;}
 function receive(raw:unknown){
  if(!supported||!connected||!object(raw)||!nat(raw.version)||raw.version<=version)return false;
  const prior=readX01PrelaunchFrame(raw.state,domain,revision);
  if(prior){
   if(state||prelaunch&&(prior.missionId!==prelaunch.missionId||prior.shipId!==prelaunch.shipId||prior.generation!==prelaunch.generation||prior.departureEventId!==prelaunch.departureEventId||prior.tick<prelaunch.tick))return false;
   version=raw.version;prelaunch=prior;owned=true;receivedAt=now();return true;
  }
  const s=parseState(raw.state,domain,revision);if(!s)return false;
  if(prelaunch&&(s.missionId!==prelaunch.missionId||s.shipId!==prelaunch.shipId||s.generation!==prelaunch.generation||s.departureEventId!==prelaunch.departureEventId||s.hostTick-s.missionTick!==X01_BERTH_HANDOFF_TICK))return false;
  if(state&&(s.missionId!==state.missionId||s.shipId!==state.shipId||s.generation!==state.generation||s.departureEventId!==state.departureEventId||
    s.hostTick<state.hostTick||s.missionTick<state.missionTick||s.hostTick-s.missionTick!==state.hostTick-state.missionTick||s.inputSequence<state.inputSequence||
    state.outcome!=='active'&&s.outcome!==state.outcome))return false;
  version=raw.version;prelaunch=undefined;state=freezeProjection(s);if(s.outcome!=='active')terminalOutcome=s.outcome;sequence=Math.max(sequence,s.inputSequence);receivedAt=now();owned=true;return true;
 }
 function current(){const age=now()-receivedAt;return connected&&owned&&state&&Number.isFinite(age)&&age>=0&&age<=1500?state:undefined;}
 function read(){const s=current();return s&&structuredClone(s);}
 function send(pilot:SpaceMissionPilot|undefined,sendWire:(wire:string)=>boolean,allowed:boolean){
  const s=current(),t=now();if(!s||s.outcome!=='active'||!Number.isFinite(t)||sequence===Number.MAX_SAFE_INTEGER||pilot&&(!allowed||t-lastControl<100))return false;
  const intent:SpaceMissionIntent=pilot?{action:'controls',missionId:s.missionId,sequence:sequence+1,pilot}:{action:'release',missionId:s.missionId,sequence:sequence+1};
  const verified=parseSpaceMissionIntent(intent);if(!verified)return false;
  if(!sendWire(JSON.stringify({type:'event',kind:'space-mission-action',domainRevision:revision,intent:verified})))return false;
  sequence++;lastControl=t;return true;
 }
 const prelaunchView=()=>{const age=now()-receivedAt;return connected&&owned&&prelaunch&&age>=0&&age<=1500?prelaunch:undefined;};
 return {join,disconnect,receive,read,view:current,prelaunchView,terminal:()=>terminalOutcome,locked:()=>owned&&terminalOutcome===undefined,enabled:()=>supported,send};
}
export function isSpaceMissionAction(value:string|Uint8Array){if(typeof value!=='string')return false;try{const m=JSON.parse(value);return m?.type==='event'&&m.kind==='space-mission-action';}catch{return false;}}
