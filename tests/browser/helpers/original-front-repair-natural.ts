/** Real same-world line 1 continuation, based only on coordinate guides from
 * previously observed grounded original geometry. Never reads another world's repair
 * state, copies a ledger, sends a gameplay API, changes time or player pose.
 * Actual current world/server state decides every ordinary E interaction. */
import {expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {validZa36CableRepairState,type Za36CableRepairState} from '../../../src/shared/za36-cable-repair';
import type {OriginalStoneWalk,OriginalStoneFace} from './original-zodiac-natural';
type P={east:number;north:number;height:number};
type Aim=P&{domain:'town'|'mountain'};
type Controls=Readonly<{walk:OriginalStoneWalk;face:OriginalStoneFace;short:OriginalStoneWalk}>;
type State=Za36CableRepairState&{openedAt?:number|null;wokeAt?:number|null};
type Guide=Readonly<{brake:Aim[];wheel:Aim[];baseToMiddle:Aim[];frameToTower:Aim[];towerToFrame:Aim[]}>;
const baseDock={east:524.45,north:351.9,height:26};
const brakeProp={east:525.65,north:326.6},wheelProp={east:481.7,north:424.5},towerProp={east:437.85,north:523.2},frameProp={east:440.6,north:514.9};
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const reverse=<T>(a:readonly T[])=>[...a].reverse();
/** Caller is the original empty-handed visitor at the actual front base.
 * Returns H140 when the final real weight is hung, so rabbit can be collected
 * immediately, or the next ride may start at the real middle station. If only
 * base maintenance remains, returns H26. Already full-line strictly skips. */
export async function repairOriginalFrontLine(page:Page,c:Controls){
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s?.presence||!s.sim)throw Error('original front source unavailable');return {peer:s.presence.id,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,pose:{...s.sim.pose},ready:s.worldGroundReady&&s.startupViewGate==='released',status:s.presence.currentStatus,carried:s.presence.zodiacActivity?.carried??[],line:s.presence.getCableLineState(1) as State|undefined};});
 await expect.poll(async()=>{try{const r=await read();return r.ready&&r.pose.grounded&&r.domain==='town'&&!!r.line&&['connected','polling'].includes(r.status);}catch{return false;}},{timeout:30000}).toBe(true);
 const origin=await read(),peer=origin.peer;if(peer===null||peer===undefined||origin.carried.length)throw Error('front repair requires same empty-handed ordinary guest');
 const live=async()=>{const r=await read();if(r.peer!==peer||!['connected','polling'].includes(r.status)||r.carried.length||!r.line||!validZa36CableRepairState(r.line,1))throw Error('actual current front repair state or identity lost');return {...r,line:r.line};};
 const state=()=>live().then(r=>r.line);
 const start=await state();if(start.stage==='full-line')return {skipped:true as const,actualHeight:origin.pose.height,version:start.version};
 if(start.stage==='dormant')throw Error('Original front line dormant in this world; certified original host release missing; never synthesize wake');
 if(origin.domain!=='town'||Math.abs(origin.pose.height-26)>.16||dist(origin.pose,baseDock)>1.5)throw Error('front repair must begin at actual original H26 base dock');
 if(start.carriedWeight!==null&&start.carriedBySelf!==true)throw Error('another original visitor is carrying a counterweight');
 const guide=JSON.parse(await readFile('tests/browser/helpers/original-front-repair-route-guide.json','utf8')) as Guide;
 if(![guide.brake,guide.wheel,guide.baseToMiddle,guide.frameToTower,guide.towerToFrame].every(path=>path.length>1&&path.every(p=>[p.east,p.north,p.height].every(Number.isFinite)&&['town','mountain'].includes(p.domain))))throw Error('original coordinate guide incomplete');
 const button=page.locator('#scene-interact');
 const faceProp=async(p:{east:number;north:number})=>{const r=await live();await c.face(Math.atan2(p.east-r.pose.east,p.north-r.pose.north));};
 async function action(label:string,result:(s:State)=>boolean){
  const before=await state();await expect(button).toContainText(label,{timeout:12000});await page.waitForTimeout(350);await page.keyboard.press('e');
  await expect.poll(async()=>{const n=await state();return n.version>before.version&&result(n);},{timeout:10000,intervals:[80,160,250]}).toBe(true);
  return state();
 }
 async function go(path:readonly Aim[],ridge=false){
  for(let i=0;i<path.length;i++){
   const p=path[i]!,before=await live();const diff=dist(before.pose,p),slope=diff<.01?0:Math.abs(before.pose.height-p.height)/diff;
   const narrow=slope>.55||ridge&&(p.east>=265&&p.east<=272&&Math.abs(p.north-512.5)<1.8||p.north>=742&&p.north<=755&&p.east>=477&&p.east<=492);
   const tolerance=narrow?.075:ridge?.15:.12;
   // Cross the two genuine region seams by ordinary walking (same peer,
   // exact target realm/revision confirmation). A local support-only planner
   // inside the old realm cannot manufacture the next realm's landing.
   if(before.domain!==p.domain){await c.walk(p,tolerance);await expect.poll(async()=>{const r=await live();return r.domain===p.domain&&r.revision===before.revision+1&&r.ready&&r.pose.grounded;},{timeout:90000}).toBe(true);}
   else if(ridge){
    // These are previously reached coordinates, not teleport points. Use
    // the normal real-input walk; only the known tight bend gets a local S
    // read-only planner, which must itself find a real supported route.
    if(narrow&&p.east>=265&&p.east<=272&&Math.abs(p.north-512.5)<1.8)await c.short(p,tolerance);else await c.walk(p,tolerance);
   }else await c.short(p,tolerance);
   const after=await live();if(after.domain!==p.domain||!after.pose.grounded||Math.abs(after.pose.height-p.height)>.55)throw Error('original repair route left accepted floor: '+JSON.stringify({target:p,at:after.pose,domain:after.domain}));
   if(ridge&&(i%25===0||i===path.length-1))console.log('NATURAL_FRONT_REPAIR_GUIDE '+JSON.stringify({index:i,total:path.length,domain:after.domain,pose:{east:after.pose.east,north:after.pose.north,height:after.pose.height},version:after.line.version}));
  }
 }
 let atBrake=false,atWheel=false;
 if(!start.brakePulled){
  await go(guide.brake);atBrake=true;await faceProp(brakeProp);
  while((await state()).impacts<9){const before=await state();await action('除锈',s=>s.impacts===before.impacts+1);}
  if(!(await state()).brakePulled)await action('拉下手刹',s=>s.brakePulled);
  console.log('NATURAL_FRONT_REPAIR_BRAKE '+JSON.stringify({version:(await state()).version}));
 }
 const aligned=await state();
 if(!aligned.cableAligned||aligned.cableTurns<3){
  if(!atBrake){await go(guide.brake);atBrake=true;}
  await go(guide.wheel);atWheel=true;await faceProp(wheelProp);
  for(let i=0;i<8&&!(await state()).cableAligned;i++){const before=await state();await action('拉紧缆索',s=>s.cableHeight>before.cableHeight);}
  if(!(await state()).cableAligned)throw Error('actual original cable alignment did not finish');
  while((await state()).cableTurns<3){const before=await state();await action('绞紧缆索',s=>s.cableTurns===before.cableTurns+1);}
  console.log('NATURAL_FRONT_REPAIR_WHEEL '+JSON.stringify({version:(await state()).version}));
 }
 // The already-certified original way from the wheel to the base is the
 // reverse of the unchanged wheel/brake route. Do not climb a straight line
 // through the actual ~115m wall from wheel to weight station.
 if(atWheel)await go(reverse(guide.wheel));
 if(atBrake||atWheel)await go(reverse(guide.brake));
 if((await state()).stage==='full-line'){
  const r=await live();if(Math.abs(r.pose.height-26)>.16||dist(r.pose,baseDock)>1.5)throw Error('base maintenance completed off original dock');
  return {skipped:false as const,actualHeight:r.pose.height,version:r.line.version};
 }
 await go(guide.baseToMiddle,true);
 let atTower=false;
 for(let attempt=0;attempt<4;attempt++){
  const before=await state();if(before.weightMounted.every(Boolean))break;
  if(before.carriedWeight!==null){
   if(before.carriedBySelf!==true)throw Error('another visitor owns the original weight');
   if(atTower)await go(guide.towerToFrame);await faceProp(frameProp);
   const index=before.carriedWeight;await action('挂上配重',s=>s.weightMounted[index]===true&&s.carriedWeight===null);atTower=false;continue;
  }
  const index=before.weightMounted.findIndex(x=>!x);if(index<0)break;
  if(!atTower){await go(guide.frameToTower);atTower=true;}await faceProp(towerProp);
  await action('取下配重',s=>s.carriedWeight===index&&s.carriedBySelf===true);
  await go(guide.towerToFrame);atTower=false;await faceProp(frameProp);
  const hung=await action('挂上配重',s=>s.weightMounted[index]===true&&s.carriedWeight===null);
  console.log('NATURAL_FRONT_REPAIR_WEIGHT '+JSON.stringify({index,version:hung.version,mounted:hung.weightMounted.filter(Boolean).length}));
 }
 const r=await live();expect(r.line.stage,'current world real line full-line').toBe('full-line');expect(r.line.impacts).toBe(9);expect(r.line.brakePulled).toBe(true);expect(r.line.cableAligned).toBe(true);expect(r.line.cableTurns).toBe(3);expect(r.line.weightMounted).toEqual([true,true,true,true]);expect(r.line.carriedWeight).toBeNull();
 expect(r.domain).toBe('town');expect(Math.abs(r.pose.height-140)).toBeLessThan(.18);expect(r.pose.grounded).toBe(true);
 return {skipped:false as const,actualHeight:r.pose.height,version:r.line.version};
}
