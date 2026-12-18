import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {summitReleaseApproaches} from '../../src/shared/za22-summit-presence-domain';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {resolve} from 'node:path';
test('restored front gate visitor crosses to rear and returns with ordinary unlocked keyboard input',async({page,context})=>{
 const hike=process.env.UW4_SUMMIT_HIKE_RELEASE==='1',upperRepair=process.env.UW4_UPPER_CABLE_REPAIR==='1';
 test.setTimeout(hike||upperRepair?570000:180000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const ev:any={scope:'isolated saved N665, ordinary keyboard movement, real transfers; not fresh-spawn whole mountain',errors:[],http:[],legs:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain;return {p,domain:d,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),floor:s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24})?.topH,blocked:s.sim.blockedCount,escape:s.sim.needsEscape,active:s.input.state.active,locked:s.input.pointerLocked,release:s.input.releaseDiagnostic,initialHandshake:s.presence.initialTransportHandshakeOnly,protectedLock:s.presence.legacyTransportLocked,cover:!document.getElementById('loading-cover')!.hidden,pending:s.domainWorksets.pending,log:s.log,perf:(window as any).__uw4Perf.summary()};});
 const ready=async(d:string,rev:number)=>{await expect.poll(async()=>{const s=await read();return !!(s?.domain===d&&s.rev===rev&&s.ready&&s.p.grounded&&!s.escape&&!s.cover&&!s.pending&&s.status==='connected'&&Math.abs(s.floor-347)<.025);},{timeout:65000}).toBe(true);return (await read())!};
 const go=async(key:string,d:string,rev:number,n:number,sign:number)=>{
  await page.keyboard.down(key);
  try{await expect.poll(async()=>{const s=await read();return !!(s?.domain===d&&s.rev===rev&&s.p.grounded&&(s.p.north-n)*sign>=0);},{timeout:35000,intervals:[50,100,200]}).toBe(true);}
  finally{await page.keyboard.up(key);}
  const s=await ready(d,rev);expect(s.locked).toBe(false);expect(s.active).toBe(true);expect(Math.abs(s.p.east-300)).toBeLessThan(.25);ev.legs.push(s);
 };
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  ev.start=await ready('mountain',1);expect(Math.abs(ev.start.p.north-665)).toBeLessThan(.1);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  await expect.poll(async()=>({locked:(await read())?.locked,active:(await read())?.active})).toEqual({locked:false,active:true});
  await go('w','summit',2,672,1);
  await go('w','summit',2,710,1);
  await page.screenshot({path:resolve(dir,'rear-entry.png')});
  if(hike||upperRepair){
   ev.scope='accepted original front seam through real rear mountain hike; no transport, ticket or upper item injected';
   ev.hike=[];
   const source=JSON.parse(await readFile('assets-source/world-v4/legacy/q1/q1-public-summit-route.json','utf8'));
   expect(source.hiking.waypoints).toHaveLength(34);
   const tracked=()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice;
    return {p:s.sim.pose,domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,blocked:s.sim.blockedCount,
     bits:s.presence.getCableLineState(2),ready:s.worldGroundReady};
   });
   const face=async(target:number)=>{
    for(let i=0;i<11;i++){
     const a=target-(await tracked()).p.yaw,d=Math.atan2(Math.sin(a),Math.cos(a));
     if(Math.abs(d)<.014)return;
     await page.mouse.move(640,400);await page.mouse.down();
     await page.mouse.move(640+Math.max(-420,Math.min(420,Math.round(-d/.002))),400,{steps:4});await page.mouse.up();
    }
    throw Error('summit mouse aim did not settle');
   };
   const walk=async(target:{east:number;north:number;height:number},stop=.27)=>{
    const until=Date.now()+55000;
    for(;;){
     const q=await tracked(),p=q.p,e=target.east-p.east,n=target.north-p.north,d=Math.hypot(e,n);
     if(q.domain!=='summit'||q.rev!==2||Date.now()>until)throw Error('summit approach stopped '+JSON.stringify({target,q}));
     if(d<=stop&&p.grounded&&Math.abs(p.height-target.height)<1.3){ev.hike.push({goal:target,at:p,blocked:q.blocked});return;}
     await face(Math.atan2(e,n));
     if(d>7)await page.keyboard.down('Shift');
     try{await page.keyboard.press('w',{delay:Math.max(16,Math.min(d>7?650:155,Math.round((d-.07)*(d>7?95:133))))});}
     finally{if(d>7)await page.keyboard.up('Shift');}
    }
   };
   if(upperRepair){
    ev.scope='fresh guest starts the certified rear entrance and uses the prior real H800 global release; no repair, permissions or ride injected';
    ev.upperRepair={before:(await tracked()).bits,events:[]};
    expect(ev.upperRepair.before).toMatchObject({stage:'one-station',version:1,impacts:0});
    const action=page.locator('#scene-interact');
    const brake={east:277.32,north:697.96,height:347},wheel={east:280.84,north:697.96,height:347};
    const rack={east:280.6,north:698.04,height:347},frame={east:276.8,north:700,height:347};
    const survey=()=>page.evaluate(({brake})=>{
     const s=(window as any).__uw4Slice,slot=s.loader.getSlot('original-upper-workshop-r1');
     const p=s.sim.pose,ground=(e:number,n:number)=>s.support.query({domainId:'summit',east:e,north:n,heightH:347.43,maxDrop:.86})?.topH;
     return {p,state:slot?.state,rooms:slot?.mounted?.roots.length??0,surface:ground(brake.east,brake.north),
      blocked:s.support.bodyBlocked({domainId:'summit',east:brake.east,north:brake.north,standH:347,radius:.27,bodyHeight:1.8})};
    },{brake});
    await expect.poll(async()=>{ev.upperRepair.survey=await survey();return ev.upperRepair.survey.state;},{timeout:45000}).toBe('mounted');
    let first=await planOriginalPumpWalk(page,brake,.30,.31,94,27000);
    if(!first.length){
     // An actual repair tool has a usable perimeter, not a magic exact
     // centre. Each alternative is independently certified at 4 cm by Node.
     for(const p of [{east:277.92,north:697.36,height:347},{east:278.12,north:696.76,height:347}]){
      first=await planOriginalPumpWalk(page,p,.27,.39,76,22000);
      if(first.length)break;
     }
    }
    ev.upperRepair.first=first;expect(first.length).toBeGreaterThan(0);
    for(const p of first)await walk(p,.11);
    const interact=async(label:string,after:(v:any)=>boolean)=>{
     await expect(action).toContainText(label);
     await page.keyboard.press('e');
     await expect.poll(async()=>after((await tracked()).bits),{timeout:7000}).toBe(true);
     ev.upperRepair.events.push((await tracked()).bits);
    };
    for(let i=1;i<=9;i++)await interact('除锈 '+(i-1)+'/9',v=>v?.impacts===i);
    await interact('拉下手刹',v=>v?.brakePulled===true);
    await walk(wheel,.17);
    let aligned=false;
    for(let i=0;i<12&&!aligned;i++){
     const before=(await tracked()).bits.version;
     await interact('拉紧缆索',v=>v?.version>before);
     aligned=(await tracked()).bits.cableAligned===true;
     if(!aligned)await new Promise(resolve=>setTimeout(resolve,260));
    }
    expect(aligned).toBe(true);
    for(let i=1;i<=3;i++)await interact('绞紧缆索 '+(i-1)+'/3',v=>v?.cableTurns===i);
    for(let i=0;i<4;i++){
     await walk(rack,.17);
     await interact('取下配重',v=>v?.carriedWeight===i&&v?.carriedBySelf===true);
     await walk(frame,.17);
     await interact('挂上配重',v=>v?.weightMounted?.[i]===true&&v?.carriedWeight===null);
    }
    ev.upperRepair.after=await tracked();
    expect(ev.upperRepair.after.bits).toMatchObject({stage:'full-line',weightMounted:[true,true,true,true]});
    await page.screenshot({path:resolve(dir,'upper-ropeway-four-original-weights.png')});
    expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
    return;
   }
   for(const p of source.hiking.waypoints.slice(1)){
    await walk({east:source.hikingFrame.worldEastOffset+p.east,north:source.hikingFrame.worldNorthOffset+p.north,height:p.height});
   }
   ev.summit=await tracked();
   await page.screenshot({path:resolve(dir,'summit-after-original-hike.png')});
   const approach=summitReleaseApproaches[0]!;
   // Replan nearby objects against the mounted collision rather than cutting
   // the native walkway corners on the way to the upper station.
   const p=ev.summit.p;
   for(let i=1;i<=3;i++){
    const target={east:p.east+(approach.east-p.east)*i/3,north:p.north+(approach.north-p.north)*i/3,height:800};
    const steps=await planOriginalPumpWalk(page,target,.28);
    for(const step of steps.length?steps:[target])await walk(step,.15);
   }
   const action=page.locator('#scene-interact');
   await expect(action).toContainText('解锁山顶缆车');
   await page.screenshot({path:resolve(dir,'summit-original-cable-release.png')});
   await page.keyboard.press('e');
   await expect.poll(async()=>(await tracked()).bits?.stage,{timeout:6000}).toBe('one-station');
   ev.release=await tracked();
   expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
   return;
  }
  await go('s','mountain',3,665,-1);
  expect(ev.legs.at(-1).blocked).toBe(ev.start.blocked);expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{ev.final=await read().catch(()=>null);await writeFile(resolve(dir,'rear-seam-restored.json'),JSON.stringify(ev,null,2));await page.screenshot({path:resolve(dir,'rear-seam-final.png')}).catch(()=>{});console.log('F7_REAR_SEAM '+JSON.stringify({start:ev.start?.p,legs:ev.legs.map((s:any)=>({p:s.p,domain:s.domain,rev:s.rev,locked:s.locked,blocked:s.blocked})),failure:ev.failure,final:ev.final?.p,log:ev.final?.log,errors:ev.errors,http:ev.http}));}
});
