/** No preseed, fake geometry, pose mutation or accelerated clock. */
import {test,expect,type Page} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
type Foot={east:number;north:number;height:number};
const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
test('original town office: two guests, guide, cellar, mouse pickup, ring deposit and exit',async({browser})=>{
 test.setTimeout(240000);
 const ca=await browser.newContext({viewport:{width:1280,height:800}}),cb=await browser.newContext({hasTouch:true,viewport:{width:1000,height:700}});
 const a=await ca.newPage(),b=await cb.newPage(),errors:string[]=[],http:string[]=[],sent:any[]=[];
 const evidence:any={legs:[],motion:[],mousePreparation:[]};
 const started=Date.now();let previousPreparation:number|undefined;
 for(const p of [a,b]){p.on('pageerror',e=>errors.push(String(e)));p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))http.push(r.status()+' '+r.url());});}
 // Record the actual authority decisions and outbound 12-byte samples, not
 // just the local feet at the end of a route. This keeps intermittent guide
 // invalidation distinguishable from collision/presentation and transport.
 const trace=(item:unknown)=>{evidence.motion.push(item);if(evidence.motion.length>4096)evidence.motion.shift();};
 a.on('websocket',ws=>{
  ws.on('framesent',f=>{
   if(typeof f.payload==='string'){if(f.payload.includes('zodiac-star-action'))sent.push(JSON.parse(f.payload));return;}
   if(f.payload.byteLength===12)trace({at:Date.now()-started,send:{seq:f.payload.readUInt16LE(10),east:f.payload.readUInt16LE(2)/100,north:f.payload.readUInt16LE(4)/100,height:f.payload.readUInt16LE(6)/100}});
  });
  ws.on('framereceived',f=>{
   if(typeof f.payload!=='string')return;
   try{const m=JSON.parse(f.payload);
    if(m.type==='world-domain-motion-status'||m.type==='world-domain-motion-correction'||m.type==='world-domain-foot')trace({at:Date.now()-started,receive:m});
    if(m.kind==='zodiac-star-runtime'){const p=m.state?.sites?.find((s:any)=>s.id==='mouse')?.prepared;if(p!==previousPreparation){previousPreparation=p;evidence.mousePreparation.push({at:Date.now()-started,prepared:p,domain:m.state?.domainId,revision:m.state?.domainRevision});}}
   }catch{/* non-JSON frame is not a motion decision */}
  });
 });
 const read=(p:Page)=>p.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:s.sim.pose,status:s.presence.currentStatus,view:s.presence.zodiacActivity,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,office:s.loader.getSlot('uw.c.legacy.town-office')?.state,mouse:!!s.host.app.root.findByName('original-office-mouse-stone'),ring:!!s.host.app.root.findByName('original-office-ring:mouse'),log:s.log.slice(-10)};});
 async function face(yaw:number){
  for(let i=0;i<10;i++){
   const p=(await read(a)).pose,d=angle(yaw-p.yaw);if(Math.abs(d)<.045)return;
   const dx=Math.max(-490,Math.min(490,Math.round(-d/.002))),vp=a.viewportSize()!,x=Math.floor(vp.width/2),y=Math.floor(vp.height/2);
   await a.mouse.move(x,y);await a.mouse.down();await a.mouse.move(x+dx,y,{steps:4});await a.mouse.up();await a.waitForTimeout(90);
  }
 }
 async function walk(targets:Foot[],tol=.19){
  for(const target of targets){
   for(let i=0;i<35;i++){
    const p=(await read(a)).pose,d=Math.hypot(target.east-p.east,target.north-p.north);if(d<tol)break;
    const bearing=Math.atan2(target.east-p.east,target.north-p.north);
    if(Math.abs(angle(bearing-p.yaw))>.055)await face(bearing);
    const r=angle(bearing-(await read(a)).pose.yaw),keys=[['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']][(Math.round(r/(Math.PI/4))+8)%8]!;
    for(const k of keys)await a.keyboard.down(k);
    await a.waitForTimeout(Math.max(18,Math.min(900,d/7.5*800)));
    for(const k of keys)await a.keyboard.up(k);
    await a.waitForTimeout(70);
   }
   const at=(await read(a)).pose;evidence.legs.push({target,at});
   expect(Math.hypot(target.east-at.east,target.north-at.north),JSON.stringify({target,at})).toBeLessThan(.45);
  }
 }
 const exterior={east:190,north:217.5,height:12},ring={east:195.9,north:225,height:12.36},guide={east:196.05,north:233.05,height:12.36},stand={east:195.75,north:232.3,height:9};
 const hall=[{east:190,north:220,height:12.36},{east:190,north:222.8,height:12.36},{east:192.35,north:222.8,height:12.36},{east:192.35,north:225,height:12.36},ring];
 const approach=[{east:195.9,north:230,height:12.36},guide];
 const stairs=[{east:196.3,north:233.8,height:12.36},{east:198.12,north:233.8,height:12.36},{east:198.12,north:228.9,height:9},{east:196.25,north:228.9,height:9},{east:196.25,north:232.3,height:9},stand];
 try{
  await a.goto('/?runtime=office&name=DF1鼠石甲',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{const x=await read(a);return x.office==='mounted'&&x.mouse&&x.status==='connected'&&x.pose.grounded}catch{return false}},{timeout:60000}).toBe(true);
  await b.goto('/?runtime=office&name=DF1鼠石乙',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{return (await read(b)).office==='mounted'&&(await read(b)).mouse}catch{return false}},{timeout:60000}).toBe(true);
  await a.bringToFront();evidence.start=await read(a);
  await expect.poll(()=>a.evaluate(()=>(window as any).__uw4Slice.loader.pinnedQ2Diagnostics.some((x:any)=>x.staticBatchGroups>0)),{timeout:60000}).toBe(true);
  evidence.q2=await a.evaluate(()=>{const s=(window as any).__uw4Slice;return {clusters:s.loader.pinnedQ2Diagnostics,shader:s.shaderWarmup};});
  console.log('DF4_Q2_REAL_HOST '+JSON.stringify(evidence.q2));
  const plan=await a.evaluate(goal=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose;
   const dist=(p:Foot,q:Foot)=>Math.hypot(p.east-q.east,p.north-q.north);
   const segment=(a:Foot,b:{east:number;north:number})=>{
    const d=Math.hypot(a.east-b.east,a.north-b.north),n=Math.max(1,Math.ceil(d/.25));let h=a.height;
    for(let k=1;k<=n;k++){const t=k/n,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t;
     const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.35,domainId:'town'}))return;
     h=hit.topH;
    }return {...b,height:h};
   };
   const step=2,key=(i:number,j:number)=>i+','+j,start={i:0,j:0,p:origin,g:0,f:dist(origin,goal),prev:null as string|null};
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:Foot|undefined;
   while(open.size&&closed.size<9000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k;}}
    const c=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(c.p,goal)<8){const p=segment(c.p,goal);if(p){end=best;finish=p;break;}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=c.i+di,j=c.j+dj,k=key(i,j);if(closed.has(k))continue;
     const e=origin.east+i*step,n=origin.north+j*step;if(e<165||e>260||n<150||n>245)continue;
     const g=c.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=segment(c.p,{east:e,north:n});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:Foot[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),route:Foot[]=[full[0]!];let i=0;while(i<full.length-1){let j=Math.min(full.length-1,i+5);while(j>i+1&&!segment(full[i]!,full[j]!))j--;route.push(full[j]!);i=j;}return route;
  },exterior);
  evidence.plan=plan;expect(plan.length).toBeGreaterThan(1);
  await walk(plan.slice(1));await walk([...hall,...approach]);
  await expect(a.locator('#scene-interact')).toContainText(/引导|地窖|登记/);
  await a.keyboard.press('e');
  await expect.poll(async()=> (await read(a)).view.sites.find((s:any)=>s.id==='mouse').prepared,{timeout:4000}).toBe(1);
  evidence.guide=await read(a);await walk(stairs,.12);
  expect(Math.abs((await read(a)).pose.height-9)).toBeLessThan(.12);
  await expect(a.locator('#scene-interact')).toContainText('拾取鼠石');await a.keyboard.press('e');
  await expect.poll(async()=> (await read(a)).view.carried[0]?.id,{timeout:4000}).toBe('mouse');
  await expect.poll(async()=> (await read(b)).view.stones.find((s:any)=>s.id==='mouse').phase,{timeout:6000}).toBe('held');
  evidence.picked=await read(a);
  await walk([...stairs.slice(0,-1).reverse(),guide,...approach.slice(0,-1).reverse(),ring],.12);
  await expect(a.locator('#scene-interact')).toContainText('归环');await a.keyboard.press('e');
  await expect.poll(async()=> (await read(a)).view.stones.find((s:any)=>s.id==='mouse').phase,{timeout:4000}).toBe('ring');
  await expect.poll(async()=> (await read(b)).ring,{timeout:6000}).toBe(true);
  evidence.deposited=await read(a);expect(evidence.deposited.ring).toBe(true);
  await walk([...hall.slice(0,-1).reverse(),exterior]);evidence.exited=await read(a);
  expect(evidence.exited.domain).toBe('town');expect(evidence.exited.revision).toBe(0);
  expect(sent.map(x=>x.intent.action)).toEqual(['prepare','pickup','deposit']);
  expect(errors).toEqual([]);expect(http).toEqual([]);
 }finally{
  evidence.final=await read(a).catch(()=>null);evidence.errors=errors;evidence.http=http;evidence.sent=sent;
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'d-office-runtime.json'),JSON.stringify(evidence,null,2));console.log('DF1_OFFICE '+JSON.stringify({legs:evidence.legs,guide:!!evidence.guide,picked:!!evidence.picked,deposited:!!evidence.deposited,exited:!!evidence.exited,final:evidence.final?.pose,errors,http,sent}));await ca.close();await cb.close();
 }
});
