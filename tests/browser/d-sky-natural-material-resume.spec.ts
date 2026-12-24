/** Same previously admitted ordinary visitor, real keyboard/E and mounted
 * geometry. No seed, pose writes or cross-guest inventory. */
import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {secondMineRegisteredFeet,secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import {originalWaterlineSite} from '../../src/client/engine/world/original-workface-ore';
type P={east:number;north:number;height:number};
test('same ordinary mine guest returns via second shaft and gathers a naturally regrown second stardust core',async({page,context})=>{
 test.skip(!process.env.UW4_NATURAL_MINE_STORAGE,'explicit existing natural guest storage required');
 test.setTimeout(300_000);
 const url=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!);expect(url.hostname).toBe('127.0.0.1');
 await mkdir(dir,{recursive:true});
 const store=JSON.parse(await readFile(process.env.UW4_NATURAL_MINE_STORAGE!,'utf8'));
 const cookie=store.cookies?.find((c:any)=>c.name==='unwritten_v4_preview_guest_v1');if(typeof cookie?.value!=='string'||!cookie.value)throw Error('existing isolated ordinary guest identity unavailable');
 await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:cookie.value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const out:any={scope:'same ordinary previously admitted mine visitor, natural return and regrown material only',errors:[],http:[],legs:[],receipts:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null; const p=s.presence;
  return {pose:{...s.sim.pose},domain:p.currentDomain,rev:p.domainRevisionValue,status:p.currentStatus,active:s.input.state.active,ready:s.worldGroundReady,gate:s.startupViewGate,blocked:s.sim.blockedCount,offers:p.undergroundDepartureOffers.map((x:any)=>({kind:x.kind,target:x.targetDomain,mode:x.mode})),arrival:p.protectedArrival?.receipt?.kind,waterline:p.waterlineOreView,snow:p.originalSnow?.ammo,log:s.log,label:document.getElementById('scene-interact')?.textContent};});
 const mark=async(name:string)=>{out[name]=await read();await writeFile(resolve(dir,'natural-material-resume.json'),JSON.stringify(out,null,2));console.log(name,JSON.stringify({domain:out[name]?.domain,rev:out[name]?.rev,pose:out[name]?.pose,waterline:out[name]?.waterline,snow:out[name]?.snow}));};
 await page.setViewportSize({width:1280,height:800});const button=page.locator('#scene-interact');
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 async function face(yaw:number){await activate();for(let i=0;i<12;i++){const p=(await read())!.pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));if(Math.abs(d)<.025)return;
  await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-350,Math.min(350,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();}
  throw Error('native look not settled');
 }
 async function walk(goal:P,tolerance=.14){const end=Date.now()+14000;for(;;){
  const p=(await read())!.pose,e=goal.east-p.east,n=goal.north-p.north,d=Math.hypot(e,n);
  if(d<tolerance){out.legs.push({goal,at:p});return;}if(Date.now()>end)throw Error('ordinary route stopped '+JSON.stringify({goal,pose:p}));
  await face(Math.atan2(e,n));if(tolerance<.12&&d<.4){await page.keyboard.press('w',{delay:12});continue;}
  await page.keyboard.down('w');try{let best=d;const until=Date.now()+Math.min(450,Math.max(120,d*115));do{
   await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await read())!.pose,left=Math.hypot(goal.east-q.east,goal.north-q.north);
   if(left<tolerance||left>best+.04)break;best=Math.min(best,left);
  }while(Date.now()<until);}finally{await page.keyboard.up('w');}
 }}
 const short=async(goal:P,tolerance=.10)=>{const p=(await read())!.pose;if(Math.hypot(goal.east-p.east,goal.north-p.north)<tolerance)return;
  const route=await planOriginalPumpWalk(page,goal,tolerance,.21,70,16000,1.4);expect(route.length,'live local capsule route').toBeGreaterThan(0);
  for(const q of route)await walk(q,.10);
 };
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.gate==='released'&&x.domain==='underground/mine-2'&&x.pose.grounded);},{timeout:90000}).toBe(true);
  await mark('start');expect(Math.hypot(out.start.pose.east-127.62,out.start.pose.north-156)).toBeLessThan(.4);
  const fireRecovery=out.start.arrival==='reconnect-fire';
  if(fireRecovery){
   // This was the original server's own accepted disconnect recovery,
   // not a fabricated spawn or direct movement shortcut.
   await expect(button).toContainText('恢复 · 返回篝火');await button.click();
   await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain==='underground/mine'&&p.pose.grounded&&p.rev===out.start.rev+1);},{timeout:60000}).toBe(true);
   await mark('campRecovery');await activate();
  }else{
   await activate();
  // Return from the real workface via exactly the source-surveyed bank bend.
  const survey="import {surveyOriginalPumpApproach} from './tests/world-v4/original-pump-walk-survey.ts';console.log(JSON.stringify(await surveyOriginalPumpApproach()));";
  const bank=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',survey],{encoding:'utf8',timeout:30000})).waypoints as P[];
  await short(bank.at(-1)!);
  for(const goal of bank.slice(0,-1).reverse())if(goal.east>132&&goal.east<133&&goal.north>153&&goal.north<154.5)await short(goal,.08);else await walk(goal);
  for(const n of [102,92,82,72,62,52,42,32,22,12,2])await walk(secondMineToWorld({east:0,north:n,height:0}));
  await walk(secondMineRegisteredFeet.entry);
  const offer=async()=>(await read())?.offers.find((x:any)=>x.kind==='lift'&&x.target==='underground/mine')?.mode;
  await expect.poll(offer,{timeout:18000}).toMatch(/^(call|board)$/);
  if(await offer()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
  await expect.poll(offer,{timeout:45000}).toBe('board');await expect(button).toContainText('乘坐升降笼');await button.click();
  await expect.poll(async()=>(await read())?.arrival,{timeout:50000}).toBe('lift');await expect(button).toContainText('确认受理抵达');await button.click();
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.domain==='underground/mine'&&p.pose.grounded&&p.rev===out.start.rev+1);},{timeout:45000}).toBe(true);
  await mark('upper');await activate();
  }
  // Use only the necessary branch between accepted recovery/upper shaft and waterline, not
  // the already verified entire first-mine approach or pickaxe route.
  const origin=fireRecovery?'camp':'secondShaft';
  const routeScript="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes();try{const a=s.rows.find(x=>x.name==='"+origin+"'),b=s.rows.find(x=>x.name==='waterline');if(!a||!b||a.closestMetres>.22||b.closestMetres>.22)throw Error('source route unavailable');let k=0;while(k<Math.min(a.chain.length,b.chain.length)&&a.chain[k].east===b.chain[k].east&&a.chain[k].north===b.chain[k].north)k++;const full=[...a.chain.slice(k-1).reverse(),...b.chain.slice(k)],dense=full.filter(p=>p.east>=4.2&&p.east<=7.5&&p.north>=162.4&&p.north<=163.5);if(!dense.length)throw Error('original narrow mine turn unavailable');const first=full.indexOf(dense[0]),last=full.indexOf(dense.at(-1));console.log(JSON.stringify([...compactSurveyChain(full.slice(0,first+1)),...full.slice(first+1,last),...compactSurveyChain(full.slice(last))]));}finally{s.release();}";
  const chain=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',routeScript],{encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024})) as P[];
  for(let i=0;i<chain.length;i++){const p=chain[i]!,a=chain[i-1],b=chain[i+1];const bend=a&&b&&Math.abs(Math.atan2(p.east-a.east,p.north-a.north)-Math.atan2(b.east-p.east,b.north-p.north))>.4;const narrow=p.east>=4.2&&p.east<=7.5&&p.north>=162.4&&p.north<=163.5;await walk(p,narrow?.045:bend?.075:.14);}
  await mark('waterlineBefore');expect(out.waterlineBefore.waterline).toMatchObject({hits:0,pickaxe:true});
  const p=(await read())!.pose;await face(Math.atan2(originalWaterlineSite.face.east-p.east,originalWaterlineSite.face.north-p.north));
  for(let i=1;i<=3;i++){if(i>1)await page.waitForTimeout(375);await expect(button).toContainText('开采星尘 '+(i-1)+'/3');await page.keyboard.press('e');await expect.poll(async()=>(await read())?.waterline?.hits,{timeout:9000}).toBe(i);out.receipts.push(await read());}
  await expect.poll(async()=>!!(await read())?.waterline?.coreId,{timeout:10000}).toBe(true);
  const q=(await read())!.pose;await face(Math.atan2(originalWaterlineSite.stand.east-q.east,originalWaterlineSite.stand.north-q.north));
  await expect(button).toContainText('拾取矿核');await page.screenshot({path:resolve(dir,'natural-second-stardust-before.png')});await page.keyboard.press('e');
  await expect.poll(async()=>(await read())?.waterline?.coreId,{timeout:9000}).toBeUndefined();
  await mark('regrownCorePicked');await page.screenshot({path:resolve(dir,'natural-second-stardust-picked.png')});
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{await mark('final');}
});
