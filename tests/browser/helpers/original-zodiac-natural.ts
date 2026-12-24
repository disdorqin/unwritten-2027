/** Reusable ordinary browser driver for the original cooperative star ring.
 * No ledger writes, pose mutation, raw gameplay messages, debug shortcuts,
 * artificial time or new guest. Caller supplies real keyboard/mouse walking
 * on its current connected page, including authored transit legs. Carry
 * exactly one stone, remain connected until deposit, and only read authority. */
import {expect,type Page} from '@playwright/test';
import type {ZodiacView} from '../../../src/client/engine/network/zodiac-activity-bridge';
import type {ScatteredStarStoneId,StarStoneLocation} from '../../../src/shared/zodiac-star-stones';
type P=Pick<StarStoneLocation,'east'|'north'|'height'>;
export type OriginalStoneWalk=(point:P,tolerance?:number)=>Promise<void>;
export type OriginalStoneFace=(yaw:number,pitch?:number)=>Promise<void>;
const names:Record<ScatteredStarStoneId,string>={mouse:'鼠',ox:'牛',tiger:'虎',rabbit:'兔',dragon:'龙',snake:'蛇',horse:'马',monkey:'猴',rooster:'鸡',dog:'狗',pig:'猪'};
type Read={peer:number|null;domain:string;revision:number;pose:P&{grounded:boolean;yaw:number};view?:ZodiacView};
export async function readOriginalZodiac(page:Page):Promise<Read>{
 return page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s?.presence||!s.sim)throw Error('ordinary host not ready');
  return {peer:s.presence.id,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,pose:s.sim.pose,view:s.presence.zodiacActivity};});
}
async function live(page:Page,peer?:number|null){
 await expect.poll(async()=>{try{const r=await readOriginalZodiac(page);return !!r.peer&&!!r.view&&r.view.domainId===r.domain&&r.view.domainRevision===r.revision;}catch{return false;}},{timeout:10000}).toBe(true);
 const r=await readOriginalZodiac(page);if(peer!==undefined)expect(r.peer,'same guest peer while carrying').toBe(peer);
 expect(r.view).toBeDefined();return {...r,view:r.view!};
}
async function pressE(page:Page,label:string){
 await expect(page.locator('#scene-interact')).toContainText(label,{timeout:7000});
 await page.keyboard.press('e');
}
const stoneSite=(v:ZodiacView,id:ScatteredStarStoneId)=>v.sites.find(s=>s.id===id);
async function awaitPrepared(page:Page,peer:number|null,id:ScatteredStarStoneId,count:number,timeout=4000){
 await expect.poll(async()=>{const r=await live(page,peer);return stoneSite(r.view,id)?.prepared;},{timeout,intervals:[50,80,120]}).toBe(count);
}
async function faceSite(page:Page,point:P,face?:OriginalStoneFace,aimH?:number){
 if(!face)return;const {pose}=await readOriginalZodiac(page),e=point.east-pose.east,n=point.north-pose.north;
 await face(Math.atan2(e,n),Math.atan2((aimH??point.height)-pose.height-1.6,Math.hypot(e,n)));
 await page.waitForTimeout(120);
}
/** At the current realm only. Returns the original actual carried receipt;
 * for a previously installed stone returns skip=true without repeating it. */
export async function acquireOriginalStone(page:Page,id:ScatteredStarStoneId,walk:OriginalStoneWalk,face?:OriginalStoneFace){
 const before=await live(page),peer=before.peer,initial=before.view.stones.find(s=>s.id===id);
 if(initial?.phase==='ring')return {skip:true as const,peer,ringCount:before.view.ringCount};
 expect(before.view.carried.length,'original carrier permits exactly one').toBe(0);
 if(initial?.phase==='dropped'&&initial.drop){
  expect(initial.drop.layer).toBe(before.domain);
  await walk(initial.drop,.25);await pressE(page,'拾回遗落星石');
 }else{
  expect(initial?.phase,'ordinary original stone must exist here').toBe('origin');
  const site=stoneSite(before.view,id);expect(site,'actual original source site missing').toBeDefined();
  const s=site!;expect(s.stand.layer).toBe(before.domain);
  if(id==='snake'){
   await walk(s.stand,.15);
   await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.available,{timeout:660000,intervals:[1000]}).toBe(true);
  }else if(s.preparationKind==='guide'){
   expect(s.prepareStand).toBeDefined();await walk(s.prepareStand!,.2);
   await pressE(page,s.verb);await awaitPrepared(page,peer,id,s.steps);
   await walk(s.stand,.15);
  }else if(s.preparationKind==='overnight'){
   expect(s.prepareStand).toBeDefined();await walk(s.prepareStand!,.2);
   await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.canRest,{timeout:660000,intervals:[1000]}).toBe(true);
   await pressE(page,s.verb);
   await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.resting,{timeout:8000}).toBe(true);
   // Original rest must survive the night-to-dawn transition with >=60s
   // actual presence. If the start was too late, wait next natural night.
   const end=Date.now()+22*60_000;
   for(;;){
    const current=stoneSite((await live(page,peer)).view,id);
    if(current?.prepared===s.steps)break;
    if(Date.now()>end)throw Error('ordinary summit rest not completed');
    if(current?.canRest&&!current.resting){await pressE(page,s.verb);}
    await page.waitForTimeout(1000);
   }
   await walk(s.stand,.15);
  }else if(s.preparationKind==='orbit'){
   await walk(s.stand,.08);await pressE(page,s.verb);
   await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.resting,{timeout:4000}).toBe(true);
   // Original E50/N207/H11.2 annular site; no shortcut through the centre.
   // Native controller automatically limits active orbit input to .6 speed.
   const center={east:s.stand.east,north:s.stand.north+2.65,height:s.stand.height};
   for(let i=1;i<=115;i++){
    const angle=i*2*Math.PI/38;
    await walk({east:center.east+2.65*Math.sin(angle),north:center.north-2.65*Math.cos(angle),height:center.height},.045);
    const p=stoneSite((await live(page,peer)).view,id);if(p?.prepared===s.steps)break;
    expect(p?.resting,'original accepted orbit must stay active').toBe(true);
   }
   await awaitPrepared(page,peer,id,s.steps);
   // At most one 0.44m increment past the original start; still in native
   // .65m pickup reach. Do not reverse and erase the earned third turn.
  }else{
   await walk(s.stand,Math.min(.15,s.reach/3));
   if(id==='ox'||id==='dog'||id==='monkey'){
    expect(face,'source target requires real facing').toBeDefined();
    await faceSite(page,s.origin,face,s.origin.height+(id==='dog'?.97:id==='monkey'?.55:0));
   }
   await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.available,{timeout:7000}).toBe(true);
   for(let n=s.prepared+1;n<=s.steps;n++){
    await pressE(page,s.verb);
    await awaitPrepared(page,peer,id,n,id==='ox'?800:4000);
    if(id==='ox')await page.waitForTimeout(260);
   }
  }
  if(id==='monkey'){
   // Original server resonance is open only 4 seconds in each 10. Retry
   // solely when no actual carried receipt exists; never duplicate a grant.
   for(let attempt=0;attempt<4;attempt++){
    const current=await live(page,peer);if(current.view.carried[0]?.id===id)break;
    expect(current.view.carried).toHaveLength(0);
    await expect.poll(async()=>stoneSite((await live(page,peer)).view,id)?.available,{timeout:12000,intervals:[100,200]}).toBe(true);
    await pressE(page,'拾取'+names[id]+'石');
    try{await expect.poll(async()=>(await live(page,peer)).view.carried[0]?.id,{timeout:1500,intervals:[50,120]}).toBe(id);break;}catch{/* wait the next true resonance window */}
   }
  }else await pressE(page,'拾取'+names[id]+'石');
 }
 await expect.poll(async()=>{const x=await live(page,peer);return x.view.carried[0]?.id;},{timeout:7000}).toBe(id);
 const after=await live(page,peer);expect(after.view.carried).toHaveLength(1);
 return {skip:false as const,peer,receipt:after.view.carried[0]!,ringCount:after.view.ringCount,domain:after.domain,pose:after.pose};
}
/** Caller has already returned to the ordinary town with the same page/peer.
 * Never create a replacement guest or recover a carrier through ledger edit. */
export async function depositOriginalStone(page:Page,id:ScatteredStarStoneId,walk:OriginalStoneWalk,expectedPeer?:number|null){
 const before=await live(page,expectedPeer),peer=before.peer;
 expect(before.domain).toBe('town');expect(before.view.ring.layer).toBe('town');
 expect(before.view.carried).toHaveLength(1);expect(before.view.carried[0]?.id).toBe(id);
 await walk(before.view.ring,.55);
 await pressE(page,'归环 · '+names[id]+'石');
 await expect.poll(async()=>{const x=await live(page,peer);return {count:x.view.ringCount,carried:x.view.carried.length,stone:x.view.stones.find(s=>s.id===id)?.phase};},{timeout:7000}).toEqual({count:before.view.ringCount+1,carried:0,stone:'ring'});
 const after=await live(page,peer);return {peer,ringCount:after.view.ringCount,stone:after.view.stones.find(s=>s.id===id),pose:after.pose};
}
/** Only after eleven actual deposits, real Xiaowei procession, and already
 * open genuine (or separately authorized isolated-rehearsal) server window.
 * Never moves the clock, mutates stone state or simulates a handoff. */
export async function handoffOriginalGoat(page:Page,walk:OriginalStoneWalk){
 const before=await live(page),peer=before.peer;
 expect(before.domain).toBe('town');expect(before.view.ringCount).toBe(11);expect(before.view.carried).toHaveLength(0);
 await expect.poll(async()=>{const x=await live(page,peer);return !!x.view.goatRevealed&&x.view.story?.phase==='witness'&&x.view.story.canHandoff;},{timeout:15*60_000,intervals:[1000]}).toBe(true);
 const ready=await live(page,peer);await walk(ready.view.story!.point,.5);
 await pressE(page,'见证小未 · 归羊石');
 await expect.poll(async()=>{const x=await live(page,peer);return {count:x.view.ringCount,key:x.view.firstKeyLit};},{timeout:10000}).toEqual({count:12,key:true});
 return (await live(page,peer)).view;
}
