/** Same-page original route orchestration. No direct gameplay APIs, no
 * synthetic inventory, no save mutations, no artificial clocks. Coordinates
 * are original source/evidence or live authoritative site/dock readback.
 * Missing actual source support, combat, repairs or transit => explicit stop. */
import {expect,type Page} from '@playwright/test';
import {acquireOriginalStone,depositOriginalStone,readOriginalZodiac,type OriginalStoneWalk,type OriginalStoneFace} from './original-zodiac-natural';
import {planOriginalPumpWalk} from './original-pump-walk';
import {officeExterior,officeHall,officeGuideApproach,officeStairs,originalFrontTopDock,originalFrontTownToSeam,originalFrontSeamToRearGate,originalRearHikeUp,originalMineCamp,originalCampToSecondLift,originalSecondLiftToCamp,originalCampToCrystalApproach,originalCrystalApproachToCamp,secondMineLocalAims,originalWestTownApproach,originalWestCraterDown,originalWestCraterUp,originalWestTownReturn} from './original-zodiac-route-pins';
import {originalCrystalMineFoot,originalCrystalCavernFoot} from '../../../src/client/engine/world/original-crystal-portal';
import {firstMineDownFoot,secondMineToWorld,secondMineRegisteredFeet} from '../../../src/shared/underground-second-mine-presence-domain';
import {r30DeepWorldFeet,r30DepthLinks,r30LinkPoint,r30LayerWorld,r30LayerLocal,r30DeepFrames} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import type {ScatteredStarStoneId} from '../../../src/shared/zodiac-star-stones';
type P={east:number;north:number;height:number};
type Controls={walk:OriginalStoneWalk;face:OriginalStoneFace;cross?:OriginalStoneWalk};
type Bounds={west:number;east:number;south:number;north:number};
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const reverse=<T>(a:readonly T[])=>[...a].reverse();
const button=(page:Page)=>page.locator('#scene-interact');
async function press(page:Page,label:string|RegExp){await expect(button(page)).toContainText(label,{timeout:10000});if(typeof label==='string'&&(label.startsWith('前往 ')||label==='进入晶洞'||label==='返回矿道'))await button(page).click();else await page.keyboard.press('e');}
async function scope(page:Page,peer:number|null,domain?:string){
 const x=await readOriginalZodiac(page);expect(x.peer,'same ordinary peer').toBe(peer);if(domain)expect(x.domain).toBe(domain);return x;
}
async function waitDomain(page:Page,peer:number|null,domain:string,oldRevision?:number){
 await expect.poll(async()=>{try{const s=await readOriginalZodiac(page);return s.peer===peer&&s.domain===domain&&s.pose.grounded&&!!s.view&&s.view.domainRevision===s.revision&&(oldRevision===undefined||s.revision>oldRevision);}catch{return false;}},{timeout:70000}).toBe(true);
 return scope(page,peer,domain);
}
/** Source read-only A* on mounted original support, adapted from the actual
 * ordinary office/ox/front-route QA. Routes are keyboard aims only. Does not
 * mount, fabricate or teleport through missing terrain. */
export async function planMountedZodiacOutdoor(page:Page,target:P,bounds:Bounds){
 return page.evaluate(({target,bounds})=>{
  const s=(window as any).__uw4Slice,origin=s.sim.pose,domainId=s.presence.currentDomain;
  type P={east:number;north:number;height:number};
  const distance=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
  const segment=(a:P,b:Pick<P,'east'|'north'>):P|undefined=>{
   const n=Math.max(1,Math.ceil(distance(a,{...b,height:a.height})/.35));let p=a;
   for(let i=1;i<=n;i++){const e=a.east+(b.east-a.east)*i/n,north=a.north+(b.north-a.north)*i/n;
    const h=s.support.query({east:e,north,heightH:p.height+.43,maxDrop:.89,domainId});
    if(!h||s.support.bodyBlocked({east:e,north,standH:h.topH,supportHeight:h.topH,radius:.36,domainId}))return;
    const q={east:e,north,height:h.topH};if(!s.support.allowsGroundStep(domainId,p,q))return;p=q;
   }return p;
  };
  const step=3,key=(i:number,j:number)=>i+':'+j,start={i:0,j:0,p:origin as P,g:0,f:distance(origin,target),previous:null as string|null};
  const nodes=new Map<string,typeof start>([['0:0',start]]),open=new Set(['0:0']),closed=new Set<string>();
  let end:string|undefined,finish:P|undefined;
  while(open.size&&closed.size<20000){
   let k='',best=Infinity;for(const q of open){const a=nodes.get(q)!;if(a.f<best){best=a.f;k=q;}}
   const c=nodes.get(k)!;open.delete(k);closed.add(k);
   if(distance(c.p,target)<9){const p=segment(c.p,target);if(p&&Math.abs(p.height-target.height)<.06){end=k;finish=p;break;}}
   for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
    const i=c.i+di,j=c.j+dj,k=key(i,j),e=origin.east+i*step,n=origin.north+j*step;
    if(closed.has(k)||e<bounds.west||e>bounds.east||n<bounds.south||n>bounds.north)continue;
    const g=c.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
    const p=segment(c.p,{east:e,north:n});if(!p)continue;
    nodes.set(k,{i,j,p,g,f:g+distance(p,target)*1.05,previous:key(c.i,c.j)});open.add(k);
   }
  }
  if(!end||!finish)return [];
  const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.previous)rev.push(nodes.get(k)!.p);
  const full=rev.reverse(),out:P[]=[];for(let i=0;i<full.length-1;){let j=Math.min(full.length-1,i+5);while(j>i+1&&!segment(full[i]!,full[j]!))j--;out.push(full[j]!);i=j;}
  return out;
 },{target,bounds});
}
export function createZodiacStageRoutes(page:Page,c:Controls){
 const walkPath=async(points:readonly P[],tol=.14)=>{for(const p of points)await c.walk(p,tol);};
 // Reuse the existing original controller only as a read-only independent
 // support probe during reverse descent. Do not touch the actual player sim.
 const direct=async(p:P)=>page.evaluate(goal=>{
  const s=(window as any).__uw4Slice,start=s.sim.pose,domainId=s.presence.currentDomain,probe=new s.sim.constructor(start,s.support);probe.setDomainId(domainId);
  const d0=Math.hypot(goal.east-start.east,goal.north-start.north);
  for(let k=0;k<Math.ceil(d0/.06)+12;k++){
   const a=probe.pose,e=goal.east-a.east,n=goal.north-a.north,d=Math.hypot(e,n);
   if(d<.015)return Math.abs(goal.height-a.height)<.12;
   const scale=Math.min(1,d/.125),q=probe.update(1/60,{right:e/d*scale,forward:n/d*scale,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
   if(!q.grounded||probe.blockedCount)return false;
  }return false;
 },p);
 const short=async(p:P,tol=.15)=>{
  const at=(await readOriginalZodiac(page)).pose;if(dist(at,p)<=tol&&Math.abs(at.height-p.height)<.15)return;
  if(await direct(p)){await c.walk(p,tol);return;}
  const route=await planOriginalPumpWalk(page,p,Math.min(.18,tol),.23,90,26000,2.2);
  if(!route.length)throw Error('Original live near-route S missing at '+JSON.stringify(p));
  await walkPath(route,Math.min(tol,.12));await c.walk(p,tol);
 };
 const outdoor=async(p:P,bounds:Bounds)=>{
  if(dist((await readOriginalZodiac(page)).pose,p)<14)return short(p,.18);
  const path=await planMountedZodiacOutdoor(page,p,bounds);
  if(!path.length)throw Error('Original mounted outdoor route unavailable; no guessed shortcut '+JSON.stringify(p));
  await walkPath(path,.20);
 };
 const townBounds={west:0,east:570,south:100,north:380};
 const leaveOffice=async()=>{await walkPath(reverse(officeHall).slice(1));await walkPath([officeExterior]);};
 const enterOffice=async()=>{await outdoor(officeExterior,townBounds);await walkPath(officeHall);};
 async function fromRing(id:ScatteredStarStoneId){
  const s=await readOriginalZodiac(page);expect(s.domain).toBe('town');expect(s.view).toBeDefined();
  if(s.view!.stones.find(x=>x.id===id)?.phase==='ring')return {skip:true as const,peer:s.peer};
  expect(s.view!.carried).toHaveLength(0);expect(dist(s.pose,s.view!.ring)).toBeLessThan(1.25);
  return {skip:false as const,peer:s.peer};
 }
 const tigerIceAccess=originalWestTownApproach.slice(0,11);
 const tigerRouteContact=(p:P)=>{
  let closest={metres:Infinity,next:0};
  for(let i=0;i<tigerIceAccess.length-1;i++){const a=tigerIceAccess[i]!,b=tigerIceAccess[i+1]!,e=b.east-a.east,n=b.north-a.north,q=e*e+n*n;
   const t=q?Math.max(0,Math.min(1,((p.east-a.east)*e+(p.north-a.north)*n)/q)):0;
   const metres=Math.hypot(p.east-a.east-e*t,p.north-a.north-n*t,p.height-a.height-(b.height-a.height)*t);
   if(metres<closest.metres)closest={metres,next:i+1};
  }return closest;
 };
 const canResumeTigerApproach=(p:P)=>tigerRouteContact(p).metres<=1;
 const walkTigerLeg=async(p:P,tolerance=.13)=>{
  const at=(await readOriginalZodiac(page)).pose;if(dist(at,p)<tolerance)return;
  // Short exact live capsule aims rather than reproducing a long historical
  // chord: the prior empty-handed visitor actually stopped near E159.
  const path=await planOriginalPumpWalk(page,p,Math.min(.16,tolerance),.25,Math.min(180,Math.ceil(dist(at,p)/.25)+20),32000,1.2);
  if(!path.length)throw Error('Actual streamed tiger path has no source support to '+JSON.stringify(p));
  await walkPath(path,.10);await c.walk(p,tolerance);
 };
 async function townStone(id:'mouse'|'ox'|'tiger',options:{resumeTigerApproach?:boolean}={}){
  const resume=id==='tiger'&&options.resumeTigerApproach===true,initial=await readOriginalZodiac(page);
  if(resume){expect(initial.domain).toBe('town');expect(initial.view?.carried).toEqual([]);expect(canResumeTigerApproach(initial.pose),'actual empty checkpoint on earlier proven route').toBe(true);}
  const state=resume?{skip:false as const,peer:initial.peer}:await fromRing(id);if(state.skip)return state;
  const {peer}=state;
  if(id==='mouse'){
   await acquireOriginalStone(page,id,async(target,tol)=>{
    // Exact existing office guide and cellar path, not a chord through slab.
    if(target.height<10){await walkPath(officeStairs.slice(0,-1),.12);await c.walk(target,tol??.12);}
    else{await walkPath(officeGuideApproach.slice(0,-1));await c.walk(target,tol??.12);}
   },c.face);
   await walkPath(reverse(officeStairs).slice(1),.12);
   await walkPath(reverse(officeGuideApproach),.12);
  }else{
   if(!resume)await leaveOffice();
   const site=(await readOriginalZodiac(page)).view?.sites.find(x=>x.id===id);expect(site,'live original town site').toBeDefined();
   if(id==='tiger'){
    // Original mirror-lake-sculpture-island.ts: south stairs [-8.8,-7.8]
    // H+.4, [-7.8,-6.8] H+.8, [-6.8,-6.1] H+1.2 from N207/H10.
    // Coarse outdoor A* cannot certify an island deck directly from shore.
    const lake={east:50,north:197.6,height:10};
    const stairs=[{east:50,north:198.7,height:10.4},{east:50,north:199.7,height:10.8},{east:50,north:200.55,height:11.2}];
    // Actual earlier west-to-crater walk reaches the mirror lake S
    // (last pinned point E48.303785/N158.997277/H10). This also
    // loads original-town-west-approach; distant office A* cannot see
    // that owner before the real normal movement streams it in.
    const iceAccess=tigerIceAccess;
    if(!resume)await outdoor(iceAccess[0]!,townBounds);
    // In the same live empty-handed continuation, start at the real
    // accepted route foot instead of repeating the completed office run.
    const i=resume?tigerRouteContact((await readOriginalZodiac(page)).pose).next:1;
    for(const p of iceAccess.slice(i))await walkTigerLeg(p,.13);
    await short(lake,.18);await walkPath(stairs,.10);await c.walk(site!.stand,.08);
    await acquireOriginalStone(page,id,c.walk,c.face);
    await c.walk(site!.stand,.12);await walkPath(reverse(stairs),.12);await c.walk(lake,.15);
    await short(iceAccess.at(-1)!, .17);for(const p of reverse(iceAccess).slice(1))await walkTigerLeg(p,.13);
   }else{
    await outdoor(site!.stand,townBounds);
    await acquireOriginalStone(page,id,c.walk,c.face);
   }
   await enterOffice();
  }
  return depositOriginalStone(page,id,c.walk,peer);
 }
 /** Run a genuine live cable ride at an already reached source station.
  * For middle up/down the caller uses the actual observed arrival direction,
  * not a timer override. Missing full-line state remains an explicit gate. */
 async function rideCable(line:1|2,fromH:number,toH:number,approach:(p:P)=>Promise<void>,repair?:()=>Promise<void>){
  const start=await readOriginalZodiac(page),peer=start.peer;
  const read=()=>page.evaluate((line)=>{const s=(window as any).__uw4Slice,p=s.presence;return {state:p.getCableLineState(line),offer:p.cableDockOffer,scene:p.cableStationScene,ride:p.cableRideState,pose:s.sim.pose};},line);
  if((await read()).state?.stage!=='full-line'){if(!repair)throw Error('Actual line '+line+' repair missing in this world');await repair();}
  expect((await read()).state?.stage,'this world actual line repairs').toBe('full-line');
  const end=Date.now()+11*60_000,direction=Math.sign(toH-fromH),prior=new Map<number,number>();let cabin:number|undefined;
  while(Date.now()<end){
   const r=await read();
   // Cabin positions come only from the real live source; board on approach
   // footprint for the cabin arriving from the intended direction.
   for(const q of r.scene?.cabins??[]){
    const previous=prior.get(q.cabin);prior.set(q.cabin,q.height);
    if(Math.abs(q.height-fromH)>.16)continue;
    if(fromH===140&&(previous===undefined||Math.abs(previous-fromH)<.16||Math.sign(fromH-previous)!==direction))continue;
    cabin=q.cabin;
    const p=line===1?{east:q.east,north:q.north-2.1,height:fromH}:
      fromH===347?{east:q.cabin===0?286.56:283.44,north:q.cabin===0?688:676,height:347}:
      (await import('../../../src/shared/za22-summit-presence-domain')).summitReleaseApproaches[q.cabin]!;
    await approach(p);
    const offer=(await read()).offer;
    if(offer?.line===line&&offer.cabin===cabin&&offer.action==='board')break;
    cabin=undefined;
   }
   if(cabin!==undefined)break;await page.waitForTimeout(120);
  }
  if(cabin===undefined)throw Error('Real timetable has no matching board offer');
  await press(page,'登乘'+(cabin+1)+'号车厢');
  await expect.poll(async()=>{const r=(await read()).ride;return r?.locked&&r.ride?.line===line&&r.ride?.cabin===cabin;},{timeout:12000}).toBe(true);
  await expect.poll(async()=>{const o=(await read()).offer;return o?.action==='exit'&&o.line===line&&o.cabin===cabin&&Math.abs(o.anchor.height-toH)<.20;},{timeout:11*60_000,intervals:[200,400,600]}).toBe(true);
  await press(page,'到站下车');
  await expect.poll(async()=>{const r=await read();return !r.ride.locked&&r.pose.grounded&&Math.abs(r.pose.height-toH)<.25;},{timeout:50000}).toBe(true);
  await scope(page,peer);
 }
 /** Same-foot realm seam. Cross callback is existing ordinary walk and must
  * handle active transfer; no invocation of presence.requestTransfer() here. */
 const cross=async(p:P,peer:number|null,target:string)=>{
  const from=await scope(page,peer);await (c.cross??c.walk)(p,.12);await waitDomain(page,peer,target,from.revision);
 };
 async function westCraterOut(peer:number|null){
  await outdoor(originalWestTownApproach[0]!,townBounds);await walkPath(originalWestTownApproach.slice(1),.18);
  await cross(originalWestCraterDown[0]!,peer,'west');await walkPath(originalWestCraterDown.slice(1),.16);
 }
 async function westCraterBack(peer:number|null){
  await short(originalWestCraterUp[0]!, .18);await walkPath(originalWestCraterUp.slice(1),.16);
  await cross(originalWestTownReturn[0]!,peer,'town');await walkPath(originalWestTownReturn.slice(1),.17);
 }
 async function toMountain(peer:number|null){
  await short(originalFrontTopDock,.15);await walkPath(originalFrontTownToSeam);
  await cross(originalFrontSeamToRearGate[0]!,peer,'mountain');
 }
 async function toFrontTop(peer:number|null){
  await short(originalFrontSeamToRearGate[0]!,.15);
  await cross(originalFrontTownToSeam.at(-1)!,peer,'town');
  await walkPath(reverse(originalFrontTownToSeam).slice(1));await c.walk(originalFrontTopDock,.16);
 }
 /** Real world line-one branch stage. Access and return hooks are only the
  * pre-proven original town/station approaches; no new realm shortcut.
  * Pig uses actual rear ordinary hike rather than requiring another cable. */
 async function mountainStone(id:'rabbit'|'dragon'|'pig',hooks:{toFrontBase:()=>Promise<void>;fromFrontBase:()=>Promise<void>;repairLine1?:()=>Promise<void>;returnSummitByCable?:()=>Promise<void>}){
  const state=await fromRing(id);if(state.skip)return state;const {peer}=state;
  await leaveOffice();await hooks.toFrontBase();await scope(page,peer,'town');
  await rideCable(1,26,id==='rabbit'?140:347,short,hooks.repairLine1);
  if(id==='rabbit'){
   await acquireOriginalStone(page,id,short,c.face);await rideCable(1,140,26,short);
  }else{
   await toMountain(peer);
   if(id==='dragon'){
    await acquireOriginalStone(page,id,short,c.face);
   }else{
    await walkPath(originalFrontSeamToRearGate.slice(1),.15);
    await cross(originalRearHikeUp[0]!,peer,'summit');
    await walkPath(originalRearHikeUp.slice(1),.22);
    await acquireOriginalStone(page,id,short,c.face);
    // Exact historical ascent aims; descent was not previously accepted.
    // Re-plan each reverse segment with the live capsule/terrain before
    // ordinary keyboard motion. If missing, only a genuinely repaired and
    // actual line-two return callback may be used (no automatic teleport).
    try{
     for(const p of reverse(originalRearHikeUp).slice(1))await short(p,.20);
    }catch(error){
     if(!hooks.returnSummitByCable)throw error;
     await hooks.returnSummitByCable();
    }
    await short(originalRearHikeUp[0]!,.15);await cross(originalFrontSeamToRearGate.at(-1)!,peer,'mountain');
    await walkPath(reverse(originalFrontSeamToRearGate).slice(1));
   }
   await toFrontTop(peer);await rideCable(1,347,26,short);
  }
  await hooks.fromFrontBase();await scope(page,peer,'town');await enterOffice();
  return depositOriginalStone(page,id,c.walk,peer);
 }
 /** Actual source elevator offer/call/board then protected arrival receipt.
  * No direct runtime transport requests or artificial 25 second clock. */
 async function rideMine(kind:'first-shaft'|'lift'|'return-shaft',target:string,height:number){
  const start=await readOriginalZodiac(page),peer=start.peer;
  const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.presence;return {offers:p.undergroundDepartureOffers,trip:p.undergroundProtectedTrip,arrival:p.protectedArrival,locked:p.legacyTransportLocked};});
  const offer=async()=>(await read()).offers.find((o:any)=>o.kind===kind&&o.targetDomain===target)?.mode;
  await expect.poll(offer,{timeout:25000}).toMatch(/^(call|board)$/);
  if(await offer()==='call'){await expect(button(page)).toContainText('呼叫升降笼');await button(page).click();}
  await expect.poll(offer,{timeout:60000}).toBe('board');await expect(button(page)).toContainText('乘坐升降笼');await button(page).click();
  const now=Date.now();
  await expect.poll(async()=>(await read()).trip?.kind,{timeout:20000}).toBe(kind);
  await expect.poll(async()=>{const r=await read();return r.locked&&r.arrival?.targetDomain===target&&r.arrival?.receipt?.kind===kind;},{timeout:60000}).toBe(true);
  expect(Date.now()-now).toBeGreaterThanOrEqual(24500);await expect(button(page)).toContainText('确认受理抵达');await button(page).click();
  const landed=await waitDomain(page,peer,target,start.revision);expect(Math.abs(landed.pose.height-height)).toBeLessThan(.12);
 }
 async function crystalStone(peer:number|null,clearCrystalSnakes?:()=>Promise<void>){
  const read=()=>page.evaluate(()=>{const p=(window as any).__uw4Slice.presence;return {gate:p.originalCrystalGate,snakes:p.originalSnakeViews.map((x:any)=>x.hits)};});
  let x=await read();
  if(x.gate!=='open'){
   if(x.snakes.length!==28||x.snakes.some((h:number)=>h!==0)){
    if(!clearCrystalSnakes)throw Error('Original crystal gate requires all 28 actual mine snakes cleared');
    await clearCrystalSnakes();x=await read();
   }
   expect(x.snakes).toHaveLength(28);expect(x.snakes.every((h:number)=>h===0)).toBe(true);
   await short({east:13.628987416697143,north:158.7313611666861,height:-91});
   const f=(await readOriginalZodiac(page)).pose;await c.face(Math.atan2(13.66196798073382-f.east,158.88792515486927-f.north));
   if((await read()).gate==='closed')await press(page,/绞盘|开启|摇柄/);
   await expect.poll(async()=>(await read()).gate,{timeout:25000}).toBe('open');
  }
  await short(originalCrystalMineFoot,.10);
  const rev=(await scope(page,peer,'underground/mine')).revision;await press(page,'进入晶洞');await waitDomain(page,peer,'underground/crystal',rev);
  await acquireOriginalStone(page,'monkey',short,c.face);
  await short(originalCrystalCavernFoot,.10);
  const back=(await scope(page,peer,'underground/crystal')).revision;await press(page,'返回矿道');await waitDomain(page,peer,'underground/mine',back);
 }
 /** Existing actual realm travel driver inputs. All callbacks must leave the
  * same page/peer on the stated source surface; missing proven reverse route
  * stops before any pickup/deposit. No invented coordinate or state writes. */
 async function undergroundStone(id:'horse'|'monkey'|'rooster',hooks:{
  toFirstMine:()=>Promise<void>;fromFirstMine:()=>Promise<void>;
  toSecondShaft?:()=>Promise<void>;fromSecondShaft?:()=>Promise<void>;
  throughSecondMine?:()=>Promise<void>;backThroughSecondMine?:()=>Promise<void>;
  toCrystalWinch?:()=>Promise<void>;fromCrystalWinch?:()=>Promise<void>;clearCrystalSnakes?:()=>Promise<void>;
  /** The same original city visit, still empty-handed; e.g. legitimate forge stock. */
  beforeRoosterPickup?:()=>Promise<void>;
 },options:{resumeRoosterRealm?:boolean}={}){
  const initial=await readOriginalZodiac(page),resume=id==='rooster'&&options.resumeRoosterRealm===true;
  if(resume){expect(['underground/mine','underground/mine-2','underground/link/minus140-to-minus165','underground/warrior-city']).toContain(initial.domain);expect(initial.view?.carried??[]).toEqual([]);}
  const state=resume?{skip:false as const,peer:initial.peer}:await fromRing(id);if(state.skip)return state;const {peer}=state;
  if(!resume){await leaveOffice();await hooks.toFirstMine();await scope(page,peer,'underground/mine');}
  // The genuine toFirstMine hook lands via first shaft and walks to the
  // accepted original camp, never a reconnect shortcut with a held stone.
  if((await scope(page,peer)).domain==='underground/mine')await short(originalMineCamp,.15);
  if(id==='horse'){await acquireOriginalStone(page,id,short,c.face);await short(originalMineCamp,.15);}
  if(id==='monkey'){
   if(hooks.toCrystalWinch)await hooks.toCrystalWinch();
   else{await short(originalMineCamp,.13);await walkPath(originalCampToCrystalApproach,.13);}
   await crystalStone(peer,hooks.clearCrystalSnakes);
   if(hooks.fromCrystalWinch)await hooks.fromCrystalWinch();
   else{await short(originalCrystalApproachToCamp[0]!, .13);await walkPath(originalCrystalApproachToCamp.slice(1),.13);}
  }
  if(id==='rooster'){
   const link=r30DepthLinks[0],linkDomain='underground/link/'+link.id;
   let current=await scope(page,peer);
   if(current.domain==='underground/mine'){
    if(hooks.toSecondShaft)await hooks.toSecondShaft();
    else{await short(originalMineCamp,.12);await walkPath(originalCampToSecondLift,.13);}
    await short(firstMineDownFoot,.12);await rideMine('lift','underground/mine-2',-140);
    current=await scope(page,peer,'underground/mine-2');
   }
   if(current.domain==='underground/mine-2'){
    if(hooks.throughSecondMine)await hooks.throughSecondMine();
    else await walkPath(secondMineLocalAims.map(secondMineToWorld),.12);
    await short(secondMineRegisteredFeet.exit,.10);
    const rev=(await scope(page,peer,'underground/mine-2')).revision;await press(page,'前往 '+linkDomain);await waitDomain(page,peer,linkDomain,rev);
    current=await scope(page,peer,linkDomain);
   }
   if(current.domain===linkDomain){
    const e=link.end.east-link.start.east,n=link.end.north-link.start.north;
    const along=((current.pose.east-link.start.east)*e+(current.pose.north-link.start.north)*n)/link.length;
    expect(along).toBeGreaterThanOrEqual(-.1);expect(along).toBeLessThanOrEqual(link.length+.1);
    for(let d=Math.max(8,Math.ceil(along/8)*8);d<link.length-.30;d+=8){if(d-along>.15)await c.walk(r30LinkPoint(link,d,0)!, .14);}
    // The original portal requires fresh source support. Never stop on
    // the far side of the finite corridor just because target distance
    // is <.10m. Use its certified interior landing-run 18cm inboard.
    await c.walk(r30LinkPoint(link,link.length-.18,0)!, .055);
    const rev=(await scope(page,peer,linkDomain)).revision;await press(page,'前往 underground/warrior-city');await waitDomain(page,peer,'underground/warrior-city',rev);
    current=await scope(page,peer,'underground/warrior-city');
   }
   expect(current.domain).toBe('underground/warrior-city');
   const atCity=r30LayerLocal(r30DeepFrames.minus165,current.pose);
   if(atCity.east>2&&Math.abs(atCity.north)>.12)await short(r30LayerWorld(r30DeepFrames.minus165,{east:atCity.east,north:0,height:0}),.14);
   if(atCity.east<97){for(let e=Math.max(9,Math.ceil(atCity.east/8)*8+1);e<=97;e+=8)await c.walk(r30LayerWorld(r30DeepFrames.minus165,{east:e,north:0,height:0}),.14);}
   else for(let e=atCity.east-8;e>97;e-=8)await c.walk(r30LayerWorld(r30DeepFrames.minus165,{east:e,north:0,height:0}),.14);
   await short(r30LayerWorld(r30DeepFrames.minus165,{east:97,north:0,height:0}),.14);
   if(hooks.beforeRoosterPickup){expect((await scope(page,peer,'underground/warrior-city')).view?.carried).toEqual([]);await hooks.beforeRoosterPickup();}
   await acquireOriginalStone(page,id,short,c.face);
   await short(r30LayerWorld(r30DeepFrames.minus165,{east:97,north:0,height:0}),.12);
   for(let e=89;e>=9;e-=8)await c.walk(r30LayerWorld(r30DeepFrames.minus165,{east:e,north:0,height:0}),.14);
   await short(r30LayerWorld(r30DeepFrames.minus165,{east:1.18,north:0,height:0}),.055);let rev=(await scope(page,peer,'underground/warrior-city')).revision;await press(page,'前往 '+linkDomain);await waitDomain(page,peer,linkDomain,rev);
   for(let d=link.length-8;d>0;d-=8)await c.walk(r30LinkPoint(link,d,0)!, .14);
   await c.walk(r30LinkPoint(link,.18,0)!, .055);rev=(await scope(page,peer,linkDomain)).revision;await press(page,'前往 underground/mine-2');await waitDomain(page,peer,'underground/mine-2',rev);
   if(hooks.backThroughSecondMine)await hooks.backThroughSecondMine();
   else for(const p of reverse(secondMineLocalAims).slice(1).map(secondMineToWorld))await short(p,.14);
   await short(secondMineRegisteredFeet.entry,.15);await rideMine('lift','underground/mine',-91);
   if(hooks.fromSecondShaft)await hooks.fromSecondShaft();
   else await walkPath(originalSecondLiftToCamp,.13);
  }
  await hooks.fromFirstMine();await scope(page,peer,'town');await enterOffice();return depositOriginalStone(page,id,c.walk,peer);
 }
 async function snakeStone(hooks?:{toWestCrater:()=>Promise<void>;fromWestCrater:()=>Promise<void>}){
  const state=await fromRing('snake');if(state.skip)return state;const {peer}=state;
  await leaveOffice();if(hooks)await hooks.toWestCrater();else await westCraterOut(peer);await scope(page,peer,'west');await acquireOriginalStone(page,'snake',short,c.face);
  if(hooks)await hooks.fromWestCrater();else await westCraterBack(peer);await scope(page,peer,'town');await enterOffice();return depositOriginalStone(page,'snake',c.walk,peer);
 }
 return {townStone,canResumeTigerApproach,mountainStone,undergroundStone,snakeStone,rideMine,rideCable,walkPath,short,outdoor,enterOffice,leaveOffice,westCraterOut,westCraterBack};
}
