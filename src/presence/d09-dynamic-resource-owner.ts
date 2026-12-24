/** Actual Node owner of source-encoded ship V and canonical dynamic S index.
 * The browser separately owns actual presentation and must acknowledge the
 * same mounted epoch before reserve. This is not a renderer or client grant. */
import {createHash} from 'node:crypto';
import {SupportIndex,type SupportSurfaceProvider} from '../client/engine/physics/support.js';
import {d09HatchBlocks,d09HatchPose,isD09Verified,type D09Verified} from '../shared/world-v4/space/d09-hatch-geometry.js';
import {D19_DOCK_DECK,D19_GEAR,D19_RAMP,D19_STATIONARY_DECK_BOUNDS,d19MovingProvider,d19MovingTransforms,type D19MotionPose,type D19Transform} from '../shared/world-v4/space/d09-dynamic-berth-source.js';
import {D19_LANDING_GEAR_PIN,D19_LANDING_SOURCE_PINS,d19LandingProviders,type D19LandingSource} from '../shared/world-v4/space/d19-landing-source.js';
import type {D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import {d19DeckVacant,type D09DynamicBody,type D09BerthReservation,type D09DynamicResourcePort,type D09DynamicResourceStage,type D09DynamicResourceView,type D09ThresholdLease} from './d09-dynamic-berth.js';
type Pin=Readonly<{uri:string;bytes:number;sha256:string}>;
type Encoded=Readonly<{pin:Pin;bytes:ArrayBuffer}>;
type VisualRoot=Readonly<{id:string;uri:string;transform:D19Transform}>;
type Mounted=Readonly<{source:D09ExpeditionVerified;encoded:ReadonlyMap<string,Encoded>;roots:readonly VisualRoot[];pose:D19MotionPose;providers:readonly SupportSurfaceProvider[];index:SupportIndex;release:()=>void;reservation?:D09BerthReservation}>;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const staticKit=(s:SupportSurfaceProvider)=>s.id.startsWith(D19_DOCK_DECK+':')||s.id.startsWith(D19_GEAR+':')||s.id.startsWith(D19_RAMP+':');
const sha=(b:ArrayBuffer)=>createHash('sha256').update(new Uint8Array(b)).digest('hex');
/** Independent exact static deck index. Its lifetime is no longer tied to
 * the moving ship. Absence or malformed occupancy data retains the lease. */
export function createD19RetainedDeckOwner(landing:D19LandingSource,fold:D19Transform){
 const providers=d19LandingProviders(landing,0,fold).deck,index=new SupportIndex(),releases:(()=>void)[]=[],B=D19_STATIONARY_DECK_BOUNDS;
 if(providers.length!==2||providers.some(p=>!p.id.startsWith(D19_DOCK_DECK+':')||p.bounds.west<B.west-1e-6||p.bounds.east>B.east+1e-6||p.bounds.south<B.south-1e-6||p.bounds.north>B.north+1e-6||p.bounds.bottomH<B.bottom-1e-6||p.bounds.topH>B.top+1e-6))throw Error('D19 independent actual deck bounds mismatch');
 let retired=false;const release=()=>{if(retired)return;retired=true;for(const r of releases.splice(0).reverse())r();};
 try{for(const p of providers)releases.push(index.registerSurface(p));}catch(e){release();throw e;}
 return {release,active:()=>!retired&&providers.every(p=>index.hasRegisteredSurface(p)),count:()=>index.diagnostics.analyticSurfaces,
  retireIfVacant(bodies:readonly D09DynamicBody[]|undefined){if(retired||!d19DeckVacant(bodies))return false;release();return true;},
  query:(q:Parameters<SupportIndex['query']>[0])=>index.query(q),blocked:(q:Parameters<SupportIndex['bodyBlocked']>[0])=>index.bodyBlocked(q)};
}
export function createD09DynamicResourceOwner(options:Readonly<{landing:D19LandingSource;hatch:D09Verified;pose:(tick:number)=>D19MotionPose;readVisual:(uri:string)=>Promise<ArrayBuffer>;visualReady:(lease:D09ThresholdLease,source:D09ExpeditionVerified)=>boolean}>){
 if(!isD09Verified(options.hatch))throw Error('D19 actual closed hatch source missing');
 const {landing}=options;
 let active:Mounted|undefined,retainedDeck:ReturnType<typeof createD19RetainedDeckOwner>|undefined,preparing=false,finished=false;
 function hatchProvider(delta:number):SupportSurfaceProvider{
  const p=d09HatchPose('expedition',0),rows=[...options.hatch.mount.map(b=>({b,p:p.mount.position})),...options.hatch.leaf.map(b=>({b,p:p.leaf.position}))];
  return {id:'d19-expedition-hatch:closed',domainId:'weiyang-hub',obstacleOnly:true,bounds:{
   west:Math.min(...rows.map(x=>x.b.min[0]+x.p[0])),east:Math.max(...rows.map(x=>x.b.max[0]+x.p[0])),south:Math.min(...rows.map(x=>x.b.min[1]+x.p[1])),north:Math.max(...rows.map(x=>x.b.max[1]+x.p[1])),
   bottomH:Math.min(...rows.map(x=>x.b.min[2]+x.p[2]+delta)),topH:Math.max(...rows.map(x=>x.b.max[2]+x.p[2]+delta))},sample:()=>null,
   blocksBody:q=>d09HatchBlocks(options.hatch,'expedition',0,{east:q.east,north:q.north,height:q.standH-delta,radius:Math.max(.28,q.radius),bodyHeight:Math.max(1.8,q.bodyHeight)})};
 }
 function build(source:D09ExpeditionVerified,encoded:ReadonlyMap<string,Encoded>,p:D19MotionPose,reservation?:D09BerthReservation):Mounted{
  if(!source.berth||!source.threshold||!same(p,options.pose(p.tick))||!same(p.foldTransform,source.berth.foldAtTick(p.tick)))throw Error('D19 actual selected berth pose mismatch');
  const transform=d19MovingTransforms(source,p,landing.components),kit=d19LandingProviders(landing,p.heightDelta,p.foldTransform);
  const roots:VisualRoot[]=source.placements.map(x=>({id:x.instanceId,uri:x.visual.uri!,transform:x.instanceId===D19_DOCK_DECK?x.transform:transform.get(x.instanceId)!}));
  roots.push({id:D19_GEAR,uri:D19_LANDING_GEAR_PIN.uri,transform:kit.gearTransform},{id:D19_RAMP,uri:D19_LANDING_SOURCE_PINS[6][0],transform:kit.rampTransform});
  if(roots.length!==25||roots.some(r=>!r.transform||!encoded.has(r.uri))||new Set(roots.map(r=>r.id)).size!==roots.length)throw Error('D19 actual moving V roots incomplete');
  const providers=[...source.surfaces.filter(s=>!staticKit(s)).map(s=>d19MovingProvider(s,p.heightDelta)),...source.obstacles.filter(s=>!staticKit(s)).map(s=>d19MovingProvider(s,p.heightDelta)),...kit.deck,...kit.ship,hatchProvider(p.heightDelta)];
  const index=new SupportIndex(),releases:(()=>void)[]=[];let disposed=false;
  const release=()=>{if(disposed)return;disposed=true;for(const r of releases.splice(0).reverse())r();};
  try{for(const v of providers)releases.push(index.registerSurface(v));
   // The real original cockpit floor must have moved onto the indexed support
   // plane. The revised stationary deck may not move or supply this check.
   const hit=index.query({east:274.92,north:448.53,heightH:-5.88+p.heightDelta,maxDrop:.22,domainId:'weiyang-hub'});
   const deck=providers.find(s=>s.id===D19_DOCK_DECK+':floor');
   if(!hit||Math.abs(hit.topH-(-5.91188184916973+p.heightDelta))>.025||!deck||deck.bounds.topH!==kit.deck[0]!.bounds.topH)throw Error('D19 actual registered cockpit S missing');
   return {source,encoded,roots,pose:p,providers,index,release,reservation};
  }catch(e){release();throw e;}
 }
 const mounted=(m:Mounted|undefined)=>!!m&&m.roots.length===25&&[...m.encoded.values()].every(e=>e.bytes.byteLength===e.pin.bytes)&&m.roots.every(r=>{const e=m.encoded.get(r.uri);return !!e&&e.bytes.byteLength===e.pin.bytes;})&&m.index.diagnostics.analyticSurfaces===m.providers.length&&m.providers.every(p=>m.index.hasRegisteredSurface(p));
 async function prepareSelection(source:D09ExpeditionVerified){
  if(active||preparing||finished||!source.berth||!source.threshold)throw Error('D19 selection already owned or unverified');
  preparing=true;
  try{const pins=new Map<string,Pin>();
   const add=(p:{uri?:string;bytes:number;sha256:string})=>{if(!p.uri)throw Error('D19 V URI absent');const old=pins.get(p.uri);if(old&&(old.bytes!==p.bytes||old.sha256!==p.sha256))throw Error('D19 V pin conflict');pins.set(p.uri,{uri:p.uri,bytes:p.bytes,sha256:p.sha256});};
   for(const p of source.placements){add(p.visual);const deps=source.visualDependencies.get(p.visual.uri!);if(!deps)throw Error('D19 actual V dependency closure missing');for(const d of deps)add(d);}
   add(D19_LANDING_GEAR_PIN);const [uri,bytes,sha256]=D19_LANDING_SOURCE_PINS[6];add({uri,bytes,sha256});
   const encoded=new Map<string,Encoded>();
   for(const pin of pins.values()){const bytes=await options.readVisual(pin.uri);if(bytes.byteLength!==pin.bytes||sha(bytes)!==pin.sha256)throw Error('D19 actual retained V source mismatch '+pin.uri);encoded.set(pin.uri,{pin,bytes});}
   if(sha(encoded.get(D19_LANDING_GEAR_PIN.uri)!.bytes)!==landing.gearStowedSha256)throw Error('D19 actual stowed source mismatch');
   active=build(source,encoded,options.pose(0));return source;
  }finally{preparing=false;}
 }
 function retireSelection(source:D09ExpeditionVerified){if(active?.source===source&&!active.reservation&&!preparing){active.release();active=undefined;}}
 const ready=(source:D09ExpeditionVerified,lease:D09ThresholdLease)=>!finished&&!preparing&&active?.source===source&&!active.reservation&&active.pose.tick===0&&mounted(active)&&options.visualReady(lease,source);
 const view=(m:Mounted|undefined,r:D09BerthReservation):D09DynamicResourceView|undefined=>mounted(m)&&same(m!.reservation,r)?{reservationId:r.id,tick:m!.pose.tick,visualLease:r.visualLease,supportLease:r.supportLease,pose:m!.pose}:undefined;
 function replace(next:Mounted,prior:Mounted,deck?:ReturnType<typeof createD19RetainedDeckOwner>):D09DynamicResourceStage{
  active=next;let pending=true;
  return {view:()=>pending&&active===next?view(next,next.reservation!):undefined,
   rollback(){if(!pending)return;pending=false;if(next.index!==prior.index)next.release();deck?.release();active=prior;},
   finalize(){if(!pending)return;pending=false;if(next.index!==prior.index)prior.release();if(deck){retainedDeck=deck;next.release();active=undefined;finished=true;}}};
 }
 const port:D09DynamicResourcePort={ready,pose:options.pose,
  prepareStart(r,source,lease,p){if(!ready(source,lease)||!active||!same(p,active.pose))return;const old=active;return replace({...old,reservation:r},old);},
  prepareAdvance(r,prior,next){const old=active;if(!old||!view(old,r)||!same(prior,old.pose)||next.tick!==prior.tick+1)return;return replace(build(old.source,old.encoded,next,r),old);},
  prepareFinish(r,end){const old=active;if(!old||!view(old,r)||end.tick!==1800||end.foldFraction!==0||!same(end,old.pose))return;const deck=createD19RetainedDeckOwner(landing,old.source.berth!.initialFold);return replace(old,old,deck);},
  current:r=>view(active,r)};
 return Object.freeze({...port,prepareSelection,retireSelection,
  retireStationaryDeckIfVacant(readBodies:()=>readonly D09DynamicBody[]|undefined){if(retainedDeck?.retireIfVacant(readBodies())){retainedDeck=undefined;return true;}return false;},
  stationaryDeckState:()=>retainedDeck?.active()?{supportCount:retainedDeck.count()}:undefined,
  visualState:()=>active&&mounted(active)?{tick:active.pose.tick,roots:structuredClone(active.roots),sourceCount:active.encoded.size,supportCount:active.index.diagnostics.analyticSurfaces}:undefined,
  // Internal actual source diagnostics for exact server tests; no player input
  // or network grant. On release all staged index registrations are removed.
  sample:(q:Parameters<SupportIndex['query']>[0])=>active?.index.query(q)??retainedDeck?.query(q),blocked:(q:Parameters<SupportIndex['bodyBlocked']>[0])=>active?.index.bodyBlocked(q)??retainedDeck?.blocked(q),
 });
}
