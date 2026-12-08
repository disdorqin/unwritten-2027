/** Real original Node authority + two ordinary independent browser guests.
 * Route is read-only planned over already-mounted exact S. Only trusted input
 * moves the player, never sim.teleport or a seeded ledger. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('original ox five-beat activity: real player walking, E pickup, disconnect drop',async({browser})=>{
 test.setTimeout(240000);
 const ca=await browser.newContext({viewport:{width:1280,height:800}}),cb=await browser.newContext({viewport:{width:1000,height:700}});
 const a=await ca.newPage(),b=await cb.newPage(),out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const evidence:any={legs:[],hits:[]},errors:string[]=[];
 for(const p of [a,b])p.on('pageerror',e=>errors.push(String(e)));
 const read=(page:typeof a)=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:s.sim.pose,view:s.presence.zodiacActivity,marker:!!s.host.app.root.findByName('original-ox-stone')?.enabled,props:s.host.app.root.findByName('zodiac:original-ox:pine-chop')?.children.length??0,domain:s.presence.currentDomain,id:s.presence.id,blocked:s.sim.blockedCount,oxStatus:s.zodiacOxStatus,visibility:document.visibilityState,device:s.deviceRecovery,log:s.log}});
 try{
  await a.bringToFront();
  await a.goto('/?name=D牛石甲',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{const x=await read(a);return x.props===7&&x.marker&&x.pose.grounded}catch{return false}},{timeout:15000}).toBe(true);
  await b.bringToFront();
  await b.goto('/?name=D牛石乙',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{try{return (await read(b)).props===7}catch{return false}},{timeout:50000}).toBe(true);
  await a.bringToFront();
  await expect.poll(async()=> (await read(a)).props,{timeout:10000}).toBe(7);
  const initial=await read(a);evidence.initial=initial;
  const plan=await a.evaluate(()=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose,goal=s.presence.zodiacActivity.sites.find((x:any)=>x.id==='ox').stand;
   type P={east:number;north:number;height:number};const dist=(p:P,q:P)=>Math.hypot(p.east-q.east,p.north-q.north);
   const segment=(a:P,b:{east:number;north:number}):P|undefined=>{
    const d=Math.hypot(a.east-b.east,a.north-b.north),n=Math.max(1,Math.ceil(d/.4));let h=a.height;
    for(let k=1;k<=n;k++){const t=k/n,east=a.east+(b.east-a.east)*t,north=a.north+(b.north-a.north)*t;
     const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.36,domainId:'town'}))return;
     h=hit.topH;
    }return {...b,height:h};
   };
   const step=3,base={east:origin.east,north:origin.north},key=(i:number,j:number)=>i+','+j;
   const start={i:0,j:0,p:origin,g:0,f:dist(origin,goal),prev:null as string|null};
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:P|undefined,expanded=0;
   while(open.size&&expanded<14000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);expanded++;
    if(dist(cur.p,goal)<10){const p=segment(cur.p,goal);if(p&&Math.abs(p.height-goal.height)<.05){end=best;finish=p;break}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,k=key(i,j);if(closed.has(k))continue;
     const e=base.east+i*step,n=base.north+j*step;if(e<180||e>440||n<110||n>310)continue;
     const g=cur.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=segment(cur.p,{east:e,north:n});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return {expanded,route:[],goal};
   const reverse:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)reverse.push(nodes.get(k)!.p);
   const full=reverse.reverse(),route:P[]=[full[0]!];let i=0;
   while(i<full.length-1){let j=Math.min(full.length-1,i+6);while(j>i+1&&!segment(full[i]!,full[j]!))j--;route.push(full[j]!);i=j}
   return {expanded,route,goal};
  });
  evidence.plan=plan;expect(plan.route.length,'actual mounted route not found').toBeGreaterThan(1);
  const pose=async(page=a)=> (await read(page)).pose;
  const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
  async function face(yaw:number,page=a){
   for(let i=0;i<8;i++){
    const p=await pose(page),d=angle(yaw-p.yaw);if(Math.abs(d)<.045)return;
    const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
    const vp=page.viewportSize()!,x=Math.floor(vp.width/2),y=Math.floor(vp.height/2),delta=Math.max(-x+5,Math.min(x-5,dx));
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+delta,y,{steps:4});await page.mouse.up();await page.waitForTimeout(100);
   }
  }
  async function walkRoute(page:typeof a,targets:typeof plan.route,legs:any[]){
  for(const target of targets){
   for(let attempt=0;attempt<35;attempt++){
    const p=await pose(page),d=Math.hypot(target.east-p.east,target.north-p.north);
    if(d<.22)break;
    const bearing=Math.atan2(target.east-p.east,target.north-p.north),rel=angle(bearing-p.yaw);
    // Use octant keyboard steering on the same real sim. No input injection.
    if(Math.abs(rel)>.06)await face(bearing,page);
    const q=await pose(page),r=angle(bearing-q.yaw);
    const k=[['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']][(Math.round(r/(Math.PI/4))+8)%8]!;
    for(const v of k)await page.keyboard.down(v);
    await page.waitForTimeout(Math.max(18,Math.min(1100,d/7.5*850)));
    for(const v of k)await page.keyboard.up(v);
    await page.waitForTimeout(70);
   }
   const at=await pose(page);legs.push({target,at});
   expect(Math.hypot(target.east-at.east,target.north-at.north),JSON.stringify(legs.at(-1))).toBeLessThan(.5);
  }}
  await walkRoute(a,plan.route.slice(1),evidence.legs);
  const site=plan.goal,at=await pose();
  expect(Math.hypot(site.east-at.east,site.north-at.north)).toBeLessThan(.58);
  await face(Math.atan2(415.05-at.east,229-at.north));
  await expect(a.locator('#scene-interact')).toContainText('按节奏劈柴');
  for(let i=1;i<=5;i++){
   await a.keyboard.press('e');
   await expect.poll(async()=> (await read(a)).view.sites.find((s:any)=>s.id==='ox').prepared,{timeout:850,intervals:[35,60,80]}).toBe(i);
   evidence.hits.push(await read(a));await a.waitForTimeout(260);
  }
  await expect(a.locator('#scene-interact')).toContainText('拾取牛石');
  await a.keyboard.press('e');
  await expect.poll(async()=> (await read(a)).view.carried[0]?.id,{timeout:3000}).toBe('ox');
  await expect.poll(async()=> (await read(b)).view.stones.find((s:any)=>s.id==='ox')?.phase,{timeout:5000}).toBe('held');
  evidence.picked=await read(a);
  await a.close();
  await expect.poll(async()=> (await read(b)).view.stones.find((s:any)=>s.id==='ox')?.phase,{timeout:5000}).toBe('dropped');
  evidence.dropped=await read(b);
  if(process.env.UW4_ZODIAC_RECOVER==='1'){
   await b.bringToFront();
   const drop=evidence.dropped.view.stones.find((s:any)=>s.id==='ox').drop;
   expect(drop).toBeTruthy();evidence.recoveryLegs=[];
   await walkRoute(b,[...plan.route.slice(1),drop],evidence.recoveryLegs);
   await expect.poll(()=>b.evaluate(()=>!!(window as any).__uw4Slice.host.app.root.findByName('zodiac-drop:ox')),{timeout:10000}).toBe(true);
   await expect(b.locator('#scene-interact')).toContainText('拾回遗落星石');
   await b.keyboard.press('e');
   await expect.poll(async()=> (await read(b)).view.carried[0]?.id,{timeout:3000}).toBe('ox');
   evidence.repicked=await read(b);
   expect(evidence.repicked.view.stones.find((s:any)=>s.id==='ox').revision).toBeGreaterThan(evidence.picked.view.stones.find((s:any)=>s.id==='ox').revision);
   evidence.returnLegs=[];
   await walkRoute(b,plan.route.slice(0,-1).reverse(),evidence.returnLegs);
   evidence.returned=await read(b);expect(evidence.returned.view.carried[0]?.id).toBe('ox');
   expect(evidence.returned.pose.grounded).toBe(true);
  }
  expect(errors).toEqual([]);
 }finally{evidence.final=await read(a).catch(()=>null);evidence.errors=errors;await writeFile(resolve(out,'d-zodiac-ox-play.json'),JSON.stringify(evidence,null,2));console.log('D_ZODIAC_OX_PLAY '+JSON.stringify({plan:evidence.plan,legs:evidence.legs,hits:evidence.hits.length,picked:!!evidence.picked,dropped:!!evidence.dropped,recovered:!!evidence.repicked,recoveryLegs:evidence.recoveryLegs?.length,returned:evidence.returned?.pose,returnLegs:evidence.returnLegs?.length,final:evidence.final?.pose,errors}));await ca.close();await cb.close()}
});
