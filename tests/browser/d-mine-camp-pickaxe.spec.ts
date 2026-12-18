import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {continueOriginalMineCombat} from './helpers/original-mine-combat-circuit';
import type {MineRouteAtlas} from './helpers/original-mine-combat-atlas';
import {aimAtOriginalMineCreature} from './helpers/original-mine-snow-aim';
import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalWaterlineSite} from '../../src/client/engine/world/original-workface-ore';
import {snowSites} from '../../src/shared/original-mine-encounter-pins';
import {undergroundCampPickaxe} from '../../src/shared/underground-camp-pickaxe';
import {prepareDeepMineAims} from './d-friend-first-mine';
import {secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import {originalPumpSockets} from '../../src/client/engine/world/original-pump-interaction';
import {originalFirstShaftManifestPin,verifyOriginalFirstShaftManifest} from '../../src/client/engine/world/original-first-shaft';
import {createOriginalMineReturnLink} from '../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
type P={east:number;north:number;height:number};

test('a player walks from the previously accepted first mine bed and claims the authentic old pickaxe',async({page,context})=>{
 const circuitMode=process.env.UW4_MINE_COMBAT_CIRCUIT;
 const snowNatural=process.env.UW4_MINE_SNOW_NATURAL==='1';
 const bendScout=process.env.UW4_MINE_BEND_SCOUT==='1';
 const zombieFollow=process.env.UW4_FIRST_MINE_ZOMBIE_FOLLOW==='1';
 const allWaterline=zombieFollow||process.env.UW4_FIRST_MINE_WATERLINE_TRIO==='1';
 const returnToSurface=process.env.UW4_FIRST_MINE_PUMP_SURFACE==='1';
 test.setTimeout(circuitMode==='full'?1100000:returnToSurface||allWaterline?540000:360000);
 const continueToSecondShaft=process.env.UW4_FIRST_MINE_PICKAXE_TRAVEL==='1';
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const url=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(url.hostname).toBe('127.0.0.1');expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:url.origin,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:bendScout?'one previously accepted mine junction foot, no inventory or action seeded':'only prior first-shaft admission and bed point; no item or pickup preseed',errors:[],http:[],legs:[],inventory:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push(r.status()+' '+r.url());});
 if(snowNatural){
  out.snowWire={sent:[],acceptedFeet:[],ammunition:[],roster:[],vitals:[],transport:[]};
  const seen=(rows:unknown[],value:unknown)=>{rows.push(value);if(rows.length>18)rows.shift();};
  page.on('websocket',ws=>{
   seen(out.snowWire.transport,{event:'open',at:Date.now()});
   ws.on('close',()=>seen(out.snowWire.transport,{event:'close',at:Date.now()}));
   ws.on('framesent',f=>{if(typeof f.payload!=='string')return;try{
    const m=JSON.parse(f.payload);if(m.kind==='underground-action'&&m.intent?.action==='snow-combat')
     seen(out.snowWire.sent,{operation:m.intent.operation,site:m.intent.siteId,sequence:m.sequence,revision:m.domainRevision,at:Date.now()});
   }catch{/* no other personal request data */}});
   ws.on('framereceived',f=>{if(typeof f.payload!=='string')return;try{
    const m=JSON.parse(f.payload);
    if(m.type==='world-domain-foot'&&m.domain==='underground/mine')
     seen(out.snowWire.acceptedFeet,{foot:m.foot,seq:m.seq,at:Date.now()});
    if(m.kind==='underground-runtime'){
     const roster=Array.isArray(m.state?.encounters?.actors)?m.state.encounters.actors.length:null;
     const locked=m.state?.protectedMotion?.locked===true,knockedDown=!!m.state?.survival?.down,respawning=!!m.state?.survival?.spawn;
     const health=m.state?.survival?.health;
     if(Number.isFinite(health)&&out.snowWire.vitals.at(-1)?.health!==health)
      seen(out.snowWire.vitals,{health,locked,knockedDown,version:m.state?.version,at:Date.now()});
     const rows=out.snowWire.roster,last=rows.at(-1);
     if(last?.roster!==roster||last?.locked!==locked||last?.knockedDown!==knockedDown||last?.respawning!==respawning)
      seen(rows,{roster,locked,knockedDown,respawning,version:m.state?.version,at:Date.now()});
    }
    if(m.kind==='underground-runtime'&&m.state?.snowCombat)
     seen(out.snowWire.ammunition,{ammo:m.state.snowCombat.ammo,version:m.state.version,at:Date.now()});
   }catch{/* no other player data */}});
  });
 }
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
   waterline:s.presence.waterlineOreView,snow:s.presence.originalSnow?.ammo,
   transport:s.presence.transportKind,status:s.presence.currentStatus,guestMode:s.presence.guestMode,locked:s.presence.legacyTransportLocked,
   transfer:s.presence.transferPending(),visibility:document.visibilityState,
   rev:s.presence.domainRevisionValue,offers:s.presence.undergroundDepartureOffers.map((x:any)=>({kind:x.kind,mode:x.mode,target:x.targetDomain})),
   trip:s.presence.undergroundProtectedTrip?.kind,arrival:s.presence.protectedArrival?.receipt?.kind,pump:s.presence.undergroundPump,
   text:document.getElementById('scene-interact')?.textContent};
 });
 const script="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes();try{const r=s.rows.find(x=>x.name==='pickaxe');if(!r||r.closestMetres>=.23)throw Error('original pickaxe not reachable in support survey');console.log(JSON.stringify(compactSurveyChain(r.chain)));}finally{s.release();}";
 const build="import{buildOriginalMineCombatSchedule as load}from'./tests/world-v4/original-mine-combat-schedule.ts';console.log(JSON.stringify(await load()));";
 const schedule=circuitMode?JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',build],
  {encoding:'utf8',timeout:90000,maxBuffer:24*1024*1024})) as {routes:MineRouteAtlas;pickup:P[];members:string[]}:undefined;
 const route=bendScout?[]:schedule?.pickup??(JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:65000,maxBuffer:4194304})) as P[]);
 if(!bendScout)expect(route.length).toBeGreaterThan(1);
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
 const walk=async(goal:P,tolerance=.14)=>{
  const deadline=Date.now()+7500;
  for(;;){
   const p=(await read())!.pose,e=goal.east-p.east,n=goal.north-p.north,d=Math.hypot(e,n);
   if(d<tolerance){out.legs.push({goal,at:p});break;}
   if(Date.now()>deadline)throw Error('normal mine walk stopped at '+JSON.stringify({goal,pose:p}));
   await face(Math.atan2(e,n));
   if(tolerance<.12&&d<.4){
    await page.keyboard.press('w',{delay:12});
    continue;
   }
   await page.keyboard.down('w');
   try{
    let best=d;const until=Date.now()+Math.min(300,Math.max(100,d*130));
    do{
     const left=await page.evaluate(({east,north})=>new Promise<number>(resolve=>requestAnimationFrame(()=>{
      const at=(window as any).__uw4Slice.sim.pose;resolve(Math.hypot(east-at.east,north-at.north));
     })),goal);
     if(left<tolerance||left>best+.045)break;best=Math.min(best,left);
    }while(Date.now()<until);
   }finally{await page.keyboard.up('w');}
  }
 };
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.gate==='released'&&x.domain==='underground/mine'&&x.pose.grounded);},{timeout:50000}).toBe(true);
  out.start=await read();
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  if(bendScout){
   expect(Math.hypot(out.start.pose.east-4.27,out.start.pose.north-162.48)).toBeLessThan(.08);
   // Native 24-direction sweep found 75–120 degrees blocked, but 135
   // clear. Take the actual south-side exit rather than widening the wall.
   const turn={east:5.30,north:161.45,height:-91};await walk(turn,.075);
   const goal={east:11.30,north:157.21,height:-91};
   const routes=await planOriginalPumpWalk(page,goal,.19,.3,39,13000,1.2);expect(routes.length).toBeGreaterThan(0);
   for(const q of routes)await walk(q,.09);
   out.witness=await read();expect(out.witness.pose.grounded).toBe(true);
   expect(Math.hypot(out.witness.pose.east-goal.east,out.witness.pose.north-goal.north)).toBeLessThan(.28);
   await page.screenshot({path:resolve(dir,'mine-junction-south-route.png')});
   expect(out.errors).toEqual([]);expect(out.http).toEqual([]);return;
  }
  expect(Math.hypot(out.start.pose.east-route[0]!.east,out.start.pose.north-route[0]!.north)).toBeLessThan(.35);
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
  if(schedule&&['c01','b03'].includes(process.env.UW4_MINE_CIRCUIT_FOCUS??'')){
   out.circuit=[];
   await continueOriginalMineCombat({page,atlas:schedule.routes,members:schedule.members,frame:async()=>(await read())!,
    face,walk,save:async row=>{out.circuit.push(row);await writeFile(resolve(dir,'mine-camp-pickaxe.json'),JSON.stringify(out,null,2));}},true);
   expect(out.errors).toEqual([]);expect(out.http).toEqual([]);return;
  }
  if(snowNatural){
   const site=snowSites['mine1/snow/90-A-05'],target={east:site[0],north:site[1]+.46,height:-91};
   const path=await planOriginalPumpWalk(page,target,.2,.32,110,28000,1.2);
   expect(path.length).toBeGreaterThan(0);for(const q of path)await walk(q,.09);await walk(target,.13);
   const button=page.locator('#scene-interact');
   const snapshot=()=>page.evaluate(()=>((window as any).__uw4Slice.presence.originalSnakeViews)
    .filter((a:any)=>a.id.startsWith('mine1/90-A-05/')).map((a:any)=>({id:String(a.id),east:Number(a.east),north:Number(a.north),hits:Number(a.hits),phase:String(a.phase)}))) as
    Promise<Array<{id:string;east:number;north:number;hits:number;phase:string}>>;
   const attempts:unknown[]=[];out.snowAttempts=attempts;
   const before=await snapshot();expect(before).toHaveLength(3);expect(before.every(x=>x.hits===1)).toBe(true);
   const p=(await read())!.pose;await face(Math.atan2(site[0]-p.east,site[1]-p.north));
   await expect(button).toContainText('收集雪球',{timeout:12000});
   const sent=out.snowWire.sent.length;
   await page.waitForTimeout(200);await page.keyboard.press('e');
   await page.waitForTimeout(350);
   if(out.snowWire.sent.length===sent){out.gatheredWithVisibleButton=true;await button.click();}
   await expect.poll(async()=>(await read())?.snow,{timeout:6500}).toBe(1);
   // Change strategy after the close-range trace: leave the charging
   // group at the snow source, take an unobstructed firing step back,
   // then aim at its actual current mesh instead of the pre-charge pose.
   const firing={east:-48.65,north:152.16,height:-91};
   const retreat=await planOriginalPumpWalk(page,firing,.18,.22,24,3200,1.15);
   expect(retreat.length).toBeGreaterThan(0);for(const q of retreat)await walk(q,.09);await walk(firing,.14);
   const shelter=(await read())!.pose;
   const view=(await snapshot()).filter(a=>a.hits>0).sort((a,b)=>
    Math.hypot(a.east-shelter.east,a.north-shelter.north)-Math.hypot(b.east-shelter.east,b.north-shelter.north));
   const targetActor=view[0]!;
   await aimAtOriginalMineCreature(page,targetActor.id);
   await expect(button).toContainText('投掷雪球',{timeout:8000});
   attempts.push({targetActor,pose:(await read())?.pose});
   await page.keyboard.press('e');
   await expect.poll(async()=>(await read())?.snow,{timeout:6000}).toBe(0);
   await expect.poll(async()=>{out.snowAfter=await snapshot();return out.snowAfter.filter((r:any)=>r.phase==='defeated').length;},
    {timeout:2200}).toBeGreaterThan(0).catch(()=>{});
   await page.screenshot({path:resolve(dir,'original-mine-snowball-firing-result.png')});
   expect(out.snowAfter?.some((r:any)=>r.phase==='defeated'&&r.hits===0)).toBe(true);
   if(schedule){
    out.circuit=[];
    await continueOriginalMineCombat({page,atlas:schedule.routes,members:schedule.members,frame:async()=>(await read())!,
     face,walk,save:async row=>{out.circuit.push(row);await writeFile(resolve(dir,'mine-camp-pickaxe.json'),JSON.stringify(out,null,2));}},circuitMode==='full');
    await page.screenshot({path:resolve(dir,'original-mine-combat-circuit-final.png')});
   }
   expect(out.errors).toEqual([]);expect(out.http).toEqual([]);return;
  }
  if(process.env.UW4_FIRST_MINE_STARDUST==='1'){
   // Both guides come from the same exact mine collision, not a debug
   // teleport. Learn the route through the first accepted bed, then aim
   // at the actual visible waterline material using regular mouse input.
   const plan="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes();try{const r=s.rows.find(x=>x.name==='waterline');if(!r||r.closestMetres>=.23)throw Error('waterline stand not located in authoritative support');console.log(JSON.stringify(compactSurveyChain(r.chain)));}finally{s.release();}";
   const toStardust=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',plan],{encoding:'utf8',timeout:65000,maxBuffer:4194304})) as P[];
   expect(toStardust.length).toBeGreaterThan(1);
   const retreat=route.slice(0,-1).reverse();
   // Keep the certified pickaxe corner instead of cutting through its wall.
   await walk(retreat[0]!,.065);
   for(const p of retreat.slice(1))await walk(p);
   for(let i=1;i<toStardust.length;i++){
    const p=toStardust[i]!,a=toStardust[i-1]!,b=toStardust[i+1];
    const bend=b&&Math.abs(Math.atan2(p.east-a.east,p.north-a.north)-Math.atan2(b.east-p.east,b.north-p.north))>.4;
    await walk(p,bend?.070:.14);
   }
   const faceOre=async(to:P)=>{const p=(await read())!.pose;await face(Math.atan2(to.east-p.east,to.north-p.north));};
   await faceOre(originalWaterlineSite.face);
   const button=page.locator('#scene-interact');
   out.stardustBefore=await read();expect(out.stardustBefore.waterline).toMatchObject({hits:0,pickaxe:true});
   out.stardustHits=[];
   for(let i=1;i<=3;i++){
    // The preceding render can still show the old strike prompt. Wait for
    // the matching new rock mesh and respect the original 350ms host beat.
    if(i>1)await new Promise(resolve=>setTimeout(resolve,370));
    await expect(button).toContainText('开采星尘 '+(i-1)+'/3');
    await page.keyboard.press('e');
    await expect.poll(async()=>(await read())?.waterline?.hits,{timeout:8500}).toBe(i);
    out.stardustHits.push(await read());
   }
   await expect.poll(async()=>!!(await read())?.waterline?.coreId,{timeout:9000}).toBe(true);
   await faceOre(originalWaterlineSite.stand);
   await expect(button).toContainText('拾取矿核');
   await page.screenshot({path:resolve(dir,'original-star-dust-core-before-pickup.png')});
   await page.keyboard.press('e');
   await expect.poll(async()=>(await read())?.waterline?.coreId,{timeout:8500}).toBeUndefined();
   const ledger=resolve(process.env.DEVSPACE_MANAGED_TEMP!,'guest-ledger','underground-inventory-v1.json');
   const inventory=JSON.parse(await readFile(ledger,'utf8')).players;
   const stardust=Object.values(inventory).map((p:any)=>({held:p.pickaxe,stardust:p.cores.stardust??0}));
   expect(stardust).toEqual([{held:true,stardust:2}]);
   out.stardustOwned=stardust[0];out.stardustAfter=await read();
   await page.screenshot({path:resolve(dir,'original-star-dust-picked-up.png')});
   if(process.env.UW4_FIRST_MINE_WATERLINE_COMBAT==='1'){
    const actors=()=>page.evaluate(()=>((window as any).__uw4Slice.presence.originalSnakeViews)
      .map((x:any)=>({id:String(x.id),east:Number(x.east),north:Number(x.north),hits:Number(x.hits),phase:String(x.phase)}))) as
     Promise<Array<{id:string;east:number;north:number;hits:number;phase:string}>>;
    const encounter=await actors();
    expect(encounter).toHaveLength(28);
    const id='mine1/90-D-01/1';
    out.waterlineCombat={first:encounter.find(a=>a.id===id),receipt:[]};
    expect(out.waterlineCombat.first).toMatchObject({id,hits:1});
    for(let i=0;i<8;i++){
     const a=(await actors()).find(s=>s.id===id)!;if(!a.hits)break;
     const p=(await read())!.pose,dist=Math.hypot(p.east-a.east,p.north-a.north);
     if(dist>1.85){
      // Walk a near-side approach using the live capsule, never move the
      // actual guest with the probe or override a combat or sight decision.
      const approach={east:a.east+(p.east-a.east)*1.54/dist,north:a.north+(p.north-a.north)*1.54/dist,height:p.height};
      const path=await planOriginalPumpWalk(page,approach,.18);
      if(path.length)for(const q of path)await walk(q,.085);
     }
     const before=(await actors()).find(s=>s.id===id)!;if(!before.hits)break;
     await faceOre({...before,height:-91});
     if(!(await button.textContent())?.includes('挥镐击退岩蛇')){
      await new Promise(resolve=>setTimeout(resolve,250));continue;
     }
     const file=i===0?'original-waterline-snake-offer.png':undefined;
     if(file)await page.screenshot({path:resolve(dir,file)});
     await page.keyboard.press('e');
     await new Promise(resolve=>setTimeout(resolve,700));
     out.waterlineCombat.receipt.push((await actors()).find(s=>s.id===id));
    }
    out.waterlineCombat.final=(await actors()).find(s=>s.id===id);
    expect(out.waterlineCombat.final).toMatchObject({phase:'defeated',hits:0});
    expect((await actors()).filter(a=>a.hits===0).length).toBeGreaterThanOrEqual(1);
    if(allWaterline){
     const ids=['mine1/90-D-02/1','mine1/90-D-03/1'];out.waterlineAdditional=[];
     if(zombieFollow)ids.push('mine1/90-C-02/1');
     for(const id of ids){
      const isZombie=id==='mine1/90-C-02/1';
      if(id==='mine1/90-D-02/1'){
       // Indexed mine support and actual controls both verified this side of
       // the junction separately from combat, on the witnessed H-91 floor.
       const entry={east:4.27,north:162.48,height:-91};
       const approach=await planOriginalPumpWalk(page,entry,.16,.3,68,15000,1.1);
       for(const q of approach)await walk(q,.07);
       await walk(entry,.08);
       await walk({east:5.30,north:161.45,height:-91},.075);
       const side={east:11.30,north:157.21,height:-91};
       const path=await planOriginalPumpWalk(page,side,.19,.3,39,13000,1.2);
       expect(path.length).toBeGreaterThan(0);for(const q of path)await walk(q,.085);
      }
      const attempts:any[]=[];let settled=false;
      for(let i=0;i<(isZombie?22:12);i++){
       const before=(await actors()).find(a=>a.id===id)!;
       if(before.hits===0){settled=true;break;}
       const p=(await read())!.pose,dx=p.east-before.east,dn=p.north-before.north,d=Math.hypot(dx,dn);
       if(d>1.75){
        let route:P[]=[];
        for(const turn of [0,.70,-.70,1.40,-1.40]){
         const heading=Math.atan2(dx,dn)+turn;
         const target={east:before.east+1.35*Math.sin(heading),north:before.north+1.35*Math.cos(heading),height:p.height};
         route=await planOriginalPumpWalk(page,target,.18,isZombie?.42:.30,isZombie?90:70,isZombie?26000:16000,1.1);if(route.length)break;
        }
        // Analogue probes can clear a long diagonal that fixed keyboard
        // rounding cuts into the corner. Preserve real short bends; never
        // snap or lift the player to the surveyed target.
        for(const q of route)await walk(q,.07);
       }
       const at=(await actors()).find(a=>a.id===id)!;await faceOre({...at,height:-91});
       const text=(await button.textContent())??'';attempts.push({i,at,text,pose:(await read())?.pose});
       if(text.includes(isZombie?'挥镐击退僵尸矿工':'挥镐击退岩蛇'))await page.keyboard.press('e');
       await new Promise(resolve=>setTimeout(resolve,720));
      }
      const end=(await actors()).find(a=>a.id===id);out.waterlineAdditional.push({id,end,attempts});
      expect(end).toMatchObject({phase:'defeated',hits:0});expect(settled||end?.hits===0).toBe(true);
     }
     await page.screenshot({path:resolve(dir,'original-waterline-three-snakes-cleared.png')});
    }
   }
  }
  if(continueToSecondShaft){
   const aims=prepareDeepMineAims();
   // Same authenticated guest and real first-mine inventory. Return to
   // the bed's already certified fork before joining the existing shaft path.
   const bed=route[0]!,start=aims[0]!;
   expect(Math.hypot(bed.east-start.east,bed.north-start.north,bed.height-start.height)).toBeLessThan(.15);
   const retreat=route.slice(0,-1).reverse();
   // On the outbound 90° turn, actual movement stayed on the centerline.
   // The reverse stopped .126m short and ran into the wall when steering
   // to the next corridor target. Preserve that measured corner first.
   await walk(retreat[0]!,.065);
   for(const target of retreat.slice(1))await walk(target);
   for(const target of aims.slice(1))await walk(target);
   out.upper=await read();
   const mode=async()=>(await read())?.offers.find((a:any)=>a.kind==='lift'&&a.target==='underground/mine-2')?.mode;
   const button=page.locator('#scene-interact');
   await expect.poll(mode,{timeout:20000}).toMatch(/^(call|board)$/);
   if(await mode()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
   await expect.poll(mode,{timeout:40000}).toBe('board');
   await expect(button).toContainText('乘坐升降笼');await button.click();
   await expect.poll(async()=>(await read())?.arrival,{timeout:45000}).toBe('lift');
   await expect(button).toContainText('确认受理抵达');await button.click();
   await expect.poll(async()=>{
    const x=await read();
    return x?.domain==='underground/mine-2'&&x.rev===out.upper.rev+1&&x.ready&&x.pose.grounded&&x.pose.height===-140&&x.pump?.heldPickaxe===true;
   },{timeout:45000}).toBe(true);
   out.lower=await read();
   await page.screenshot({path:resolve(dir,'second-shaft-with-original-pickaxe.png')});
   if(process.env.UW4_FIRST_MINE_PUMP_REPAIR==='1'){
    const script="import {surveyOriginalPumpApproach} from './tests/world-v4/original-pump-walk-survey.ts';console.log(JSON.stringify(await surveyOriginalPumpApproach()));";
    const proved=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:20000})) as {checks:number;waypoints:P[]};
    expect(proved.checks).toBeGreaterThan(1000);out.pumpPath=proved;
    for(const n of [2,12,22,32,42,52,62,72,82,92,102,112.8])await walk(secondMineToWorld({east:0,north:n,height:0}));
    for(const q of proved.waypoints.slice(1)){
     const from=(await read())!.pose,n=Math.ceil(Math.hypot(q.east-from.east,q.north-from.north)/7);
     // A real corner at e132.73/n153.45 was cut by the ordinary 14cm
     // stop radius. Keep that authored 90° walkway, including both walls.
     const bend=q.east>132&&q.east<133&&q.north>153&&q.north<154.5;
     for(let i=1;i<=n;i++)await walk({east:from.east+(q.east-from.east)*i/n,north:from.north+(q.north-from.north)*i/n,height:q.height},bend&&i===n ? .075 : .14);
    }
    out.crank=await read();
    const aimAt=async(key:keyof typeof originalPumpSockets)=>{
     const q=originalPumpSockets[key].aim,p=(await read())!.pose;
     await face(Math.atan2(q.east-p.east,q.north-p.north));
    };
    await aimAt('pump');await expect(button).toContainText('长按排水机');
    await page.keyboard.down('e');
    try{await expect.poll(async()=>(await read())?.pump?.stage,{timeout:18000}).toBe('jammed');}
    finally{await page.keyboard.up('e');}
    out.jam=await read();
    // Read the current mounted capsule geometry from the actual signed foot.
    // A fixed corner from a previous visitor missed this run by centimeters.
    out.capRoute=await planOriginalPumpWalk(page,originalPumpSockets['open-cover'].foot);
    expect(out.capRoute.length,'original cap support route').toBeGreaterThan(0);
    for(let i=0;i<out.capRoute.length;i++)await walk(out.capRoute[i],i===out.capRoute.length-1?.115:.065);
    await aimAt('open-cover');await expect(button).toContainText('拆开维护盖');await page.keyboard.press('e');
    await expect.poll(async()=>(await read())?.pump?.stage,{timeout:6000}).toBe('cover-open');
    out.cover=await read();expect(out.cover.pump.heldPickaxe).toBe(true);
    out.strikes=[];
    for(let hit=1;hit<=3;hit++){
     await aimAt('strike-blockage');await expect(button).toContainText('敲除堵塞石');await page.keyboard.press('e');
     await expect.poll(async()=>{const v=(await read())?.pump;return hit===3?v?.stage==='blockage-cleared':v?.repairHits===hit;},{timeout:6500}).toBe(true);
     out.strikes.push(await read());
    }
    await page.screenshot({path:resolve(dir,'original-pump-blockage-cleared.png')});
    await walk(originalPumpSockets['reset-lever'].foot);
    await aimAt('reset-lever');await expect(button).toContainText('压下复位杆');await page.keyboard.press('e');
    await expect.poll(async()=>{const v=(await read())?.pump;return v?.stage==='running'&&v.repairedJams===1;},{timeout:6500}).toBe(true);
    out.reset=await read();await page.screenshot({path:resolve(dir,'original-pump-repaired.png')});
    if(process.env.UW4_FIRST_MINE_PUMP_RETURN==='1'){
     // Same legitimate guest takes the original corridor in reverse and
     // uses the registered lift; keep the tool and repaired state in the
     // recorded receipt, with no synthetic return landing.
     const pumpReturn=await planOriginalPumpWalk(page,originalPumpSockets.pump.foot);
     out.pumpReturn=pumpReturn;expect(pumpReturn.length).toBeGreaterThan(0);
     for(let i=0;i<pumpReturn.length;i++)await walk(pumpReturn[i],i===pumpReturn.length-1?.11:.065);
     for(const q of proved.waypoints.slice(0,-1).reverse()){
      const from=(await read())!.pose,n=Math.ceil(Math.hypot(q.east-from.east,q.north-from.north)/7);
      for(let i=1;i<=n;i++){
       const target={east:from.east+(q.east-from.east)*i/n,north:from.north+(q.north-from.north)*i/n,height:q.height};
       const bend=q.east>132&&q.east<133&&q.north>153&&q.north<154.5&&i===n;
       if(!bend){await walk(target);continue;}
       const path=await planOriginalPumpWalk(page,target,.075);
       expect(path.length,'reverse bank bend from the live capsule').toBeGreaterThan(0);
       (out.reverseBend??=[]).push(path);
       for(const point of path)await walk(point,.065);
      }
     }
     for(const n of [102,92,82,72,62,52,42,32,22,12,2])await walk(secondMineToWorld({east:0,north:n,height:0}));
     await walk(out.lower.pose);
     const mine='underground/mine',returnMode=async()=>(await read())?.offers.find((a:any)=>a.kind==='lift'&&a.target===mine)?.mode;
     await expect.poll(returnMode,{timeout:22000}).toMatch(/^(call|board)$/);
     if(await returnMode()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
     await expect.poll(returnMode,{timeout:40000}).toBe('board');
     await expect(button).toContainText('乘坐升降笼');await button.click();
     await expect.poll(async()=>(await read())?.arrival,{timeout:45000}).toBe('lift');
     await expect(button).toContainText('确认受理抵达');await button.click();
     await expect.poll(async()=>{const x=await read();return x?.domain===mine&&x.rev===out.lower.rev+1&&x.ready&&x.pose.grounded&&Math.abs(x.pose.height-out.upper.pose.height)<.12;},{timeout:45000}).toBe(true);
     out.returned=await read();await page.screenshot({path:resolve(dir,'original-pump-guest-returned-to-upper-shaft.png')});
     if(returnToSurface){
      for(const point of aims.slice(0,-1).reverse())await walk(point);
      const raw=await readFile('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json');
      const room=await verifyOriginalReturnRoom(Uint8Array.from(raw).buffer);
      for(const p of createOriginalMineReturnLink(room,'survey').waypoints.slice(1))await walk(p);
      const rawShaft=await readFile('public'+originalFirstShaftManifestPin.uri);
      const {geometry}=await verifyOriginalFirstShaftManifest(Uint8Array.from(rawShaft).buffer);
      const target=geometry.shaft.domainId,floor=geometry.shaft.height;
      const offered=async()=>(await read())?.offers.find((a:any)=>a.kind==='return-shaft'&&a.target===target)?.mode;
      await expect.poll(offered,{timeout:20000}).toMatch(/^(call|board)$/);
      if(await offered()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
      await expect.poll(offered,{timeout:40000}).toBe('board');
      await expect(button).toContainText('乘坐升降笼');await button.click();
      await expect.poll(async()=>(await read())?.arrival,{timeout:45000}).toBe('return-shaft');
      await expect(button).toContainText('确认受理抵达');await button.click();
      await expect.poll(async()=>{const x=await read();return x?.domain===target&&x.rev===out.returned.rev+1&&x.ready&&x.pose.grounded&&Math.abs(x.pose.height-floor)<.12;},{timeout:45000}).toBe(true);
      out.surface=await read();await page.screenshot({path:resolve(dir,'original-pump-guest-returned-to-surface.png')});
     }
    }

   }
  }
  expect(out.errors).toEqual([]);expect(out.http).toEqual([]);
 }finally{out.final=await read().catch(()=>null);await writeFile(resolve(dir,'mine-camp-pickaxe.json'),JSON.stringify(out,null,2));}
});
