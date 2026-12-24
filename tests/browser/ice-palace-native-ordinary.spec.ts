/** Isolated original west entry checkpoint; subsequent ordinary keyboard and
 * actual rendered/mounted town walk, production presence, original ice rite. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
test('native ice palace ordinary keyboard original west column harvest',async({page,context})=>{
 test.setTimeout(180000);
 const token=process.env.UW4_ICE_RITE_FIXTURE_TOKEN,dir=process.env.JA02_EVIDENCE_DIR;
 test.skip(!token||!dir,'explicit isolated ice rite fixture only');
 await mkdir(dir!,{recursive:true});await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:token!,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const out:any={scope:'isolated test guest at actual west entrance; ordinary keyboard, actual server/render. Not natural fresh spawn traversal.',errors:[],http:[],consoleErrors:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')out.consoleErrors.push(m.text().slice(0,400));});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const c=s.loader.getSlot('ice-palace'),core=s.loader.getSlot('original-ice-palace-core-r1');return {core:core?{state:core.state,error:core.error,roots:core.mounted?.roots.length}:null,slot:c?{state:c.state,error:c.error,roots:c.mounted?.roots.length}:null,pose:s.sim.pose,domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.worldGroundReady,gate:s.startupViewGate,log:s.log.slice(-8),groundTrace:s.groundTrace?.slice(-3),active:s.input.state.active,blocked:s.sim.blockedCount,rite:s.presence.icePalaceRiteView};});
 const btn=page.locator('#scene-interact');
 const activate=async()=>{if(!(await read())?.active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read())?.active,{timeout:8000}).toBe(true);}};
 const face=async(yaw:number)=>{await activate();for(let i=0;i<12;i++){const p=(await read())!.pose,e=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));if(Math.abs(e)<.025)return;await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-e/.002))),400,{steps:4});await page.mouse.up();}throw Error('view did not settle');};
 const walk=async(east:number,north:number)=>{
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
   const p=(await read())!.pose,dx=east-p.east,dn=north-p.north,d=Math.hypot(dx,dn);if(d<.12)return;
   await face(Math.atan2(dx,dn));await page.keyboard.down('w');
   try{let best=d;const stop=Date.now()+Math.max(85,Math.min(350,d*115));do{
    await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await read())!.pose,remaining=Math.hypot(east-q.east,north-q.north);if(remaining<.12||remaining>best+.04)break;best=Math.min(best,remaining);
   }while(Date.now()<stop);}finally{await page.keyboard.up('w');}
  }
  throw Error('ice palace ordinary walk stopped '+JSON.stringify(await read()));
 };
 try{
  await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p?.ready&&p.gate==='released'&&p.pose.grounded&&p.domain==='town'&&p.slot?.state==='mounted'&&p.core?.state==='mounted');},{timeout:75000}).toBe(true);
  out.start=await read();expect(out.start.rev).toBe(7);await activate();
  await walk(478.05,72);await walk(478.05,77.43);await face(0);
  await expect(btn).toContainText('采收冰晶碎片',{timeout:15000});
  out.before=await read();await page.screenshot({path:join(dir!,'ice-column-before-harvest.png')});
  await page.keyboard.press('e');
  await expect.poll(async()=>{const p=await read();return p?.rite?.result?.rite==='harvest'&&p.rite.result.accepted===true&&p.rite.state.harvestAvailable===false;},{timeout:15000}).toBe(true);
  out.after=await read();await page.screenshot({path:join(dir!,'ice-column-harvested.png')});
  const hash=createHash('sha256').update(token!).digest('hex'),ledger=join(dir!,'isolated-ledger');
  // Movement checkpoints are periodic and the ordinary leave flushes the
  // final accepted foot. Read the durable checkpoint after that actual leave.
  out.final=out.after;await page.close();
  await expect.poll(async()=>{const g=JSON.parse(await readFile(join(ledger,hash+'.json'),'utf8'));return Math.hypot(g.checkpoint.foot.east-478.05,g.checkpoint.foot.north-77.43);},{timeout:10000}).toBeLessThan(.25);
  const guest=JSON.parse(await readFile(join(ledger,hash+'.json'),'utf8'));
  const inventory=JSON.parse(await readFile(join(ledger,'underground-inventory-v1.json'),'utf8'));
  const fragments=inventory.players[guest.principal].fragments;
  expect(fragments['ice-crystal-shard']).toBe(2);expect(Object.keys(inventory.players)).toHaveLength(1);
  expect(guest.checkpoint.domain).toBe('town');expect(guest.checkpoint.revision).toBe(7);
  expect(Math.hypot(guest.checkpoint.foot.east-478.05,guest.checkpoint.foot.north-77.43)).toBeLessThan(.25);
  out.durable={foot:guest.checkpoint.foot,shards:fragments['ice-crystal-shard']};
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=out.final??await read().catch(()=>null);await writeFile(join(dir!,'ice-palace-native-fixture.json'),JSON.stringify(out,null,2));}
});
