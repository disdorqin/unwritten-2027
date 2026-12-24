/** Same existing live ordinary guest. No seed/restore writer, direct movement,
 * altered calendar, inventory injection, or fabricated D07 receipt. */
import {expect,type Page} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Group} from 'three';
import {mountSkyCity} from '../../../tools/voxel-tavern/town-blockout/sky-city';
import {createMainSummitRegistrationLandmarks} from '../../../tools/voxel-tavern/town-blockout/main-summit-registration';
import {summitReleaseApproaches} from '../../../src/shared/za22-summit-presence-domain';
import {createFittedStarportAssemblySite,starportAssemblyParts} from '../../../src/shared/starport-assembly';
import {originalCloudRunwayStart} from '../../../src/shared/original-cloud-runway';
import {townDayMs} from '../../../src/shared/town-night-window';
import {skyDreamResidentStations} from '../../../src/shared/sky-dream-residents';
import {readSummitPassportReply,type SummitPassportProgress} from '../../../src/shared/summit-passport';
import {planOriginalPumpWalk} from './original-pump-walk';
import {createSkyKeyboardFlightProfile} from './sky-keyboard-flight-profile';
import {driveD19Real,observeD19Real} from '../d19-real-cockpit-driver';
type P={east:number;north:number;height:number};
const H=(east:number,north:number,height:number):P=>({east,north,height});
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const err=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
/** Register BEFORE the first WS join; existing same-page callers pass this
 * collector through their real previous material/permit/cable segments. */
export function observeSkyNaturalContinuation(page:Page){
 const evidence:{[key:string]:any}={scope:'same live ordinary guest; isolated evidence; no grants or clock changes',errors:[],http:[],packets:[],legs:[],flight:[]};
 let passport:SummitPassportProgress|undefined;
 page.on('pageerror',e=>evidence.errors.push(e.message));
 const record=(payload:string)=>{
  try{const v=JSON.parse(payload),p=readSummitPassportReply(v);if(p)passport=p.progress;
   if(p||v.kind?.startsWith('sky-dream')||v.kind?.startsWith('weiyang-elevator')||v.type==='world-domain-transfer')evidence.packets.push(v);
  }catch{}
 };
 page.on('response',async r=>{
  const path=new URL(r.url()).pathname;
  if(r.status()>=400&&!path.endsWith('/favicon.ico'))evidence.http.push({status:r.status(),path});
  // Official fallback wire is still a real accepted server packet, not a
  // local guess that removing an object/label awarded the passport.
  if(/\/presence\/poll(?:\/join)?$/.test(path)&&r.ok())try{
   const x=await r.json();for(const f of x?.messages??[])if(f.t==='text'&&typeof f.d==='string')record(f.d);
  }catch{}
 });
 page.on('websocket',ws=>ws.on('framereceived',f=>{if(typeof f.payload==='string')record(f.payload);}));
 return {evidence,passport:()=>passport,d19:observeD19Real(page)};
}
export async function driveSkyNaturalContinuation(page:Page,dir:string,obs:ReturnType<typeof observeSkyNaturalContinuation>,stopAtD19=false){
 await mkdir(dir,{recursive:true});const ev=obs.evidence,button=page.locator('#scene-interact');
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;const p=s.presence;
  return {foot:{...s.sim.pose},active:s.input.state.active,ready:s.worldGroundReady,gate:s.startupViewGate,domain:p.currentDomain,rev:p.domainRevisionValue,status:p.currentStatus,locked:p.legacyTransportLocked,
   flight:p.legacyTransportState.flight,arrival:p.protectedArrival,night:p.townEnvironment?.night,ride:p.cableRideState,scene:p.cableStationScene,offer:p.cableDockOffer,line:p.getCableLineState(2),dream:p.skyDreamState,
   elevator:p.weiyangElevator,d07:p.d07Joint,service:p.d07Service,d09:p.d09Fleet,text:document.getElementById('scene-interact')?.textContent};
 });
 const save=async(name:string)=>{ev[name]=await read();await writeFile(join(dir,'sky-natural-continuation.json'),JSON.stringify(ev,null,2));};
 const wait=async(f:(s:any)=>boolean,timeout=20000)=>expect.poll(async()=>f(await read()),{timeout}).toBe(true);
 const ready=async(domain:string)=>wait(s=>s?.domain===domain&&s.ready&&s.foot.grounded&&s.status==='connected'&&!s.locked,90000);
 const activate=async()=>{if(!(await read())?.active){const v=page.viewportSize()!;await page.locator('#app-canvas').click({position:{x:v.width/2,y:v.height/2}});await wait(s=>s?.active,8000);}};
 const face=async(yaw:number)=>{
  await activate();const v=page.viewportSize()!,x=v.width/2,y=v.height/2;
  for(let i=0;i<12;i++){const s=await read(),delta=err(yaw,s!.foot.yaw);if(Math.abs(delta)<.019)return;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+Math.max(-420,Math.min(420,Math.round(-delta/.002))),y,{steps:4});await page.mouse.up();}
  throw Error('ordinary view heading unavailable');
 };
 const walk=async(t:P,tolerance=.13,allowDomain?:string)=>{
  const start=await read(),domain=allowDomain??start?.domain,deadline=Date.now()+55000;
  for(;;){const r=await read(),p=r!.foot,d=dist(p,t);
   if(r?.domain!==domain||Date.now()>deadline)throw Error('ordinary walk stopped '+JSON.stringify({t,r}));
   if(d<=tolerance&&p.grounded&&Math.abs(p.height-t.height)<.4){ev.legs.push({domain,goal:t,at:p});return;}
   await face(Math.atan2(t.east-p.east,t.north-p.north));await page.keyboard.down('w');
   try{const stop=Date.now()+Math.min(650,Math.max(d<.4?12:80,d*116));let best=d;
    do{await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=dist((await read())!.foot,t);if(q<=tolerance||q>best+.04)break;best=Math.min(best,q);}while(Date.now()<stop);
   }finally{await page.keyboard.up('w');}
  }
 };
 const routed=async(t:P,tolerance=.17)=>{
  const s=await read();if(dist(s!.foot,t)<=tolerance&&Math.abs(s!.foot.height-t.height)<.4)return;
  const route=await planOriginalPumpWalk(page,t,Math.min(.18,tolerance),.32,80,28000,3);
  if(!route.length)throw Error('original mounted capsule route unavailable '+JSON.stringify({t,foot:s!.foot,domain:s!.domain}));
  for(const p of route)await walk(p,.12);await walk(t,tolerance);
 };
 const action=async(label:string,click=false)=>{await expect(button).toContainText(label,{timeout:18000});if(click)await button.click();else{await activate();await page.keyboard.press('e');}};
 const summitRoute=JSON.parse(await readFile('assets-source/world-v4/legacy/q1/q1-public-summit-route.json','utf8'));
 const hike:P[]=summitRoute.hiking.waypoints.map((p:any)=>H(summitRoute.hikingFrame.worldEastOffset+p.east,summitRoute.hikingFrame.worldNorthOffset+p.north,p.height));
 const landmarks=createMainSummitRegistrationLandmarks().summit.routes;
 const lodge=(p:P)=>H(300+p.east,676+p.north,p.height);
 const travelSeam=async(destination:'mountain'|'summit')=>{
  await face(destination==='summit'?0:Math.PI);await page.keyboard.down('w');
  try{await wait(s=>s?.domain===destination&&s.foot.grounded,45000);}finally{await page.keyboard.up('w');}
  await ready(destination);
 };
 const stamp=async(label:string,done:(p:SummitPassportProgress)=>boolean)=>{
  if(obs.passport()&&done(obs.passport()!))return;
  await action(label);await expect.poll(()=>!!obs.passport()&&done(obs.passport()!),{timeout:10000}).toBe(true);
 };
 // H800 / H347 only. The previous team owns the natural mining, 12-stone,
 // sheep true-time and forge path. If carried receipts are absent, stop.
 const snowWingAndReturn=async()=>{
  let s=await read();if(s?.domain==='summit'&&Math.abs(s.foot.height-347)<1){await routed(H(300,672,347));await travelSeam('mountain');s=await read();}if(s?.domain==='mountain'&&Math.abs(s.foot.height-347)<1){
   await ready('mountain');
   await wait(r=>!!r?.flight?.assembly,30000);s=await read();const a=s!.flight?.assembly;if(a?.carried.includes('snow-wing')||a?.installed.includes('snow-wing'))return;
   await routed(H(306,659,347));await stamp('云台护照盖章',p=>p.cloudStamped);
   await routed(H(300,665,347));await travelSeam('summit');
   for(const p of hike.slice(1))await walk(p,.25);
   for(const p of landmarks.fromTrail){const t=lodge(p);await routed(t);if(p.east===50&&p.north===998)await stamp('山顶护照盖章',x=>x.summitStamped);}
  }else if(s?.domain==='summit'&&Math.abs(s.foot.height-800)<1){
   await ready('summit');
   // Already on the registered original H800 floor, not an arbitrary spawn.
   const points=landmarks.fromCable.map(lodge),near=points.reduce((i,p,j)=>dist(s!.foot,p)<dist(s!.foot,points[i]!)?j:i,0);
   for(const p of points.slice(near))await routed(p);
   if(!obs.passport()?.summitStamped){await routed(H(350,1674,800));await stamp('山顶护照盖章',p=>p.summitStamped);}
  }else throw Error('continuation needs actual H347 or H800 accepted foot');
  if(!obs.passport()?.summitRegistered){await routed(H(362.5,1690,800));await stamp('山顶护照登记',p=>p.summitRegistered);}
  for(const p of [H(365.55,1690,800),H(365.55,1692.1,800),H(366.62,1692.1,800)])await routed(p);
  await face(Math.PI/2);if(!obs.passport()?.snowWingClaimed)await stamp('领取雪翼',p=>p.snowWingClaimed===true);
  await save('actualWing');
  s=await read();
  for(const p of [H(365.55,1692.1,800),H(365.55,1690,800)])await routed(p);
  if(s?.line?.stage==='full-line'){
   const path=landmarks.fromCable.map(lodge);for(const p of [...path].reverse())await routed(p);
   await wait(r=>r?.scene?.line===2&&r.scene.cabins.some((c:any)=>Math.abs(c.height-800)<.2),townDayMs+15000);
   const cabin=(await read())!.scene.cabins.find((c:any)=>Math.abs(c.height-800)<.2).cabin as 0|1;
   await routed(summitReleaseApproaches[cabin]);
   await expect(button).toContainText('登乘'+(cabin+1)+'号车厢',{timeout:townDayMs+15000});await action('登乘');
   await wait(r=>r?.ride?.ride?.line===2&&r.ride.ride.cabin===cabin&&r.ride.locked);
   await expect(button).toContainText('到站下车',{timeout:townDayMs+300000});await action('到站下车',true);
   await wait(r=>r?.domain==='summit'&&r.ready&&!r.ride.locked&&r.foot.grounded&&Math.abs(r.foot.height-347)<.2,60000);
  }else{
   // Real original reverse hiking geometry; do not construct a repaired cable.
   for(const p of [...landmarks.fromTrail].reverse())await routed(lodge(p));
   for(const p of [...hike].reverse())await walk(p,.25);
  }
  await routed(H(300,672,347));await travelSeam('mountain');await save('actualCloudReturn');
 };
 const assembleAndFly=async()=>{
  await ready('mountain');
  const rack=createFittedStarportAssemblySite(H(324,657,347)),names={'snow-wing':'雪翼',booster:'助推器','navigation-core':'导航芯'};
  await wait(r=>r?.flight?.assembly,30000);
  for(const part of starportAssemblyParts){
   const a=(await read())!.flight!.assembly;if(a.installed.includes(part))continue;
   if(!a.carried.includes(part))throw Error('actual same-guest equipment receipt missing: '+part);
   const socket=rack.sockets[part];await routed(H(socket.east,socket.north-1.6,socket.height));
   await action('安装'+names[part]);await wait(r=>r.flight?.assembly?.installed.includes(part));await save('installed-'+part);
  }
  const a=(await read())!.flight!.assembly;expect(a.installed.length).toBe(3);
  if(!a.ignited){
   await routed(H(rack.ignitionPoint.east,rack.ignitionPoint.north-1.6,347));
   // Original server-published first overlap minute, never a local reschedule.
   await wait(r=>r?.night?.layersOverlap===true,townDayMs+15000);
   await action('点火');await wait(r=>r.flight?.assembly?.ignited===true,12000);await save('actualIgnited');
  }
  await routed(originalCloudRunwayStart);await face(Math.PI/2);
  await wait(r=>r?.flight?.launchReady===true,30000);await action('从云台跑道起飞');
  await wait(r=>r?.flight?.flight?.flight,15000);await save('actualLaunched');
  const profile=createSkyKeyboardFlightProfile(),held=new Set<string>();let throttle='',seq=-1,lastTime=-1,deadline=Date.now()+350000;
  const key=async(k:string,on:boolean)=>{if(on&&!held.has(k)){await page.keyboard.down(k);held.add(k);}else if(!on&&held.has(k)){await page.keyboard.up(k);held.delete(k);}};
  try{
   for(;;){
    const r=await read(),f=r?.flight?.flight,p=f?.flight;
    if(!p||!f||Date.now()>deadline)throw Error('real flight control/telemetry deadline');
    if(p.recovery)throw Error('real flight recovered: '+p.recovery);
    if(p.phase==='landed'){if(!r.flight.awaitingSky||p.touchdown!=='roof')throw Error('not actual accepted original roof landing');ev.touchdown=p;expect(p.fuelSeconds).toBeLessThan(ev.actualLaunched.flight.flight.flight.fuelSeconds);expect(p.fuelSeconds).toBeGreaterThan(0);expect(ev.flight.some((x:any)=>x.point.height>750)).toBe(true);break;}
    // Read only the last server-owned accepted flight and outstanding inputs.
    // No JS pose/control dispatch: all commands are trusted real keys.
    if(seq<0||f.inputSequence>seq&&p.elapsed>=lastTime+.19){
     const q=profile.next(p);seq=f.inputSequence;lastTime=p.elapsed;
     if(throttle!==q.throttle){await page.keyboard.press(q.throttle==='full'?'3':'1');throttle=q.throttle;}
     await key('a',q.turn===-1);await key('d',q.turn===1);await key('s',q.pitch===-1);await key('w',q.pitch===1);
     if(ev.flight.length===0||p.elapsed-ev.flight.at(-1).elapsed>=1)ev.flight.push({...p,driverStage:q.stage});
    }
    await page.waitForTimeout(70);
   }
  }finally{for(const k of held)await page.keyboard.up(k);}
  await expect(button).toContainText('确认受理抵达 sky',{timeout:60000});await action('确认受理抵达 sky',true);await ready('sky');await save('actualSkyArrival');
 };
 const skyDreamAndOrbital=async()=>{
  await ready('sky');await wait(r=>r?.dream?.active===true||r?.dream?.mask===15,30000);
  const city=mountSkyCity(new Group());city.show('full');const m=city.footModel()!;
  const local=(p:P)=>({x:p.east,y:p.height-750,z:-p.north}),world=(p:{x:number;y:number;z:number})=>H(p.x,-p.z,750+p.y);
  // Ground path planner over the original host model, not a new floor.
  // Browser still walks every source-checked segment with ordinary input.
  const groundPath=async(t:P)=>{
   const s=(await read())!.foot,a=local(s),b=local(t);
   if(dist(s,t)<.11)return;
   if(Math.abs((m.step(a,b.x,b.z)?.y??Infinity)-b.y)<.01){await walk(t,.10);return;}
   type Q={p:typeof a;route:(typeof a)[];i:number;j:number};
   const grid=.6,seen=new Set(['0:0']),q:Q[]=[{p:a,route:[],i:0,j:0}];let out:Q|undefined;
   for(let i=0;i<q.length&&i<25000;i++){
    const u=q[i]!,f=m.step(u.p,b.x,b.z);if(f&&Math.abs(f.y-b.y)<.01){out={...u,route:[...u.route,f]};break;}
    for(const [di,dj] of [[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const x=u.i+di!,z=u.j+dj!,key=x+':'+z;if(seen.has(key)||Math.abs(x)>150||Math.abs(z)>150)continue;
     seen.add(key);const p=m.step(u.p,a.x+x*grid,a.z+z*grid);if(!p||Math.abs(p.y)>.025)continue;
     q.push({p,route:[...u.route,p],i:x,j:z});
    }
   }
   if(!out)throw Error('original sky ground route unavailable '+JSON.stringify({s,t}));
   const full=[a,...out.route];for(let i=0;i<full.length-1;){
    let j=full.length-1;while(j>i+1&&(!m.step(full[i]!,full[j]!.x,full[j]!.z)||Math.hypot(full[j]!.x-full[i]!.x,full[j]!.z-full[i]!.z)>12))j--;
    await walk(world(full[j]!),.10);i=j;
   }
   await walk(t,.09);
  };
  const tower=m.towerRoute.map(([x,y,z])=>H(x,-z,750+y));
  const ascendTower=async()=>{await groundPath(tower[0]!);for(const p of tower.slice(1))await walk(p,.065);};
  const descendTower=async()=>{for(const p of [...tower.slice(0,-1)].reverse())await walk(p,.065);};
  const dialogue=async(index:number,expected:number)=>{
   const [who,x,z]=skyDreamResidentStations[index]!;
   await groundPath(H(x,-z,750));
   await action('与居民交谈');
   const panel=page.locator('#sky-dream-dialogue'),next=panel.locator('[data-dream-next]');
   await expect(panel).toBeVisible({timeout:12000});await expect(panel.locator('[data-dream-who]')).toContainText(who);
   for(let i=0;i<12;i++){if(!(await panel.isVisible()))break;const final=(await next.textContent())?.includes('确认最后一句');await next.click();if(final)break;}
   await wait(r=>r?.dream?.mask===expected,12000);await save('dream-mask-'+expected);
  };
  try{
   if((await read())!.dream?.mask!==15){
    // Three original walk receipts, not merely dialogue. Exact authored
    // observatory bridge, tower top, and tree court paver footprint.
    const hall=m.observatoryAccess,base=H(16,-1,750);await groundPath(base);await walk(H(16,2.75,750),.07);
    const steps=Array.from({length:25},(_,k)=>{const a=hall.stairStartAngle+(k+.5)*Math.PI*2/25;return H(hall.stairCenter.x+hall.stairRadius*Math.cos(a),-hall.stairCenter.z-hall.stairRadius*Math.sin(a),750+(k+1)*.16);});
    // Canonical original hall access stair rise is .16, bridge at H754.055.
    for(const p of steps)await walk(p,.045);await walk(H(hall.bridgeEnd.x,-hall.bridgeEnd.z,750+hall.upperY),.065);await page.waitForTimeout(500);await save('observatoryWalk');
    for(const p of [...steps].reverse())await walk(p,.045);await walk(H(16,2.75,750),.07);await walk(base,.07);
    await ascendTower();await page.waitForTimeout(500);await save('towerWalk');await descendTower();
    const paver=m.group.getObjectByName('sky-city-tree-court-gate-1-paver-4')?.position;if(!paver)throw Error('original tree court walk source missing');
    await groundPath(H(paver.x,-paver.z,750));await page.waitForTimeout(500);await save('treeWalk');
    for(let i=0;i<3;i++){const mask=(await read())!.dream?.mask??0,bit=1<<i;if(!(mask&bit))await dialogue(i,mask|bit);}
    await wait(r=>r?.dream?.mask===7);await dialogue(0,15);
   }
   if(Math.hypot((await read())!.foot.east,(await read())!.foot.north-34.65,(await read())!.foot.height-763.8)>.25)await ascendTower();await wait(r=>r?.dream?.mask===15);
   await action('前往 weiyang-hub');await ready('weiyang-hub');await save('actualOrbitalEntry');
  }finally{city.dispose();}
 };
 const hubToD07=async()=>{
  await ready('weiyang-hub');expect((await read())!.foot.height).toBeCloseTo(0,1);
  await walk(H(256,294,0),.10);
  // Same original west semicircle of radius 38 verified by D10; interpolate
  // only ordinary small walking segments, not direct foot or lift injection.
  const arc=async(reverse:boolean,h:number)=>{for(let i=1;i<=36;i++){const a=(reverse?36-i:i)*Math.PI/36;await walk(H(256-38*Math.sin(a),256+38*Math.cos(a),h),.10);}};
  await arc(false,0);await walk(H(256,253.3,0),.09);
  await wait(r=>!!r?.elevator,30000);
  if((await read())!.elevator.frame.deck!=='middle'){
   await action('呼叫电梯');await wait(r=>r?.elevator?.frame?.deck==='middle'&&!r.elevator.frame.target,30000);
  }
  await walk(H(256,256,0),.08);await activate();
  await expect(page.getByRole('button',{name:'前往下层甲板',exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'前往下层甲板',exact:true}).click();
  await wait(r=>r?.elevator?.passengerFoot&&r.elevator.complete,30000);
  await page.getByRole('button',{name:'确认到达',exact:true}).click();
  await wait(r=>r?.ready&&!r.locked&&r.foot.grounded&&Math.abs(r.foot.height+6)<.04,30000);await save('actualLowerDeck');
  await walk(H(256,218,-6),.10);await arc(true,-6);await walk(H(256,295.53,-6),.10);await face(0);
  const gate=(s:any)=>s?.d07;
  await wait(s=>gate(s)?.offer==='balance',30000);await action('平衡气闸压力');await wait(s=>gate(s)?.offer==='open',10000);
  await action('复核气压后开启');await wait(s=>gate(s)?.phase==='open'&&gate(s).left===20&&gate(s).right===20,18000);
  await walk(H(256,298.28,-6),.10);await face(Math.PI);await wait(s=>gate(s)?.offer==='close');
  await action('关闭气闸');await wait(s=>gate(s)?.phase==='sealed'&&gate(s).left===0&&gate(s).right===0,18000);await save('actualD07CanonicalSealed');
  const drive=async(gateName:string,label:string,south:number,north:number)=>{
   await walk(H(256,south,-6),.10);await face(0);
   await wait(r=>r?.service?.offer?.gate===gateName&&r.service.offer.action==='balance',30000);
   await action(label+'平衡压力');await wait(r=>r?.service?.offer?.action==='open',10000);
   await action(label+'复核气压后开启');await wait(r=>r?.service?.phase==='open',18000);
   await walk(H(256,north,-6),.10);await face(Math.PI);await wait(r=>r?.service?.offer?.action==='close');
   await action(label+'关闭');await wait(r=>r?.service?.phase==='sealed'&&Object.values(r.service.steps).every(x=>x===0),18000);await save('actualD07-'+gateName+'-sealed');
  };
  await walk(H(256,318.7,-6),.10);await drive('west','西门',319,320.94);
  for(const n of [350,380,405])await walk(H(256,n,-6),.10);
  await drive('inner','内气闸',408.7,414.43);await drive('outer','外气闸',414.29,422.14);
  await save('actualD07ForwardReceipts');
 };
 try{
  const start=await read();
  if(start?.domain==='mountain'||start?.domain==='summit'){await snowWingAndReturn();await assembleAndFly();await skyDreamAndOrbital();await hubToD07();}
  else if(start?.domain==='sky'){await skyDreamAndOrbital();await hubToD07();}
  else if(start?.domain==='weiyang-hub'&&Math.abs(start.foot.height)<.05){await hubToD07();}
  else if(!(start?.domain==='weiyang-hub'&&Math.abs(start.foot.height+6)<.05&&Math.abs(start.foot.north-422)<.45))throw Error('no supported same-live continuation checkpoint');
  if(!stopAtD19)await driveD19Real(page,dir,obs.d19);
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
  return ev;
 }finally{await save('final');}
}
