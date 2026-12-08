/** Original normal-spawn mirror island activity. Real input and original Node
 * only: route planning reads mounted S, never writes a player or authority. */
import {test,expect,type Page} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {readCandidateFoot,candidateFootPrefix} from '../../src/presence/candidate-motion-wire';
type Foot={east:number;north:number;height:number};
const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
test('DF1 original mirror island three laps, tiger stone, ring and return',async({browser})=>{
 test.setTimeout(240000);
 const ca=await browser.newContext({viewport:{width:1280,height:800}}),cb=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true});
 const a=await ca.newPage(),b=await cb.newPage(),errors:string[]=[],http:string[]=[],sent:any[]=[],feet:Foot[]=[];
 const evidence:any={legs:[],laps:[]};
 const read=(p:Page)=>p.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:s.sim.pose,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,status:s.presence.currentStatus,view:s.presence.zodiacActivity,mirror:s.loader.getSlot('mirror-lake-core')?.state,mirrorDomain:s.loader.getSlot('mirror-lake-core')?.chunk.domainId,office:s.loader.getSlot('uw.c.legacy.town-office')?.state,ice:s.loader.getSlot('ice-palace')?.state,cue:s.host.app.root.findByName('tiger-cue-0')?.enabled,log:s.log.slice(-10)};});
 for(const p of [a,b]){p.on('pageerror',e=>errors.push(String(e)));p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))http.push(r.status()+' '+r.url())})}
 a.on('websocket',ws=>{
  ws.on('framesent',f=>{if(typeof f.payload==='string'&&f.payload.includes('zodiac-star-action'))sent.push(JSON.parse(f.payload))});
  ws.on('framereceived',f=>{if(typeof f.payload==='string'){try{const m=JSON.parse(f.payload);if(m.type==='world-domain-foot')feet.push(m.foot)}catch{}}else if(f.payload[0]===candidateFootPrefix){const r=readCandidateFoot(f.payload)?.record;if(r)feet.push({east:r.east/100,north:r.north/100,height:r.height/100})}});
 });
 async function face(yaw:number){
  for(let i=0;i<9;i++){
   const p=(await read(a)).pose,d=angle(yaw-p.yaw);if(Math.abs(d)<.045)return;
   const dx=Math.max(-490,Math.min(490,Math.round(-d/.002))),vp=a.viewportSize()!,x=Math.floor(vp.width/2),y=Math.floor(vp.height/2);
   await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x+dx,y,{steps:3});await a.mouse.up();await a.waitForTimeout(45);
  }
 }
 async function walk(targets:Foot[],tol=.17,speed=7.5){
  for(const target of targets){
   for(let i=0;i<35;i++){
    const p=(await read(a)).pose,d=Math.hypot(target.east-p.east,target.north-p.north);if(d<tol)break;
    const bearing=Math.atan2(target.east-p.east,target.north-p.north);
    if(Math.abs(angle(bearing-p.yaw))>.09)await face(bearing);
    const r=angle(bearing-(await read(a)).pose.yaw),keys=[['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']][(Math.round(r/(Math.PI/4))+8)%8]!;
    for(const k of keys)await a.keyboard.down(k);
    await a.waitForTimeout(Math.max(18,Math.min(900,d/speed*800)));
    for(const k of keys)await a.keyboard.up(k);
    await a.waitForTimeout(55);
   }
   const at=(await read(a)).pose;evidence.legs.push({target,at});
   expect(Math.hypot(target.east-at.east,target.north-at.north),JSON.stringify({target,at})).toBeLessThan(tol+.17);
  }
 }
 async function plan(goal:Foot){
  return a.evaluate(goal=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose;
   const dist=(p:Foot,q:Foot)=>Math.hypot(p.east-q.east,p.north-q.north);
   const segment=(a:Foot,b:{east:number;north:number})=>{
    const d=Math.hypot(a.east-b.east,a.north-b.north),n=Math.max(1,Math.ceil(d/.4));let h=a.height;
    for(let k=1;k<=n;k++){const t=k/n,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t;
     const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.32,domainId:'town'}))return;
     h=hit.topH;
    }return {...b,height:h};
   };
   const step=3,key=(i:number,j:number)=>i+','+j,start={i:0,j:0,p:origin,g:0,f:dist(origin,goal),prev:null as string|null};
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:Foot|undefined;
   while(open.size&&closed.size<10000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k;}}
    const c=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(c.p,goal)<12){const p=segment(c.p,goal);if(p){end=best;finish=p;break;}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=c.i+di,j=c.j+dj,k=key(i,j);if(closed.has(k))continue;
     const e=origin.east+i*step,n=origin.north+j*step;if(e<30||e>260||n<105||n>300)continue;
     const g=c.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=segment(c.p,{east:e,north:n});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.12,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:Foot[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),route:Foot[]=[full[0]!];let i=0;while(i<full.length-1){let j=Math.min(full.length-1,i+5);while(j>i+1&&!segment(full[i]!,full[j]!))j--;route.push(full[j]!);i=j;}return route;
  },goal);
 }
 const entry={east:50,north:197.8,height:10},stand={east:50,north:204.35,height:11.2},exterior={east:190,north:217.5,height:12};
 const steps=[{east:50,north:198.75,height:10.4},{east:50,north:199.75,height:10.8},{east:50,north:201.1,height:11.2},stand];
 const site=async()=> (await read(a)).view?.sites.find((s:any)=>s.id==='tiger');
 try{
  await a.goto('/?runtime=legacy-final&name=镜湖甲',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{const x=await read(a);return x.mirror==='mounted'&&x.mirrorDomain==='town'&&x.office==='mounted'&&x.status==='connected'&&x.pose.grounded}catch{return false}},{timeout:60000}).toBe(true);
  await b.goto('/?runtime=legacy-final&name=镜湖乙',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{return (await read(b)).status==='connected'}catch{return false}},{timeout:60000}).toBe(true);
  await a.bringToFront();evidence.start=await read(a);
  const route=await plan(entry);evidence.route=route;expect(route.length).toBeGreaterThan(1);await walk(route.slice(1),.24);
  await walk(steps,.13);expect(Math.abs((await read(a)).pose.height-11.2)).toBeLessThan(.08);
  await expect(a.locator('#scene-interact')).toContainText('绕行');
  await a.keyboard.press('e');await expect.poll(async()=> (await site())?.resting,{timeout:5000}).toBe(true);
  evidence.prepared=await read(a);
  // The real server advances the accumulated angle from certified samples.
  // Walk a 3x36-point ring at the host's genuine reduced player speed.
  for(let lap=0;lap<3;lap++){
   const circle=Array.from({length:36},(_,i)=>{const t=(i+1)*2*Math.PI/36;return {east:50+2.65*Math.sin(t),north:207-2.65*Math.cos(t),height:11.2}});
   await walk(circle,.085,2.7);
   evidence.laps.push(await read(a));
   expect((await site())?.resting,'orbit cancelled at lap '+lap).toBe(true);
  }
  // Finish a small extra angular margin, then return to the original stand.
  await walk([{east:50.38,north:204.38,height:11.2}],.07,2.7);
  await expect.poll(async()=> (await site())?.prepared,{timeout:6000}).toBe(3);
  await walk([stand],.1,2.7);
  await expect(a.locator('#scene-interact')).toContainText('拾取虎石');
  evidence.loosened=await read(a);expect(evidence.loosened.cue).toBe(true);
  await a.keyboard.press('e');await expect.poll(async()=> (await read(a)).view?.carried[0]?.id,{timeout:4000}).toBe('tiger');
  await expect.poll(async()=> (await read(b)).view?.stones.find((s:any)=>s.id==='tiger')?.phase,{timeout:6000}).toBe('held');
  evidence.picked=await read(a);
  await walk([...steps.slice(0,-1).reverse(),entry],.14);
  const back=await plan(exterior);evidence.back=back;expect(back.length).toBeGreaterThan(1);await walk(back.slice(1),.23);
  await walk([{east:190,north:220,height:12.36},{east:190,north:222.8,height:12.36},{east:192.35,north:222.8,height:12.36},{east:192.35,north:225,height:12.36},{east:195.9,north:225,height:12.36}]);
  await expect(a.locator('#scene-interact')).toContainText('归环');await a.keyboard.press('e');
  await expect.poll(async()=> (await read(a)).view?.stones.find((s:any)=>s.id==='tiger')?.phase,{timeout:5000}).toBe('ring');
  await expect.poll(async()=> (await read(b)).view?.stones.find((s:any)=>s.id==='tiger')?.phase,{timeout:6000}).toBe('ring');
  evidence.deposited=await read(a);expect(evidence.deposited.revision).toBe(0);
  expect(feet.some(p=>Math.hypot(p.east-50,p.north-204.35)<.5&&Math.abs(p.height-11.2)<.1)).toBe(true);
  expect(sent.map(x=>x.intent.action)).toEqual(['prepare','pickup','deposit']);expect(errors).toEqual([]);expect(http).toEqual([]);
 }finally{
  evidence.final=await read(a).catch(()=>null);evidence.errors=errors;evidence.http=http;evidence.sent=sent;evidence.feet=feet.slice(-300);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'d-mirror-runtime.json'),JSON.stringify(evidence,null,2));console.log('DF1_MIRROR '+JSON.stringify({legs:evidence.legs.length,last:evidence.legs.at(-1),laps:evidence.laps.map((x:any)=>x.view?.sites.find((s:any)=>s.id==='tiger')),picked:!!evidence.picked,deposited:!!evidence.deposited,final:evidence.final?.pose,errors,http,sent}));await ca.close();await cb.close();
 }
});
