/** Natural same-guest zodiac continuation after the dog/ice/forge phase.
 * Explicit local isolated handoff only. One browser across all stages;
 * checkpoints written only at empty-handed durable ring deposits.
 * No tester calls gameplay APIs, mutates sim/ledger, or changes the calendar. */
import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile,realpath} from 'node:fs/promises';
import {resolve,join,basename,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createZodiacStageRoutes} from './helpers/original-zodiac-route-stages';
import {readOriginalZodiac} from './helpers/original-zodiac-natural';
import {officeExterior,officeHall,originalMineCamp,secondMineLocalAims} from './helpers/original-zodiac-route-pins';
import {planOriginalPumpWalk} from './helpers/original-pump-walk';
import {snowSites} from '../../src/shared/original-mine-encounter-pins';
import {meleeSpecies,type OriginalSnakeId} from '../../src/client/engine/world/original-r30-snake';
import {secondMineRegisteredFeet,secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import {r30DeepFrames,r30LayerWorld,r30DepthLinks,r30LinkPoint} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {originalForgeSockets} from '../../src/client/engine/world/original-deep-interaction';
import {originalTourClockSource} from '../../src/shared/world-v4/original-tour-package';
import type {ScatteredStarStoneId} from '../../src/shared/zodiac-star-stones';
type P={east:number;north:number;height:number};
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const at=(layer:'minus165'|'minus190',east:number,north:number,height:number)=>r30LayerWorld(r30DeepFrames[layer],{east,north,height});
const mine='underground/mine',deep='underground/mine-2',city='underground/warrior-city';
const defaults=['mouse','ox','tiger','snake','horse','rooster','monkey','rabbit','dragon','pig'] as const;
const iceTrail=[[496,34],[472,39],[472,48],[466,53.3],[461.6,54.2],[460.1,58.8],[460.1,69.8],[460,72]] as const;
const rimTrail=[[-9,159],[-40,159],[-42,160.4],[-51,160.4],[-55,162],[-66,162],[-67,159],[-71.5335,159]] as const;
test('one actual ordinary visitor continues ten original star stones, one deposit at a time',async({page,context})=>{
 test.skip(!process.env.UW4_NATURAL_MINE_STORAGE||!process.env.UW4_NATURAL_LEDGER||!process.env.UW4_NATURAL_ZODIAC_STAGE,'explicit same guest handoff and run list required');
 test.setTimeout(4*60*60_000);
 const requested=process.env.UW4_NATURAL_ZODIAC_STAGE==='all'?[...defaults]:process.env.UW4_NATURAL_ZODIAC_STAGE!.split(',') as typeof defaults[number][];
 expect(requested.length).toBeGreaterThan(0);expect(new Set(requested).size).toBe(requested.length);expect(requested.every(x=>defaults.includes(x))).toBe(true);
 const url=new URL(process.env.JA02_BASE_URL!),dir=resolve(process.env.JA02_EVIDENCE_DIR!),ledger=await realpath(process.env.UW4_NATURAL_LEDGER!),storage=await realpath(process.env.UW4_NATURAL_MINE_STORAGE!);
 expect(url.hostname).toBe('127.0.0.1');expect(basename(ledger)).toBe('isolated-ledger');expect(dirname(dirname(ledger))).toBe(await realpath(tmpdir()));expect(dirname(storage)).toBe(dirname(ledger));
 await mkdir(dir,{recursive:true});
 const stored=JSON.parse(await readFile(storage,'utf8')),cookie=stored.cookies?.find((c:any)=>c.name==='unwritten_v4_preview_guest_v1');
 expect(typeof cookie?.value).toBe('string');expect(cookie.value).toBeTruthy();
 const guestFile=join(ledger,createHash('sha256').update(cookie.value).digest('hex')+'.json'),guest=JSON.parse(await readFile(guestFile,'utf8')),identity=guest.principal;
 expect(identity).toMatch(/^[a-f0-9]{32}$/);
 const inventory=async()=>{const g=JSON.parse(await readFile(guestFile,'utf8'));expect(g.principal).toBe(identity);return JSON.parse(await readFile(join(ledger,'underground-inventory-v1.json'),'utf8')).players[identity];};
 const durableRing=async()=>{const s=JSON.parse(await readFile(join(ledger,'zodiac-star-stones-v1.json'),'utf8'));return {installed:s.stones.filter((a:any)=>a.phase==='in-ring').map((a:any)=>String(a.id)).sort(),held:s.stones.filter((a:any)=>a.phase==='carried').map((a:any)=>String(a.id)),goatRevealed:s.goatRevealed};};
 const original=await inventory(),ringBefore=await durableRing();expect(original.navigationReceipt).toBeTruthy();expect(original.cores?.stardust).toBeGreaterThanOrEqual(4);expect(Number(original.fragments?.['ice-crystal-shard']??0)+Number(original.storedIce??0)).toBeGreaterThanOrEqual(2);expect(ringBefore.installed).toContain('dog');expect(ringBefore.held).toEqual([]);
 await context.addCookies([{name:cookie.name,value:cookie.value,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 let sequence=0,activeWs=0,heldWs=0,carrying=false,lost=false,peer:number|null=null,heldId:string|undefined,heldRing=-1,heldTransport:'ws'|'poll'|undefined,pollSession='',heldPollSession='',pollObserved=0,heldPollStart=0,observedRing=-1;
 const out:any={scope:'same actual isolated ordinary guest; no fake pose, state, authority or time',requested,ringBefore,steps:[],pending:[],errors:[],http:[],legs:[],transport:[]};
 const save=()=>writeFile(join(dir,'natural-zodiac-ring-resume.json'),JSON.stringify(out,null,2));
 function observeCarrier(value:unknown,transport:'ws'|'poll',socket=0){
  let m:any;try{m=typeof value==='string'?JSON.parse(value):value;}catch{return;}
  if(m?.kind!=='zodiac-star-runtime'||!Array.isArray(m.state?.carried))return;
  const v=m.state,id=v.carried[0]?.id;if(!Number.isSafeInteger(v.ringCount)||v.ringCount<observedRing)return;observedRing=Math.max(observedRing,v.ringCount);
  if(id&&typeof id==='string'){
   if(!carrying){carrying=true;heldId=id;heldRing=v.ringCount;heldTransport=transport;heldWs=socket;heldPollSession=transport==='poll'?pollSession:'';heldPollStart=pollObserved;if(transport==='poll'&&!heldPollSession)lost=true;}
   else if(id!==heldId||transport!==heldTransport||transport==='ws'&&socket!==heldWs||transport==='poll'&&pollSession!==heldPollSession)lost=true;
  }else if(carrying){
   if(v.ringCount===heldRing+1&&v.stones?.some((s:any)=>s.id===heldId&&s.phase==='ring')){
    out.transport.push({kind:'real-carrier-continuity',id:heldId,peer,transport:heldTransport,socket:heldTransport==='ws'?heldWs:undefined,pollRequests:heldTransport==='poll'?pollObserved-heldPollStart:undefined,closedOrReplaced:lost,ringCount:v.ringCount});
    carrying=false;heldId=undefined;heldTransport=undefined;heldWs=0;heldPollSession='';
   }
   else if(v.stones?.some((s:any)=>s.id===heldId&&s.phase==='dropped'))lost=true;
  }
 }
 page.on('websocket',ws=>{if(!new URL(ws.url()).pathname.startsWith('/presence'))return;const n=++sequence;if(carrying&&heldWs!==0&&heldWs!==n)lost=true;activeWs=n;ws.on('close',()=>{if(carrying&&heldWs===n)lost=true;});ws.on('framereceived',({payload})=>{if(typeof payload==='string')observeCarrier(payload,'ws',n);});});
 // Like the accepted dog carrier witness: the same authenticated poll
 // session, not just its potentially reused numeric peer ID. Hash in memory
 // only; neither raw session nor its digest is ever written to evidence.
 page.on('request',r=>{
  const path=new URL(r.url()).pathname;
  if(path==='/presence/poll/join'||path==='/presence/poll/leave'){if(carrying&&heldTransport==='poll')lost=true;return;}
  if(path!=='/presence/poll')return;const session=r.headers()['x-presence-session'];if(!session)return;
  const h=createHash('sha256').update(session).digest('hex');if(carrying&&heldTransport==='poll'&&h!==heldPollSession)lost=true;
  pollSession=h;pollObserved++;
 });
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',async r=>{
  if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))out.http.push({status:r.status(),path:new URL(r.url()).pathname});
  if(!r.url().includes('/presence/poll')||r.request().method()!=='POST')return;
  try{const json=await r.json();for(const frame of json.messages??[])if(frame.t==='text')observeCarrier(frame.d,'poll');}catch{/* poll transport failure is not an authorization */}
 });
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.presence;return {id:p.id,transport:p.transportKind,pose:{...s.sim.pose},domain:p.currentDomain,rev:p.domainRevisionValue,status:p.currentStatus,active:s.input.state.active,ready:s.worldGroundReady,gate:s.startupViewGate,arrival:p.protectedArrival?.receipt?.kind,arrivalTarget:p.protectedArrival?.targetDomain,arrivalFoot:p.protectedArrival?.foot??p.protectedArrival?.receipt?.foot,zodiac:p.zodiacActivity,clock:p.cableServerNow(),tour:p.tourOffer??null,rideId:p.originalTourPassengerView?.rideId??null,stop:p.tourDockOffer?.station?.id??null,line1:p.getCableLineState(1),label:document.getElementById('scene-interact')?.textContent};});
 const button=page.locator('#scene-interact');
 const check=async()=>{const x=await read();if(!x)throw Error('ordinary host not ready');if(peer!==null&&x.id!==peer)throw Error('same ordinary peer disconnected or replaced');if(lost)throw Error('original held star lost actual WS continuity');
  if(carrying&&(!['connected','polling'].includes(x.status)||x.transport!==heldTransport)){lost=true;throw Error('original held star lost live transport continuity');}
  if(x.zodiac&&x.transport!=='off')observeCarrier({kind:'zodiac-star-runtime',state:x.zodiac},x.transport,x.transport==='ws'?activeWs:0);
  return x;
 };
 const activate=async()=>{if(!(await check()).active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await check()).active,{timeout:8000}).toBe(true);}};
 const settled=async(domain?:string,rev?:number)=>{await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.pose.grounded&&x.gate==='released'&&['connected','polling'].includes(x.status)&&!x.arrival&&(domain===undefined||x.domain===domain)&&(rev===undefined||x.rev===rev));},{timeout:90000}).toBe(true);await activate();return check();};
 async function face(yaw:number,pitch=0){await activate();for(let i=0;i<12;i++){const p=(await check()).pose,d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw)),dp=pitch-p.pitch;if(Math.abs(d)<.025&&Math.abs(dp)<.025)return;await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-d/.002))),400+Math.max(-220,Math.min(220,Math.round(dp/.002))),{steps:4});await page.mouse.up();}throw Error('original real input heading did not settle');}
 let walkCount=0;
 class OrdinaryRouteBlocked extends Error{}
 async function directWalk(goal:P,tolerance=.14){
  const end=Date.now()+65000;let stalled=0;
  for(;;){
   const x=await check(),p=x.pose,e=goal.east-p.east,n=goal.north-p.north,left=Math.hypot(e,n);
   if(left<tolerance&&p.grounded){
    if(Math.abs(p.height-goal.height)>.55)throw new OrdinaryRouteBlocked('actual foot at wrong height '+JSON.stringify({goal,p}));
    out.legs.push({goal,at:p,domain:x.domain});if(out.legs.length>600)out.legs.shift();
    if(++walkCount%30===0){console.log('NATURAL_ZODIAC_PROGRESS '+JSON.stringify({stage:out.current??'same-guest-return',domain:x.domain,foot:p,ringCount:x.zodiac?.ringCount,carried:x.zodiac?.carried?.[0]?.id}));await save();}
    return;
   }
   if(Date.now()>end)throw new OrdinaryRouteBlocked('ordinary walk stopped '+JSON.stringify({goal,pose:p,domain:x.domain}));
   if(!x.ready||!['connected','polling'].includes(x.status)||x.gate!=='released'){await page.waitForTimeout(60);continue;}
   await face(Math.atan2(e,n));
   if(tolerance<.12&&left<.4){await page.keyboard.press('w',{delay:12});}
   else{
    await page.keyboard.down('w');
    try{let best=left;const until=Date.now()+Math.min(900,Math.max(90,left*115));
     do{await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));const q=(await check()).pose,left=dist(goal,q);if(left<tolerance||left>best+.045)break;best=Math.min(best,left);}while(Date.now()<until);
    }finally{await page.keyboard.up('w');}
   }
   const q=(await check()).pose;
   stalled=dist(p,q)<.018?stalled+1:0;
   if(stalled>=8)throw new OrdinaryRouteBlocked('actual short leg stationary '+JSON.stringify({goal,pose:q,domain:x.domain}));
  }
 }
 async function walk(goal:P,tolerance=.14){
  try{await directWalk(goal,tolerance);return;}catch(error){if(!(error instanceof OrdinaryRouteBlocked))throw error;}
  // The real page is still alive: bounded two source queries around the
  // actual accepted obstacle, no disconnect/restart merely for one bend.
  for(const size of [.25,.18]){
   const x=await check();if(!x.ready||x.gate!=='released')throw new OrdinaryRouteBlocked('actual source workset not ready for alternate walking');
   const extent=Math.min(180,Math.ceil(dist(x.pose,goal)/size)+20);
   const path=await planOriginalPumpWalk(page,goal,Math.min(.16,tolerance),size,extent,32000,size===.25?1.2:.8);
   out.transport.push({kind:'read-only-actual-local-route',domain:x.domain,at:x.pose,goal,waypoints:path.length});await save();
   if(!path.length)continue;
   try{for(const p of path)await directWalk(p,Math.min(tolerance,.10));await directWalk(goal,tolerance);return;}
   catch(error){if(!(error instanceof OrdinaryRouteBlocked))throw error;}
  }
  throw new OrdinaryRouteBlocked('Original current local source has no accepted alternate route '+JSON.stringify({goal,at:(await check()).pose}));
 }
 async function cross(goal:P,tol=.12){const x=await check();await walk(goal,tol);const q=await settled();if(q.rev!==x.rev+1)throw Error('real same-foot realm crossing missing');}
 const routes=createZodiacStageRoutes(page,{walk,face,cross});
 const sourceGeometry=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',"import {readFileSync} from 'node:fs';import {createOriginalMineReturnLink} from './src/client/engine/physics/original-mine-return-link.ts';import {verifyOriginalReturnRoom} from './src/client/engine/physics/original-return-room.ts';import {buildBR30NativeRoute} from './tools/verify-b-r30-native-route.ts';import {createTerrainGrid} from './tools/voxel-tavern/town-blockout/terrain.ts';const bytes=readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json');const a=await verifyOriginalReturnRoom(Uint8Array.from(bytes).buffer);const c=buildBR30NativeRoute(),g=createTerrainGrid();const heights=Object.fromEntries("+JSON.stringify([...rimTrail,...iceTrail,[8,159],[-.6,159],[.6,159],[461,72]])+".map(([e,n])=>[e+','+n,g.heightAt(e,n)]));console.log(JSON.stringify({way:createOriginalMineReturnLink(a,'test-only-planning').waypoints,anchors:a.anchors,crater:{floor:c.floor,points:c.points},heights}));"],{encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024})) as {way:P[];anchors:{west:P;'underground/mine':P};crater:{floor:P;points:P[]};heights:Record<string,number>};
 const {way,crater,anchors}=sourceGeometry,land=(e:number,n:number,h?:number):P=>({east:e,north:n,height:h??sourceGeometry.heights[e+','+n]??12});
 const guide=JSON.parse(await readFile('tests/browser/helpers/original-west-to-plaza-ordinary-guide.json','utf8')) as {westToPlazaSpawn:P[];plazaSpawnToStation:P[]};
 const front=JSON.parse(await readFile('tests/browser/helpers/original-zodiac-front-base-guide.json','utf8')).points as P[];
 const rail=originalTourClockSource(await readFile('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'));
 const townBounds={west:0,east:570,south:0,north:380};
 async function firstMinePath(from:P,to:P){
  // Existing original source planner, as in natural ice return; no actual
  // guest is relocated by this independent geometry query.
  const script="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes("+JSON.stringify({from,to})+");try{const a=s.rows.find(x=>x.name==='from'),b=s.rows.find(x=>x.name==='to');if(!a||!b||a.closestMetres>.4||b.closestMetres>.4)throw Error('original route unavailable');let k=0;while(k<Math.min(a.chain.length,b.chain.length)&&a.chain[k].east===b.chain[k].east&&a.chain[k].north===b.chain[k].north)k++;const full=[...a.chain.slice(Math.max(0,k-1)).reverse(),...b.chain.slice(k)];let result=[];for(let i=0;i<full.length;){const narrow=p=>p.east>=4.2&&p.east<=7.5&&p.north>=162.4&&p.north<=163.5;let j=i+1;while(j<full.length&&narrow(full[j])===narrow(full[i]))j++;result.push(...(narrow(full[i])?full.slice(i,j):compactSurveyChain(full.slice(i,j))));i=j;}console.log(JSON.stringify(result));}finally{s.release();}";
  const path=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024})) as P[];
  expect(path.length).toBeGreaterThan(0);for(const p of path){const narrow=p.east>=4.2&&p.east<=7.5&&p.north>=162.4&&p.north<=163.5;await walk(p,narrow?.045:.12);}
 }
 async function crossWest(target:'west'|'town'){
  const before=await check();await walk(land(target==='town'?-.6:.6,159),.10);await face(target==='town'?Math.PI/2:-Math.PI/2);await page.keyboard.down('w');
  try{await expect.poll(async()=>(await read())?.domain,{timeout:20000}).toBe(target);}finally{await page.keyboard.up('w');}await settled(target,before.rev+1);
 }
 async function craterUp(){await routes.short(crater.floor,.14);for(const p of [...crater.points].reverse())await walk(p,.14);for(const [e,n]of [...rimTrail].reverse())await walk(land(e,n),.16);await crossWest('town');await walk(land(8,159));}
 async function craterDown(){await walk(land(8,159));await crossWest('west');for(const [e,n]of rimTrail)await walk(land(e,n),.16);for(const p of [...crater.points.slice(1),crater.floor])await walk(p,.14);await routes.short(anchors.west,.12);}
 async function westFromOffice(){await routes.outdoor(guide.westToPlazaSpawn.at(-1)!,townBounds);for(const p of [...guide.westToPlazaSpawn].reverse())await walk(p,.25);await craterDown();}
 async function westToOffice(){await craterUp();for(const p of guide.westToPlazaSpawn)await walk(p,.25);}
 async function toFirstMine(){await westFromOffice();await routes.rideMine('return-shaft',mine,anchors['underground/mine'].height);await settled(mine);for(const p of [...way].reverse().slice(1))await walk(p,.14);await firstMinePath((await check()).pose,originalMineCamp);}
 async function fromFirstMine(){await firstMinePath((await check()).pose,way[0]!);for(const p of way.slice(1))await walk(p,.14);await routes.rideMine('return-shaft','west',anchors.west.height);await settled('west');await westToOffice();}
 async function railRide(from:string,to:string){
  const source=rail.stops.find(s=>s.id===from)!,cycle=rail.clockAt(Date.now()).cycleSeconds,initial=await check();
  if(!initial.rideId){
   await expect.poll(async()=>{const p=await check();return p.tour==='board'&&rail.clockAt(p.clock).currentStop?.id===source.id;},{timeout:(cycle+18)*1000,intervals:[130,220,330]}).toBe(true);
   await expect(button).toContainText('乘巡游列车');await page.keyboard.press('e');await expect.poll(async()=>!!(await check()).rideId,{timeout:10000}).toBe(true);
  }else expect(guest.checkpoint?.tourRail?.id,'same actual durable original rail ticket').toBe(initial.rideId);
  const ride=(await check()).rideId;
  await expect.poll(async()=>{const p=await check();return p.rideId===ride&&p.tour==='exit'&&rail.clockAt(p.clock).currentStop?.id===to;},{timeout:(cycle+18)*1000,intervals:[130,220,330]}).toBe(true);
  await expect(button).toContainText('到站下火车');await page.keyboard.press('e');
  await expect.poll(async()=>{const p=await check();return p.ready&&p.pose.grounded&&!p.rideId;},{timeout:45000}).toBe(true);await activate();
 }
 async function returnIce(){const ice=rail.stops.find(s=>s.id==='ice-castle')!;if(!(await check()).rideId){await walk(land(478.05,72,12.12));await walk(land(461,72,12.12));// Actual same-guest corrected west palace corner receipt, 97ab132c
   // ice run: ordinary supported floor H12.12 until exiting to H12.
   for(const p of [land(460.11,69.69,12.12),land(460.11,65.79,12.12),land(460.11,61.89,12)])await walk(p,.12);
   for(const [e,n]of [...iceTrail.slice(0,6)].reverse())await walk(land(e,n),.14);await routes.short(land(ice.east,ice.north,ice.ground),.25);}await railRide(ice.id,'plaza');for(const p of [...guide.plazaSpawnToStation].reverse())await walk(p,p.east>259&&p.east<272&&p.north<177?.105:.22);}
 async function portal(target:string){const x=await check();await expect(button).toContainText('前往 '+target,{timeout:25000});await button.click();await settled(target,x.rev+1);}
 async function returnCity(){const x=(await check()).pose;const local=await import('../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract');const a=local.r30LayerLocal(r30DeepFrames.minus165,x);
  await routes.short(at('minus165',a.east,0,0),.10);
  for(let e=a.east-8;e>1;e-=8)await walk(at('minus165',e,0,0));const l=r30DepthLinks[0]!;
  await walk(l.end,.10);await portal('underground/link/'+l.id);for(let n=8;n<l.length;n+=8)await walk(r30LinkPoint(l,l.length-n,0)!);await walk(l.start,.10);await portal(deep);
  for(const p of [...secondMineLocalAims].reverse().map(secondMineToWorld))await walk(p);await walk(secondMineRegisteredFeet.entry,.10);await routes.rideMine('lift',mine,-91);await settled(mine);await fromFirstMine();
 }
 async function toFrontBase(){await routes.outdoor(front[0]!,townBounds);for(const p of front.slice(1))await walk(p,.14);}
 async function fromFrontBase(){for(const p of [...front].reverse())await routes.short(p,.18);}
 async function storeIceBeforeRooster(){
  const before=await inventory();const amount=Number(before.fragments?.['ice-crystal-shard']??0);
  if(!amount){expect(Number(before.storedIce??0),'previous same-guest material stock or natural ice still required').toBeGreaterThanOrEqual(2);return;}
  const current=await check();expect(current.domain).toBe(city);expect(current.zodiac?.carried).toEqual([]);
  // Original ice-palace return driver's city route, same city journey as
  // rooster; extra corridor visit while hands still empty, no extra cage trip.
  for(const e of [105,113,121,129,137,140])await walk(at('minus165',e,0,0),.14);
  // Source warriorCityShellPlan.forgeApproach is E142/N0 to E142/N4.9.
  // Align along main corridor first; never cut diagonally through curb.
  await walk(at('minus165',142,0,0),.10);await routes.short(at('minus165',142,4.9,0),.10);await routes.short(originalForgeSockets.place.foot,.10);
  const p=(await check()).pose,aim=originalForgeSockets.place.aim;
  await face(Math.atan2(aim.east-p.east,aim.north-p.north),Math.atan2(aim.height-p.height-1.65,dist(aim,p)));
  await page.keyboard.up('Shift');await expect(button).toContainText('存入冰晶碎片',{timeout:15000});
  await page.keyboard.press('e');
  await expect.poll(async()=>Number((await inventory()).storedIce??0),{timeout:15000}).toBe(Number(before.storedIce??0)+amount);
  const after=await inventory();expect(Number(after.fragments?.['ice-crystal-shard']??0)).toBe(0);
  expect(after.cores?.stardust).toBe(before.cores?.stardust);
  out.transport.push({kind:'actual-city-forge-stock-before-rooster',stored:amount,total:after.storedIce});await save();
  // Back along the known original city corridor to rooster, still empty.
  await routes.short(at('minus165',142,4.9,0),.10);await routes.short(at('minus165',142,0,0),.10);await walk(at('minus165',140,0,0));
  for(const e of [137,129,121,113,105,97])await walk(at('minus165',e,0,0),.14);
 }
 async function clearCrystalSnakes(){
  const actors=()=>page.evaluate(()=>{const c=(window as any).__uw4Slice.presence;return {actors:c.originalSnakeViews as Array<{id:string;east:number;north:number;hits:number;pickaxe:boolean}>,ammo:c.originalSnow?.ammo??0,sites:[...(c.originalSnow?.gatherSiteIds??[])] as string[]};});
  let noProgress=0;const approach=(await check()).pose;
  for(let action=0;action<400;action++){
   const live=await actors();expect(live.actors).toHaveLength(28);const left=live.actors.filter(a=>a.hits>0);if(!left.length){await firstMinePath((await check()).pose,approach);return;}
   const p=(await check()).pose;left.sort((a,b)=>Math.hypot(a.east-p.east,a.north-p.north)-Math.hypot(b.east-p.east,b.north-p.north));
   const a=left[0]!,species=meleeSpecies(a.id as OriginalSnakeId);
   if(species==='snow-clump'&&!live.ammo){const ids=live.sites.filter(id=>Object.hasOwn(snowSites,id));if(!ids.length){await page.waitForTimeout(1000);continue;}ids.sort((x,y)=>{const A=snowSites[x as keyof typeof snowSites],B=snowSites[y as keyof typeof snowSites];return Math.hypot(A[0]-p.east,A[1]-p.north)-Math.hypot(B[0]-p.east,B[1]-p.north);});
    const [east,north,height]=snowSites[ids[0]! as keyof typeof snowSites],spot={east,north,height};await firstMinePath(p,spot);await face(Math.atan2(east-(await check()).pose.east,north-(await check()).pose.north));await expect(button).toContainText('收集雪球',{timeout:6000});await page.keyboard.press('e');await expect.poll(async()=>(await actors()).ammo,{timeout:6000}).toBeGreaterThan(0);continue;
   }
   const distance=Math.hypot(p.east-a.east,p.north-a.north);if(distance>1.7){
    const bearing=Math.atan2(p.east-a.east,p.north-a.north);let route:P[]=[];
    for(const turn of [0,.7,-.7,1.4,-1.4]){const g={east:a.east+1.35*Math.sin(bearing+turn),north:a.north+1.35*Math.cos(bearing+turn),height:p.height};route=await planOriginalPumpWalk(page,g,.18,.30,90,24000,1.1);if(route.length)break;}
    if(route.length)for(const q of route)await walk(q,.08);
    else{const g={east:a.east+1.35*Math.sin(bearing),north:a.north+1.35*Math.cos(bearing),height:p.height};await firstMinePath(p,g);}
   }
   const b=(await actors()).actors.find(x=>x.id===a.id)!;if(!b.hits)continue;const q=(await check()).pose;
   await face(Math.atan2(b.east-q.east,b.north-q.north));
   const label=species==='snow-clump'?'投掷雪球':species==='rock-snake'?'挥镐击退岩蛇':species==='skeleton-miner'?'挥镐击退骷髅矿工':'挥镐击退僵尸矿工';
   if((await button.textContent())?.includes(label))await page.keyboard.press('e');
   await page.waitForTimeout(720);
   const end=(await actors()).actors.find(x=>x.id===a.id)!;
   noProgress=end.hits<b.hits?0:noProgress+1;
   if(noProgress>=20)throw Error('Actual crystal-gate encounter still blocked: '+a.id);
   if(end.hits===0){out.transport.push({kind:'natural-crystal-encounter-cleared',id:a.id,remaining:left.length-1});await save();}
  }
  throw Error('Original 28-creature clearance remains incomplete');
 }
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  // Same real reconnect-fire is allowed only while empty-handed.
  await expect.poll(async()=>{const p=await read();return !!(p?.pose.grounded&&['connected','polling'].includes(p.status)&&p.gate==='released'&&(p.ready||p.arrival==='reconnect-fire'||!!guest.checkpoint?.tourRail&&p.rideId===guest.checkpoint.tourRail.id));},{timeout:90000}).toBe(true);
  let start=(await read())!;peer=start.id;expect(peer).not.toBeNull();
  if(start.arrival==='reconnect-fire'){await expect(button).toContainText('恢复 · 返回篝火');
   const f=start.arrivalFoot,already=f&&Math.hypot(start.pose.east-f.east,start.pose.north-f.north,start.pose.height-f.height)<.04;
   if(already)await settled(start.arrivalTarget??start.domain,start.rev);else{await button.click();await settled(start.arrivalTarget??start.domain,start.rev+1);}
  }else await activate();
  const current=await check();expect(current.zodiac?.carried??[]).toEqual([]);
  const resumeRooster=requested[0]==='rooster'&&[mine,deep,'underground/link/minus140-to-minus165',city].includes(current.domain)&&!(current.zodiac?.carried?.length);
  if(resumeRooster)console.log('NATURAL_ZODIAC_RESUME_ROOSTER '+JSON.stringify({domain:current.domain,foot:current.pose,ringCount:current.zodiac?.ringCount}));
  else if(current.domain===city){await returnCity();}
  else if(current.domain===mine){await fromFirstMine();}
  else if(current.domain==='west'){await westToOffice();}
  else if(current.domain==='town'&&(current.rideId||Math.hypot(current.pose.east-478.05,current.pose.north-77.43)<5)){await returnIce();}
  else if(current.domain!=='town')throw Error('Unverified handoff location: '+current.domain);
  const ring=(await readOriginalZodiac(page)).view?.ring;expect(ring).toBeDefined();
  const actual=await check(),resumeTiger=requested[0]==='tiger'&&actual.domain==='town'&&!actual.zodiac?.carried?.length&&routes.canResumeTigerApproach(actual.pose);
  if(!resumeTiger&&!resumeRooster&&dist(actual.pose,ring!)>1.1)await routes.enterOffice();
  if(resumeTiger)console.log('NATURAL_ZODIAC_RESUME_TIGER '+JSON.stringify({domain:actual.domain,foot:actual.pose,ringCount:actual.zodiac?.ringCount}));
  for(const id of requested){
   const before=await durableRing();
   if(before.installed.includes(id)){out.steps.push({id,alreadyInstalled:true});await save();continue;}
   // Do not travel to a distant block simply to rediscover world-global rope
   // repairs. Earlier other-world proof is not a permission for this guest.
   if(['rabbit','dragon','pig'].includes(id)&&(await check()).line1?.stage!=='full-line'){
    out.pending.push({id,reason:'actual current world line one repair not complete; use original repair driver'});await save();continue;
   }
   out.current=id;console.log('NATURAL_ZODIAC_STAGE '+id);await save();
   if(id==='mouse'||id==='ox'||id==='tiger')await routes.townStone(id,{resumeTigerApproach:id==='tiger'&&resumeTiger});
   else if(id==='snake')await routes.snakeStone({toWestCrater:westFromOffice,fromWestCrater:westToOffice});
   else if(id==='horse'||id==='rooster'||id==='monkey')await routes.undergroundStone(id,{toFirstMine,fromFirstMine,clearCrystalSnakes,beforeRoosterPickup:storeIceBeforeRooster},{resumeRoosterRealm:id==='rooster'&&resumeRooster});
   else await routes.mountainStone(id,{toFrontBase,fromFrontBase});
   const after=await durableRing(),at=await check();expect(after.installed).toContain(id);expect(after.installed.length).toBe(before.installed.length+1);expect(after.held).toEqual([]);expect(at.zodiac?.ringCount).toBe(after.installed.length);expect(at.zodiac?.carried).toEqual([]);expect(at.domain).toBe('town');expect(lost).toBe(false);
   carrying=false;heldWs=0;out.steps.push({id,ringCount:after.installed.length,domain:at.domain,revision:at.rev,foot:at.pose,transport:at.transport});out.current=null;console.log('NATURAL_ZODIAC_DEPOSIT '+JSON.stringify({id,ringCount:after.installed.length,domain:at.domain,revision:at.rev,transport:at.transport}));
   // Only the ordinary context is saved, actual ledger is never edited here.
   await context.storageState({path:storage});await save();await page.screenshot({path:join(dir,'natural-zodiac-'+id+'-ring.png')});
  }
  out.ringAfter=await durableRing();expect(out.errors).toEqual([]);expect(out.http).toEqual([]);await save();
 }finally{
  out.last=await read().catch(()=>null);out.ringFinal=await durableRing().catch(()=>null);
  out.continuation={safeEmptyHanded:out.ringFinal?.held?.length===0&&!carrying,unexpectedSocketLoss:lost,scope:'failed held-stage is not a valid checkpoint; never inject a stone on resume'};
  if(out.continuation.safeEmptyHanded)await context.storageState({path:storage}).catch(()=>{});
  await save();
 }
});
