/** Continue the genuine isolated mine visitor. No item/pose/ledger edits:
 * every move and scoop uses ordinary keyboard, original offers and receipts. */
import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {secondMineRegisteredFeet,secondMineToWorld,firstMineDownFoot} from '../../src/shared/underground-second-mine-presence-domain';
import {r30DeepFrames,r30LayerWorld,r30DepthLinks,r30LinkPoint} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {snowSites} from '../../src/shared/original-mine-encounter-pins';
type P={east:number;north:number;height:number};
const mine='underground/mine',deep='underground/mine-2',city='underground/warrior-city',palace='underground/palace';
const local=(layer:'minus165'|'minus190',east:number,north:number,height:number)=>r30LayerWorld(r30DeepFrames[layer],{east,north,height});
test('natural same mine guest collects legitimate snow and reaches original palace forecourt',async({page,context})=>{
 test.skip(!process.env.UW4_NATURAL_MINE_STORAGE||!process.env.UW4_NATURAL_NAV_ROUTE,'require genuine isolated guest and source route plan');
 test.setTimeout(1_200_000);
 const url=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);expect(url.hostname).toBe('127.0.0.1');
 await mkdir(dir,{recursive:true});
 const storagePath=process.env.UW4_NATURAL_MINE_STORAGE!,store=JSON.parse(await readFile(storagePath,'utf8'));
 const cookie=store.cookies?.find((c:any)=>c.name==='unwritten_v4_preview_guest_v1');if(typeof cookie?.value!=='string'||!cookie.value)throw Error('existing isolated ordinary guest identity unavailable');
 await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:cookie.value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const proof=JSON.parse(await readFile(process.env.UW4_NATURAL_NAV_ROUTE!,'utf8'));
 expect(proof.scope).toBe('native source support planning; not gameplay');
 const out:any={scope:'genuine same isolated ordinary visitor, source waypoints and real keyboard/E actions only',errors:[],http:[],legs:[],receipts:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null; const p=s.presence;
  return {pose:{...s.sim.pose},domain:p.currentDomain,rev:p.domainRevisionValue,status:p.currentStatus,active:s.input.state.active,ready:s.worldGroundReady,gate:s.startupViewGate,
   blocked:s.sim.blockedCount,offers:p.undergroundDepartureOffers.map((x:any)=>({kind:x.kind,target:x.targetDomain,mode:x.mode})),arrival:p.protectedArrival?.receipt?.kind,
   snow:p.originalSnow?.ammo,actors:p.originalSnakeViews.filter((a:any)=>a.id.startsWith('mine1/90-A-01/')),deepView:p.undergroundDeepGameplay,log:s.log,label:document.getElementById('scene-interact')?.textContent};});
 const mark=async(name:string)=>{out[name]=await read();await writeFile(resolve(dir,'natural-navigation-stage.json'),JSON.stringify(out,null,2));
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
  await expect.poll(async()=>{const q=await read();return !!(q?.ready&&q.domain===target&&q.rev===p!.rev+1&&q.pose.grounded&&q.status==='connected');},{timeout:60000}).toBe(true);await mark('arrival-'+target.replaceAll('/','-'));await activate();};
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.status==='connected'&&x.ready&&x.domain===mine&&x.pose.grounded);},{timeout:90000}).toBe(true);
  await mark('start');let origin='current';
  if(out.start.arrival==='reconnect-fire'){
   await expect(button).toContainText('恢复 · 返回篝火');await button.click();
   await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain===mine&&p.pose.grounded&&p.rev===out.start.rev+1&&!p.arrival);},{timeout:60000}).toBe(true);
   await mark('recovered-fire');origin='camp';
  }else if(Math.hypot(out.start.pose.east-proof.current.east,out.start.pose.north-proof.current.north)>.45){
   const camp=proof.targets.find((r:any)=>r.name==='camp').closest;
   const a01=proof.targets.find((r:any)=>r.name==='mine1/snow/90-A-01').closest; if(Math.hypot(out.start.pose.east-a01.east,out.start.pose.north-a01.north)<.4){origin='site';}else if(Math.hypot(out.start.pose.east-camp.east,out.start.pose.north-camp.north)>.6)throw Error('source continuation not at supported checkpoint');
   origin='camp';
  }
  await activate();
  // One accessible original snow site. Its real 10-second server cooldown
  // remains intact; repeated valid gathering never creates invented stock.
  const site='mine1/snow/90-A-01',target=proof.targets.find((r:any)=>r.name===site).closest;
  if(origin!=='site')await surveyed(origin,site);await walk(target,.10);
  const [e,n]=snowSites[site];const aimSnow=async()=>{const p=(await read())!.pose;await face(Math.atan2(e-p.east,n-p.north));};await aimSnow();
  // Use the three real projectiles already in the resumed same-guest bag
  // to defeat the three visible original snow creatures before gathering.
  // No local damage, inventory grant or geometry modification.
  const beforeLure=(await read())!.snow;await expect(button).toContainText('收集雪球',{timeout:8000});await page.keyboard.press('e');await expect.poll(async()=>(await read())?.snow,{timeout:5000}).toBe(beforeLure+1);
  const shelter=(proof.routes['camp|'+site].chain as P[]).at(-3)!;
  await walk(shelter,.12);await page.waitForTimeout(3200);await mark('clumps-before');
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
  const wanted=30;let ammo=Number((await read())?.snow??0);
  let unsuccessful=0;while(ammo<wanted){
   await expect(button).toContainText('收集雪球',{timeout:20000});await page.keyboard.press('e');
   const before=ammo;const end=Date.now()+1250;while(Date.now()<end){const count=(await read())?.snow;if(count===before+1){ammo=count;break;}await page.waitForTimeout(35);}
   if(ammo>before){unsuccessful=0;out.receipts.push({kind:'snow',ammo,site,at:(await read())?.pose});}else if(++unsuccessful>=3)throw Error('three real scoop requests without accepted receipt');
   if(ammo>before&&ammo%5===0)await mark('snow-'+ammo);
   if(ammo<wanted){await page.waitForTimeout(10250);if((await read())?.arrival)throw Error('unexpected actual protected arrival after all local threats cleared');}
  }
  await mark('snow-complete');await page.screenshot({path:resolve(dir,'natural-navigation-snow-complete.png')});
  await surveyed(site,'secondShaft');await walk(firstMineDownFoot,.10);
  const offer=async()=>(await read())?.offers.find((x:any)=>x.kind==='lift'&&x.target===deep)?.mode;
  await expect.poll(offer,{timeout:18000}).toMatch(/^(call|board)$/);
  if(await offer()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
  await expect.poll(offer,{timeout:45000}).toBe('board');await expect(button).toContainText('乘坐升降笼');const rev=(await read())!.rev;await button.click();
  await expect.poll(async()=>(await read())?.arrival,{timeout:50000}).toBe('lift');await expect(button).toContainText('确认受理抵达');await button.click();
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain===deep&&p.pose.grounded&&p.rev===rev+1&&!p.arrival);},{timeout:45000}).toBe(true);
  await mark('second-shaft');await activate();
  // Follow the original dry bypass, not a ship teleport or water shortcut.
  for(const n of [12,22,32,42,52,62,72,82,92,102,112])await walk(secondMineToWorld({east:0,north:n,height:0}));
  for(const e of [10,20,30,40,48,51.5])await walk(secondMineToWorld({east:e,north:112.8,height:0}));
  for(const n of [120,130,140,150,159])await walk(secondMineToWorld({east:51.5,north:n,height:0}));
  for(const e of [40,30,20,10,0])await walk(secondMineToWorld({east:e,north:159,height:0}));
  for(const n of [169,179,189,196])await walk(secondMineToWorld({east:0,north:n,height:0}));
  await walk(secondMineRegisteredFeet.exit,.10);await portal('underground/link/'+r30DepthLinks[0].id);
  for(let d=8;d<r30DepthLinks[0].length;d+=8)await walk(r30LinkPoint(r30DepthLinks[0],d,0)!);
  await walk(r30DepthLinks[0].end,.10);await portal(city);
  for(let e=9;e<179;e+=8)await walk(local('minus165',e,0,0));
  await walk(r30DepthLinks[1].start,.10);await portal('underground/link/'+r30DepthLinks[1].id);
  for(let d=8;d<r30DepthLinks[1].length;d+=8)await walk(r30LinkPoint(r30DepthLinks[1],d,0)!);
  await walk(r30DepthLinks[1].end,.10);await portal(palace);
  // Original palace dogleg and physical stairs, stop at the real recovery fire.
  const floor=(n:number)=>-Math.min(16,Math.max(0,Math.floor(n+1e-9)))*.15;
  for(const [e,n] of [[0,8.5],[0,17],[0,27],[0,38],[0,50],[12,50],[12,64],[8,64],[8,74],[8,89],[0,93],[0,101.5],[-1.3,100.8]])
   await walk(local('minus190',e,n,floor(n)),.10);
  await mark('palace-fire');await page.screenshot({path:resolve(dir,'natural-navigation-palace-fire.png')});
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{await mark('final');await context.storageState({path:storagePath});}
});
