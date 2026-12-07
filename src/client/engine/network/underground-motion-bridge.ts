import type { ProtectedArrival } from './legacy-transport-bridge';

const underground=(d:string)=>d==='west'||d.startsWith('underground/');
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Read-only projection of the original underground authority. A cabin preview
 * never grants entry; the existing host target lease and router remain required. */
export function createUndergroundMotionBridge(validFoot:(domain:string,foot:ProtectedArrival['foot'])=>boolean,now:()=>number){
 let domain='',revision=-1,version=0,enabled=false,connected=false,awaiting=false,owned=false,recovering=false;
 let target:ProtectedArrival|undefined,receivedAt=-Infinity;
 function join(d:string,r:number,supported:boolean){
  domain=d;revision=r;version=0;enabled=supported&&underground(d);connected=true;
  awaiting=enabled;owned=false;recovering=false;target=undefined;receivedAt=-Infinity;
 }
 function disconnect(){connected=false;target=undefined;}
 function receive(raw:unknown){
  if(!connected||!enabled||!object(raw)||raw.domainId!==domain||raw.domainRevision!==revision||
    !Number.isSafeInteger(raw.version)||Number(raw.version)<=version||!object(raw.protectedMotion))return {accepted:false,recover:false};
  const motion=raw.protectedMotion;
  if(typeof motion.locked!=='boolean')return {accepted:false,recover:false};
  let next:ProtectedArrival|undefined;
  if(motion.arrival!==null){
   const a=motion.arrival;
   if(!motion.locked||!object(a)||!['first-shaft','return-shaft','lift'].includes(String(a.kind))||
     !Number.isSafeInteger(a.tripId)||Number(a.tripId)<1||typeof a.targetDomain!=='string'||!object(a.foot))return {accepted:false,recover:false};
   const pair=[domain,a.targetDomain].sort().join('|');
   if((a.kind==='first-shaft'&&domain!=='west')||pair!==(a.kind==='lift'?'underground/mine|underground/mine-2':'underground/mine|west'))return {accepted:false,recover:false};
   const {east,north,height,yaw}=a.foot;
   if(![east,north,height,yaw].every(n=>typeof n==='number'&&Number.isFinite(n)))return {accepted:false,recover:false};
   const foot={east:Number(east),north:Number(north),height:Number(height),yaw:Number(yaw)};
   if(!validFoot(a.targetDomain,foot))return {accepted:false,recover:false};
   next=Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain:a.targetDomain,foot:Object.freeze(foot),
     receipt:Object.freeze({kind:a.kind as 'first-shaft'|'return-shaft'|'lift',tripId:Number(a.tripId)})});
  }
  const recover=owned&&!motion.locked&&!awaiting&&!recovering;
  if(recover)recovering=true;
  owned=motion.locked;awaiting=false;version=Number(raw.version);target=next;receivedAt=now();
  return {accepted:true,recover};
 }
 return {join,disconnect,receive,locked:()=>awaiting||owned||recovering,
  arrival:()=>connected&&owned&&!recovering&&now()-receivedAt<=5000?target:undefined};
}
