/** Continue the genuine isolated mine visitor. No item/pose/ledger edits:
 * every move and scoop uses ordinary keyboard, original offers and receipts. */
import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {secondMineRegisteredFeet,secondMineToWorld,firstMineDownFoot} from '../../src/shared/underground-second-mine-presence-domain';
import {r30DeepFrames,r30LayerWorld,r30DepthLinks,r30LinkPoint} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {snowSites} from '../../src/shared/original-mine-encounter-pins';
import {guardianTargets} from '../../src/shared/vault-guardian-protocol';
import {r30LayerLocal} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {originalNavigationSocket} from '../../src/client/engine/world/original-deep-interaction';
type P={east:number;north:number;height:number};
const mine='underground/mine',deep='underground/mine-2',city='underground/warrior-city',palace='underground/palace';
const local=(layer:'minus165'|'minus190',east:number,north:number,height:number)=>r30LayerWorld(r30DeepFrames[layer],{east,north,height});
test('same persisted stage3 visitor returns for original resupply and claims navigation',async({page,context})=>{
 test.skip(!process.env.UW4_NATURAL_MINE_STORAGE||!process.env.UW4_NATURAL_NAV_ROUTE,'require genuine isolated guest and source route plan');
 test.setTimeout(2_700_000);
 const url=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);expect(url.hostname).toBe('127.0.0.1');
 await mkdir(dir,{recursive:true});
 const storagePath=process.env.UW4_NATURAL_MINE_STORAGE!,store=JSON.parse(await readFile(storagePath,'utf8'));
 const cookie=store.cookies?.find((c:any)=>c.name==='unwritten_v4_preview_guest_v1');if(typeof cookie?.value!=='string'||!cookie.value)throw Error('existing isolated ordinary guest identity unavailable');
 await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:cookie.value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const proof=JSON.parse(await readFile(process.env.UW4_NATURAL_NAV_ROUTE!,'utf8'));
 expect(proof.scope).toBe('native source support planning; not gameplay');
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
   blocked:s.sim.blockedCount,offers:p.undergroundDepartureOffers.map((x:any)=>({kind:x.kind,target:x.targetDomain,mode:x.mode})),arrival:p.protectedArrival?.receipt?.kind,arrivalTarget:p.protectedArrival?.targetDomain,
   snow:p.currentDomain==='underground/mine'?p.originalSnow?.ammo:p.undergroundDeepGameplay?.ammo,actors:p.originalSnakeViews.filter((a:any)=>a.id.startsWith('mine1/90-A-01/')),deepView:p.undergroundDeepGameplay,log:s.log,label:document.getElementById('scene-interact')?.textContent};});
 const mark=async(name:string)=>{out[name]={...await read(),actualHealth:health};await writeFile(resolve(dir,'natural-navigation-resupply.json'),JSON.stringify(out,null,2));
  console.log(name,JSON.stringify({domain:out[name]?.domain,rev:out[name]?.rev,pose:out[name]?.pose,snow:out[name]?.snow,log:out[name]?.log}));};
 await page.setViewportSize({width:1280,height:800});const button=page.locator('#scene-interact');
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 async function face(yaw:number,pitch=0){await activate();for(let i=0;i<12;i++){const p=(await read())!.pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));const dp=pitch-p.pitch;if(Math.abs(d)<.025&&Math.abs(dp)<.025)return;
  await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-350,Math.min(350,Math.round(-d/.002))),400+Math.max(-220,Math.min(220,Math.round(dp/.002))),{steps:4});await page.mouse.up();}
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
 const surveyed=async(from:string,to:string)=>{const chain=proof.routes[from+'|'+to]?.chain as P[];assertChain(chain);
  for(let i=0;i<chain.length;i++){const p=chain[i]!,a=chain[i-1],b=chain[i+1],bend=a&&b&&Math.abs(Math.atan2(p.east-a.east,p.north-a.north)-Math.atan2(b.east-p.east,b.north-p.north))>.4;
   const narrow=p.east>=4.2&&p.east<=7.5&&p.north>=162.4&&p.north<=163.5;await walk(p,narrow?.045:bend?.075:.14);}
 };
 function assertChain(chain:P[]){if(!Array.isArray(chain)||chain.length<2||chain.some(p=>![p.east,p.north,p.height].every(Number.isFinite)))throw Error('source route not certified');}
 const portal=async(target:string)=>{const p=await read();await expect(button).toContainText('前往 '+target,{timeout:20000});await button.click();
  await expect.poll(async()=>{const q=await read();return !!(q?.ready&&q.domain===target&&q.rev===p!.rev+1&&q.pose.grounded&&['connected','polling'].includes(q.status));},{timeout:60000}).toBe(true);await mark('arrival-'+target.replaceAll('/','-'));await activate();};


 const at=(e:number,n:number)=>local('minus190',e,n,-2.4);
 const currentLocal=async()=>r30LayerLocal(r30DeepFrames.minus190,(await read())!.pose);
 const aimAt=async(t:P)=>{const p=(await read())!.pose;const e=t.east-p.east,n=t.north-p.north;await face(Math.atan2(e,n),Math.atan2(t.height-p.height-1.65,Math.hypot(e,n)));};
 const settle=()=>page.waitForTimeout(35);

 const link1='underground/link/'+r30DepthLinks[0].id,link2='underground/link/'+r30DepthLinks[1].id;
 const floorBack=(n:number)=>-Math.min(16,Math.max(0,Math.floor(n+1e-9)))*.15;
 const lift=async(target:string)=>{const rev=(await read())!.rev,offer=async()=>(await read())?.offers.find((x:any)=>x.kind==='lift'&&x.target===target)?.mode;
  await expect.poll(offer,{timeout:22000}).toMatch(/^(call|board)$/);
  if(await offer()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
  await expect.poll(offer,{timeout:45000}).toBe('board');await expect(button).toContainText('乘坐升降笼');await button.click();
  await expect.poll(async()=>(await read())?.arrival,{timeout:50000}).toBe('lift');await expect(button).toContainText('确认受理抵达');await button.click();
  await expect.poll(async()=>{const q=await read();return !!(q?.ready&&q.domain===target&&q.pose.grounded&&q.rev===rev+1&&!q.arrival);},{timeout:45000}).toBe(true);
  await mark('lift-'+target.replaceAll('/','-')+'-'+(await read())!.rev);await activate();};
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&[palace,mine].includes(x.domain)&&x.pose.grounded&&['connected','polling'].includes(x.status));},{timeout:90000}).toBe(true);
  await mark('start');
  if(out.start.arrival==='reconnect-fire'){await expect(button).toContainText('恢复 · 返回篝火');await button.click();
   await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain===out.start.domain&&p.pose.grounded&&p.rev===out.start.rev+1&&!p.arrival);},{timeout:60000}).toBe(true);}
  const resumingMine=(await read())?.domain===mine;
  if(!resumingMine){await expect.poll(async()=>(await read())?.deepView?.guardian?.stage,{timeout:12000}).toBe(3);await expect.poll(async()=>(await read())?.snow,{timeout:12000}).toBe(0);}else await expect.poll(async()=>(await read())?.snow,{timeout:12000}).toBe(2);
  await mark('persisted-stage3');await activate();
  if(!resumingMine){
  // Reverse the exact already-walked original palace dogleg, slopes and city.
  for(const [e,n] of [[-1.3,100.8],[0,101.5],[0,93],[8,89],[8,74],[8,64],[12,64],[12,50],[0,50],[0,38],[0,27],[0,17],[0,8.5],[0,.5]])await walk(local('minus190',e!,n!,floorBack(n!)),.10);
  await portal(link2);for(let d=r30DepthLinks[1].length-8;d>0;d-=8)await walk(r30LinkPoint(r30DepthLinks[1],d,0)!);
  await walk(r30DepthLinks[1].start,.10);await portal(city);
  for(let e=171;e>1;e-=8)await walk(local('minus165',e,0,0));await walk(r30DepthLinks[0].end,.10);await portal(link1);
  for(let d=r30DepthLinks[0].length-8;d>0;d-=8)await walk(r30LinkPoint(r30DepthLinks[0],d,0)!);
  await walk(r30DepthLinks[0].start,.10);await portal(deep);
  for(const n of [196,189,179,169,159])await walk(secondMineToWorld({east:0,north:n,height:0}));
  for(const e of [10,20,30,40,51.5])await walk(secondMineToWorld({east:e,north:159,height:0}));
  for(const n of [150,140,130,120,112.8])await walk(secondMineToWorld({east:51.5,north:n,height:0}));
  for(const e of [48,40,30,20,10,0])await walk(secondMineToWorld({east:e,north:112.8,height:0}));
  for(const n of [102,92,82,72,62,52,42,32,22,12,2])await walk(secondMineToWorld({east:0,north:n,height:0}));
  await walk(secondMineRegisteredFeet.entry,.10);await lift(mine);
  }
  const site='mine1/snow/90-A-01',target=proof.targets.find((r:any)=>r.name===site).closest;
  await surveyed(resumingMine?'camp':'secondShaft',site);await walk(target,.10);
  const [e,n]=snowSites[site];const aimSnow=async()=>{const p=(await read())!.pose;await face(Math.atan2(e-p.east,n-p.north));};
  const shelter=(proof.routes['camp|'+site].chain as P[]).at(-3)!;
  const candidates=[{east:target.east+.26,north:target.north+1.26,height:-91},target,{east:target.east-.55,north:target.north+.6,height:-91},{east:target.east+.55,north:target.north+.6,height:-91}];
  while((await read())!.snow!<3){
   let offered=false;
   for(const c of candidates){
    try{await short(c,.12);}catch{continue;}await aimSnow();
    if((await read())?.label?.includes('收集雪球')){
     const before=(await read())!.snow!;await page.keyboard.press('e');await expect.poll(async()=>(await read())?.snow,{timeout:5000}).toBe(before+1);
     out.receipts.push({kind:'snow',ammo:before+1,site,at:(await read())?.pose});await mark('safe-initial-snow-'+(before+1));
     offered=true;await walk(shelter,.12);await page.waitForTimeout(10500);break;
    }
   }if(!offered)throw Error('all source-supported snow stands occluded; stop rather than blind press');
  }
  await walk(shelter,.12);await mark('clumps-before');
  for(let shot=0;shot<3;shot++){
    const q=await read();const alive=(q?.actors??[]).filter((a:any)=>a.hits>0);
    if(!alive.length)break;
    const a=alive.sort((a:any,b:any)=>Math.hypot(a.east-q!.pose.east,a.north-q!.pose.north)-Math.hypot(b.east-q!.pose.east,b.north-q!.pose.north))[0];
    expect(q?.snow,'ordinary snowballs from previous genuine attempts').toBeGreaterThan(0);
    const center=await page.evaluate(id=>{
     const v=(window as any).__uw4Slice,e=v.host.app.root.findByTag('original-mine-creature:'+id)[0];
     const a=v.presence.originalCreature(id);const m=e?.findComponents('render').filter((r:any)=>r.enabled&&r.entity.enabled).flatMap((r:any)=>r.meshInstances??[]).filter((m:any)=>m.visible&&Math.hypot(m.aabb.center.x-a.east,-m.aabb.center.z-a.north)<1.2&&Math.abs(m.aabb.center.y-v.sim.pose.height)<2)
      .sort((a:any,b:any)=>b.aabb.halfExtents.lengthSq()-a.aabb.halfExtents.lengthSq())[0];
     return m?{east:m.aabb.center.x,north:-m.aabb.center.z,height:m.aabb.center.y}:null;
    },a.id);
    expect(center,'actual original visual aim point').not.toBeNull();const p=(await read())!.pose;
    await face(Math.atan2(center!.east-p.east,center!.north-p.north),Math.atan2(center!.height-p.height-1.65,Math.hypot(center!.east-p.east,center!.north-p.north)));
    await expect(button).toContainText('投掷雪球',{timeout:5000});await page.waitForTimeout(150);await page.keyboard.press('e');
    await expect.poll(async()=>(await read())?.snow,{timeout:5000}).toBe(q!.snow-1);
    await expect.poll(async()=>(await read())?.actors.find((x:any)=>x.id===a.id)?.hits,{timeout:4000}).toBe(0);
    out.receipts.push({kind:'snow-combat',target:a.id,ammo:(await read())?.snow});
    await mark('clump-defeated-'+(shot+1));await page.waitForTimeout(850);
  }
  expect((await read())?.actors.every((a:any)=>a.hits===0),'all original local snow clumps defeated').toBe(true);
  await walk(target,.10);await aimSnow();
  await mark('snow-before');await page.screenshot({path:resolve(dir,'natural-navigation-snow-before.png')});
  const wanted=50;let ammo=Number((await read())?.snow??0);
  let unsuccessful=0;while(ammo<wanted){
   await expect(button).toContainText('收集雪球',{timeout:20000});await page.keyboard.press('e');
   const before=ammo;const end=Date.now()+1250;while(Date.now()<end){const count=(await read())?.snow;if(count===before+1){ammo=count;break;}await page.waitForTimeout(35);}
   if(ammo>before){unsuccessful=0;out.receipts.push({kind:'snow',ammo,site,at:(await read())?.pose});}else if(++unsuccessful>=3)throw Error('three real scoop requests without accepted receipt');
   if(ammo>before&&ammo%5===0)await mark('snow-'+ammo);
   if(ammo<wanted){await page.waitForTimeout(10250);if((await read())?.arrival)throw Error('unexpected actual protected arrival after all local threats cleared');}
  }
  await mark('snow-complete');await page.screenshot({path:resolve(dir,'natural-navigation-resupply-cap50.png')});

  await surveyed(site,'secondShaft');await walk(firstMineDownFoot,.10);await lift(deep);
  if((await read())?.domain===deep){
   for(const n of [12,22,32,42,52,62,72,82,92,102,112.8])await walk(secondMineToWorld({east:0,north:n,height:0}));
   for(const e of [10,20,30,40,48,51.5])await walk(secondMineToWorld({east:e,north:112.8,height:0}));
   for(const n of [120,130,140,150,159])await walk(secondMineToWorld({east:51.5,north:n,height:0}));
   for(const e of [40,30,20,10,0])await walk(secondMineToWorld({east:e,north:159,height:0}));
   for(const n of [169,179,189,196])await walk(secondMineToWorld({east:0,north:n,height:0}));
   await walk(secondMineRegisteredFeet.exit,.10);await portal(link1);
  }
  if((await read())?.domain===link1){
   await mark('link1-resume');
   for(let d=8;d<r30DepthLinks[0].length;d+=8)await walk(r30LinkPoint(r30DepthLinks[0],d,0)!);
   await walk(r30DepthLinks[0].end,.10);await portal(city);
  }
  if((await read())?.domain===city){
   await mark('city-resume');
   for(let e=9;e<179;e+=8)await walk(local('minus165',e,0,0));
   await walk(r30DepthLinks[1].start,.10);await portal(link2);
  }
  if((await read())?.domain===link2){
   await mark('link2-resume');
   for(let d=8;d<r30DepthLinks[1].length;d+=8)await walk(r30LinkPoint(r30DepthLinks[1],d,0)!);
   await walk(r30DepthLinks[1].end,.10);await portal(palace);
  }
  expect((await read())?.domain).toBe(palace);
  const floor=(n:number)=>-Math.min(16,Math.max(0,Math.floor(n+1e-9)))*.15;
  const fire=local('minus190',-1.3,100.8,-2.4),p=(await read())!.pose;
  if(Math.hypot(p.east-fire.east,p.north-fire.north)>.5){
   // Original palace dogleg and physical flight of stairs, land at real fire.
   for(const [e,n] of [[0,8.5],[0,17],[0,27],[0,38],[0,50],[12,50],[12,64],[8,64],[8,74],[8,89],[0,93],[0,101.5],[-1.3,100.8]])await walk(local('minus190',e,n,floor(n)),.10);
  }
  await mark('palace-resupplied');await page.screenshot({path:resolve(dir,'natural-navigation-palace-fire.png')});

  await expect.poll(async()=>(await read())?.snow,{timeout:12000}).toBe(50);
  await expect.poll(async()=>(await read())?.deepView?.guardian?.stage,{timeout:12000}).toBe(3);
  await walk(at(0,101.5));await walk(at(0,112));await walk(at(0,115.2));await walk(at(0,113.2));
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
  let strikeAt=0,stage=0,failedOffer=0,stoneConfirmed=0,seenWarning:string|undefined,lastWarningClear=0,previousWarning:string|undefined;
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
   if(health!==undefined&&health<78){
    // Original safe fire, never fake health or hold the player in danger.
    await along(102,false);await walk(at(-1.3,100.8));
    await expect.poll(()=>health,{timeout:25000}).toBeGreaterThanOrEqual(91);
    await mark('real-heal-'+out.receipts.length);
    await walk(at(0,113.2));continue;
   }
   if(g.pose!=='fighting'){const p=await currentLocal();if(g.pose==='kneeling'&&p.north<115){await along(115.2,true);await along(113.2,false);}await settle();continue;}
   if(stoneConfirmed<15)stoneConfirmed=Math.min(15,Math.round(30-g.stageRemaining));
   const snow=g.stage===3&&stoneConfirmed>=15&&g.coreWindow==='ice';
   const pick=g.stage===3&&(g.coreWindow==='stone'||g.coreWindow==='both');
   if(!snow&&!pick){await settle();continue;}
   const targetId=g.stage===1?'guardian/joint-left':g.stage===2?(snow?'guardian/armour-left':'guardian/joint-left'):(snow?'guardian/ice-core':'guardian/stone-core');
   const t=guardianTargets.find(t=>t.id===targetId)!;
   const standX=0,standN=pick?119.1:110.7;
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
   if((pick&&before.coreWindow==='ice'||snow&&before.coreWindow!=='ice')){if(pick&&(await currentLocal()).north>113.5)await along(113.2,false);continue;}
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