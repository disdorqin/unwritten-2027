/** Continue the genuine isolated mine visitor. No item/pose/ledger edits:
 * every move and scoop uses ordinary keyboard, original offers and receipts. */
import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {secondMineRegisteredFeet,secondMineToWorld,firstMineDownFoot} from '../../src/shared/underground-second-mine-presence-domain';
import {r30DeepFrames,r30LayerWorld,r30DepthLinks,r30LinkPoint} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {guardianTargets} from '../../src/shared/vault-guardian-protocol';
import {r30LayerLocal} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {originalNavigationSocket} from '../../src/client/engine/world/original-deep-interaction';
type P={east:number;north:number;height:number};
const mine='underground/mine',deep='underground/mine-2',city='underground/warrior-city',palace='underground/palace';
const local=(layer:'minus165'|'minus190',east:number,north:number,height:number)=>r30LayerWorld(r30DeepFrames[layer],{east,north,height});
test('natural same palace visitor defeats original guardian and claims navigation core',async({page,context})=>{
 test.skip(!process.env.UW4_NATURAL_MINE_STORAGE,'require genuine isolated guest and source route plan');
 test.setTimeout(1_200_000);
 const url=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);expect(url.hostname).toBe('127.0.0.1');
 await mkdir(dir,{recursive:true});
 const storagePath=process.env.UW4_NATURAL_MINE_STORAGE!,store=JSON.parse(await readFile(storagePath,'utf8'));
 const cookie=store.cookies?.find((c:any)=>c.name==='unwritten_v4_preview_guest_v1');if(typeof cookie?.value!=='string'||!cookie.value)throw Error('existing isolated ordinary guest identity unavailable');
 await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:cookie.value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);

 const out:any={scope:'genuine same isolated ordinary visitor, source waypoints and real keyboard/E actions only',errors:[],http:[],legs:[],receipts:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 let health:number|undefined,healthVersion=-1,healthRev=-1;
 const inspectPrivate=(raw:unknown)=>{try{const m=typeof raw==='string'?JSON.parse(raw):raw as any;const s=m?.kind==='underground-runtime'?m.state:null;
  if(s?.domainId!==palace||!Number.isFinite(s.survival?.health)||!Number.isSafeInteger(s.domainRevision)||!Number.isSafeInteger(s.version))return;
  if(s.domainRevision>healthRev||s.domainRevision===healthRev&&s.version>healthVersion){healthRev=s.domainRevision;healthVersion=s.version;health=s.survival.health;}
 }catch{}};
 page.on('websocket',w=>w.on('framereceived',f=>inspectPrivate(f.payload)));
 page.on('response',async r=>{if(new URL(r.url()).pathname!=='/presence/poll')return;try{const j=await r.json();for(const m of j.messages??[])if(m.t==='text')inspectPrivate(m.d);}catch{}});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null; const p=s.presence;
  return {pose:{...s.sim.pose},domain:p.currentDomain,rev:p.domainRevisionValue,status:p.currentStatus,active:s.input.state.active,ready:s.worldGroundReady,gate:s.startupViewGate,
   blocked:s.sim.blockedCount,offers:p.undergroundDepartureOffers.map((x:any)=>({kind:x.kind,target:x.targetDomain,mode:x.mode})),arrival:p.protectedArrival?.receipt?.kind,
   snow:p.undergroundDeepGameplay?.ammo,deepView:p.undergroundDeepGameplay,log:s.log,label:document.getElementById('scene-interact')?.textContent};});
 const mark=async(name:string)=>{out[name]={...await read(),actualHealth:health};await writeFile(resolve(dir,'natural-navigation-combat.json'),JSON.stringify(out,null,2));
  console.log(name,JSON.stringify({domain:out[name]?.domain,rev:out[name]?.rev,pose:out[name]?.pose,snow:out[name]?.snow,log:out[name]?.log}));};
 await page.setViewportSize({width:1280,height:800});const button=page.locator('#scene-interact');
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 async function face(yaw:number,pitch=0){await activate();for(let i=0;i<12;i++){const p=(await read())!.pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));const pd=pitch-p.pitch;if(Math.abs(d)<.025&&Math.abs(pd)<.025)return;
  await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-350,Math.min(350,Math.round(-d/.002))),400+Math.max(-220,Math.min(220,Math.round(pd/.002))),{steps:3});await page.mouse.up();}
  throw Error('native look not settled');
 }
 async function walk(goal:P,tolerance=.14){const end=Date.now()+18000;for(;;){
  const p=(await read())!.pose,e=goal.east-p.east,n=goal.north-p.north,d=Math.hypot(e,n);
  if(d<tolerance){out.legs.push({goal,at:p});return;}if(Date.now()>end)throw Error('ordinary route stopped '+JSON.stringify({goal,pose:p}));
  await face(Math.atan2(e,n));if(tolerance<.12&&d<.4){await page.keyboard.press('w',{delay:12});continue;}
  await page.keyboard.down('w');try{let best=d;const until=Date.now()+Math.min(500,Math.max(120,d*115));do{
   await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await read())!.pose,left=Math.hypot(goal.east-q.east,goal.north-q.north);
   if(left<tolerance||left>best+.04)break;best=Math.min(best,left);
  }while(Date.now()<until);}finally{await page.keyboard.up('w');}
 }}
 const short=async(goal:P,tolerance=.10)=>{const p=(await read())!.pose;if(Math.hypot(goal.east-p.east,goal.north-p.north)<tolerance)return;
  const route=await planOriginalPumpWalk(page,goal,tolerance,.21,70,16000,1.4);expect(route.length,'live local capsule route').toBeGreaterThan(0);
  for(const q of route)await walk(q,.10);
 };
 const at=(e:number,n:number)=>local('minus190',e,n,-2.4);
 const currentLocal=async()=>r30LayerLocal(r30DeepFrames.minus190,(await read())!.pose);
 const aimAt=async(t:P)=>{const p=(await read())!.pose;const e=t.east-p.east,n=t.north-p.north;await face(Math.atan2(e,n),Math.atan2(t.height-p.height-1.65,Math.hypot(e,n)));};
 const settle=()=>page.waitForTimeout(35);
 const sprint=async(goal:P)=>{await page.keyboard.down('Shift');try{await walk(goal,.22);}finally{await page.keyboard.up('Shift');}};
 const dodgeSouth=async(n:number)=>{await page.keyboard.down('Shift');await page.keyboard.down('s');try{const end=Date.now()+900;while(Date.now()<end&&(await currentLocal()).north>n)await settle();}finally{await page.keyboard.up('s');await page.keyboard.up('Shift');}const p=await currentLocal();if(p.north>n+.4)await sprint(at(p.east,n));};
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.status==='connected'&&x.ready&&x.domain===palace&&x.pose.grounded);},{timeout:90000}).toBe(true);
  await mark('start');
  if(out.start.arrival==='reconnect-fire'){
   await expect(button).toContainText('恢复 · 返回篝火');await button.click();
   await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain===palace&&p.pose.grounded&&p.rev===out.start.rev+1&&!p.arrival);},{timeout:60000}).toBe(true);
  }
  await expect.poll(async()=>(await read())?.deepView?.heldPickaxe,{timeout:12000}).toBe(true);
  await expect.poll(async()=>((await read())?.deepView?.ammo??0)>=18,{timeout:12000}).toBe(true);
  await activate();await walk(at(-1.05,101.5));await walk(at(-1.05,112));await walk(at(-1.05,115.2));await walk(at(-1.05,113.2));
   const northYaw=Math.atan2(local('minus190',0,1,-2.4).east-local('minus190',0,0,-2.4).east,local('minus190',0,1,-2.4).north-local('minus190',0,0,-2.4).north);
  const along=async(n:number,allowSprint=true)=>{
   const initial=await currentLocal(),forward=n>initial.north;
   if(Math.abs(n-initial.north)<.11)return;
   await face(northYaw,0);
   const key=forward?'w':'s';if(forward&&allowSprint)await page.keyboard.down('Shift');
   await page.keyboard.down(key);
   try{const end=Date.now()+2500;for(;;){const p=await currentLocal();if(forward?p.north>=n-.06:p.north<=n+.06)return;
    if(Date.now()>end)throw Error('real axis move obstructed '+JSON.stringify({goal:n,at:p}));await settle();}}
   finally{await page.keyboard.up(key);await page.keyboard.up('Shift');}
  };
  let strikeAt=0,stage=0,failedOffer=0,seenWarning:string|undefined,lastWarningClear=0,previousWarning:string|undefined;
  const deadline=Date.now()+900000;
  while(Date.now()<deadline){
   const q=await read(),g=q?.deepView?.guardian;
   if(health!==undefined&&health<=0)throw Error('real down recorded; no artificial revive or replay');
   if(q?.arrival)throw Error('real protected arrival mid battle; preserve failed branch');
   if(!g){await settle();continue;}
   if(g.vaultDoorOpen&&q?.deepView?.vault?.open){await mark('guardian-yielded');break;}
   if(g.stage!==stage){stage=g.stage;failedOffer=0;await mark('guardian-stage-'+stage);}
   if(g.warning){
    const p=await currentLocal(),w=g.warning;
    if(seenWarning!==w.id){seenWarning=w.id;out.receipts.push({kind:'actual-warning',warning:w,health,at:p});}
    previousWarning=w.id;
    if(w.kind==='sweep'&&p.north>113.4&&p.north<123){await along(113.05,false);}
    else if(w.kind==='throw'&&w.impact&&Math.hypot(p.east-w.impact[0],p.north-w.impact[1])<2.3){
     const n=p.north>113?Math.max(108.8,p.north-3.3):Math.min(116,p.north+3.3);await along(n,true);
    }
    await settle();continue;
   }
   if(previousWarning){lastWarningClear=Date.now();previousWarning=undefined;}
   if(health!==undefined&&health<60){
    // Original safe fire, never fake health or hold the player in danger.
    await along(102,false);await walk(at(-1.3,100.8));
    await expect.poll(()=>health,{timeout:25000}).toBeGreaterThanOrEqual(95);
    await mark('real-heal-'+out.receipts.length);
    await walk(at(-1.05,113.2));continue;
   }
   if(g.pose!=='fighting'){const p=await currentLocal();if(g.pose==='kneeling'&&p.north<115){await along(115.2,true);await along(113.2,false);}await settle();continue;}
   const snow=g.stage===2&&!g.brokenArmour?.includes('left')||g.stage===3&&(g.coreWindow==='ice');
   const pick=g.stage===1||g.stage===2&&!snow||g.stage===3&&(g.coreWindow==='stone'||g.coreWindow==='both');
   if(!snow&&!pick){await settle();continue;}
   const targetId=g.stage===1?'guardian/joint-left':g.stage===2?(snow?'guardian/armour-left':'guardian/joint-left'):(snow?'guardian/ice-core':'guardian/stone-core');
   const t=guardianTargets.find(t=>t.id===targetId)!;
   const standX=g.stage===3?0:-1.05,standN=pick?(g.stage===3?119.1:119.43):113.2;
   let l=await currentLocal();
   if(Math.abs(l.east-standX)>.16){await walk(at(standX,Math.min(l.north,113.2)),.09);continue;}
   // Melee is a brief excursion after a real attack cycle, never wait close
   // for a new warning. The original backwards walk is 7.5m/s (no fake sprint).
   if(pick&&(lastWarningClear===0||Date.now()-lastWarningClear>650)){
    if(l.north>113.35)await along(113.2,false);
    await settle();continue;
   }
   if(Math.abs(l.north-standN)>.12)await along(standN,true);
   await aimAt(r30LayerWorld(r30DeepFrames.minus190,t));
   const b=await read(),before=b?.deepView?.guardian;
   if(!before||before.warning||before.stage!==stage||Date.now()-strikeAt<850){
    if(pick&&(await currentLocal()).north>113.5)await along(113.2,false);
    await settle();continue;
   }
   const label=snow?'投掷雪球':'挥镐攻击守卫';
   if(!b.label?.includes(label)){
    out.receipts.push({kind:'offer-unavailable',stage,targetId,actualLabel:b.label,at:b.pose,health});
    if(pick&&(await currentLocal()).north>113.5)await along(113.2,false);
    if(++failedOffer>=3){await mark('actual-offer-blocked');throw Error('three targeted actual stance offers unavailable; no blind combat');}
    await settle();continue;
   }
   failedOffer=0;strikeAt=Date.now();
   out.receipts.push({kind:'natural-attack-attempt',targetId,stage,actualLabel:b.label,at:b.pose,health});
   await page.keyboard.press('e');
   const until=Date.now()+400;
   let accepted=false;
   while(Date.now()<until){
    const after=(await read())?.deepView?.guardian;
    if(after&&(after.stage!==stage||after.stageRemaining<before.stageRemaining)){
     out.receipts.push({kind:label,targetId,stage,before:before.stageRemaining,after:after.stageRemaining,ammo:(await read())?.deepView?.ammo});accepted=true;break;
    }
    if(after?.warning)break;await settle();
   }
   if(pick&&(await currentLocal()).north>113.5)await along(113.2,false);
   if(accepted){await mark('guardian-hit-'+out.receipts.filter((r:any)=>r.kind==='投掷雪球'||r.kind==='挥镐攻击守卫').length);}
   await settle();
  }
  await expect.poll(async()=>(await read())?.deepView?.vault?.open,{timeout:10000}).toBe(true);
  await page.screenshot({path:resolve(dir,'natural-navigation-guardian-yielded.png')});
  await walk(at(0,120));await walk(at(0,126));await walk(at(0,134));await walk(originalNavigationSocket.foot,.10);
  await aimAt(originalNavigationSocket.aim);
  await expect(button).toContainText('领取导航核心',{timeout:15000});await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.deepView?.vault?.navigationClaimed,{timeout:12000}).toBe(true);
  await mark('navigation-claimed');await page.screenshot({path:resolve(dir,'natural-navigation-claimed.png')});
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{await mark('final');await context.storageState({path:storagePath});}
});