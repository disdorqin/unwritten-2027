import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {undergroundCampPickaxe} from '../../src/shared/underground-camp-pickaxe';
type P={east:number;north:number;height:number};

test('a player walks from the previously accepted first mine bed and claims the authentic old pickaxe',async({page,context})=>{
 test.setTimeout(360000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const url=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(url.hostname).toBe('127.0.0.1');expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:url.origin,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'only prior first-shaft admission and bed point; no item, server state or pickup preseed',errors:[],http:[],legs:[],inventory:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 page.on('websocket',ws=>ws.on('framereceived',f=>{
  if(typeof f.payload!=='string')return;
  try{const m=JSON.parse(f.payload);
   if(m.kind!=='underground-runtime'||m.state?.pickaxe?.siteId!==undergroundCampPickaxe.siteId)return;
   const x={claimed:m.state.pickaxe.claimed,version:m.state.version};
   if(out.inventory.at(-1)?.claimed!==x.claimed)out.inventory.push(x);
  }catch{/* no untrusted text is recorded */}
 }));
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  return {pose:s.sim.pose,domain:s.presence.currentDomain,ready:s.worldGroundReady,gate:s.startupViewGate,
   offer:s.presence.undergroundPickaxeOffer,blocked:s.sim.blockedCount,active:s.input.state.active,
   text:document.getElementById('scene-interact')?.textContent};
 });
 const script="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes();try{const r=s.rows.find(x=>x.name==='pickaxe');if(!r||r.closestMetres>=.23)throw Error('original pickaxe not reachable in support survey');console.log(JSON.stringify(compactSurveyChain(r.chain)));}finally{s.release();}";
 const route=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:65000,maxBuffer:4194304})) as P[];
 expect(route.length).toBeGreaterThan(1);
 await page.setViewportSize({width:1280,height:800});
 const face=async(yaw:number)=>{
  for(let i=0;i<10;i++){
   const p=(await read())!.pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));
   if(Math.abs(d)<.025)return;
   await page.mouse.move(640,400);await page.mouse.down();
   await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();
  }
  throw Error('native mine look did not settle');
 };
 const walk=async(goal:P)=>{
  const deadline=Date.now()+7500;
  for(;;){
   const p=(await read())!.pose,e=goal.east-p.east,n=goal.north-p.north,d=Math.hypot(e,n);
   if(d<.14){out.legs.push({goal,at:p});break;}
   if(Date.now()>deadline)throw Error('normal mine walk stopped at '+JSON.stringify({goal,pose:p}));
   await face(Math.atan2(e,n));await page.keyboard.down('w');
   try{
    let best=d;const until=Date.now()+Math.min(300,Math.max(100,d*130));
    do{
     await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
     const at=(await read())!.pose,left=Math.hypot(goal.east-at.east,goal.north-at.north);
     if(left<.14||left>best+.045)break;best=Math.min(best,left);
    }while(Date.now()<until);
   }finally{await page.keyboard.up('w');}
  }
 };
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.gate==='released'&&x.domain==='underground/mine'&&x.pose.grounded);},{timeout:50000}).toBe(true);
  out.start=await read();expect(Math.hypot(out.start.pose.east-route[0]!.east,out.start.pose.north-route[0]!.north)).toBeLessThan(.35);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  for(const target of route.slice(1))await walk(target);
  out.approach=await read();
  await expect(page.locator('#scene-interact')).toHaveText(/拾取营地旧镐/,{timeout:8000});
  // At the end of the approach the player is facing up the corridor, not
  // the table. Use ordinary drag-look toward the server's pinned pickup.
  const tool=out.approach.offer;
  expect(tool).toBeTruthy();
  const p=out.approach.pose;
  await face(Math.atan2(tool.east-p.east,tool.north-p.north));
  out.aimed=await read();
  await page.keyboard.press('e');
  await expect.poll(()=>out.inventory.some((x:any)=>x.claimed===true),{timeout:6500}).toBe(true);
  await expect.poll(async()=>(await read())?.offer===undefined).toBe(true);
  expect(out.inventory.filter((x:any)=>x.claimed===true)).toHaveLength(1);
  await page.screenshot({path:resolve(dir,'mine-camp-pickaxe.png')});
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=await read().catch(()=>null);await writeFile(resolve(dir,'mine-camp-pickaxe.json'),JSON.stringify(out,null,2));}
});
