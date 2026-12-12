/** Normal entrance and original mountain station approach. Actual browser
 * input only; A* reads mounted S/body/grade to choose legal walking aims. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('ordinary visitor crosses the forest LOD boundary twice at the station approach',async({page})=>{
 test.setTimeout(360000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const evidence:any={legs:[],routes:[],errors:[],http:[]};
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain;return {pose:{...p},domain:d,rev:s.presence.domainRevisionValue,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),status:s.presence.currentStatus,cover:!document.getElementById('loading-cover')!.hidden,blocked:s.sim.blockedCount,log:s.log,front:s.loader.report().chunks.filter((c:any)=>c.chunkId.startsWith('front-r2/')).map((c:any)=>({id:c.chunkId,state:c.state,blocked:c.blocked}))};});
 const motion=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:{...s.sim.pose},domain:s.presence.currentDomain,blocked:s.sim.blockedCount};});
 const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 async function face(yaw:number){
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  for(let i=0;i<12;i++){const d=angle(yaw-(await motion()).pose.yaw);if(Math.abs(d)<.004)return;const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(65);}
 }
 async function walk(east:number,north:number){
  for(let i=0;i<50;i++){const p=(await motion()).pose,d=Math.hypot(east-p.east,north-p.north);if(d<.22)return;
   await face(Math.atan2(east-p.east,north-p.north));await page.keyboard.down('w');await page.waitForTimeout(Math.max(20,Math.min(2600,d/7.5*850)));await page.keyboard.up('w');await page.waitForTimeout(60);
   const q=await motion();evidence.legs.push({target:[east,north],...q});if(i>4&&Math.hypot(q.pose.east-p.east,q.pose.north-p.north)<.001)throw Error('real path stopped '+JSON.stringify(q));
  }throw Error('route timeout');
 }
 async function plan(goal:{east:number;north:number;height?:number},exact=false){
  const route=await page.evaluate(({goal,exact})=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose;
   type P={east:number;north:number;height:number};
   const dist=(a:P,b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
   const seg=(a:P,b:{east:number;north:number}):P|undefined=>{
    if(exact){
     const probe=new s.sim.constructor(a,s.support);probe.setDomainId('town');
     for(let i=0;i<Math.ceil(dist(a,b)/.125)+4;i++){
      const p=probe.pose,d=dist(p,b);if(d<.001)return {...b,height:p.height};
      const amp=Math.sqrt(Math.min(1,d/.125));
      const q=probe.update(1/60,{right:(b.east-p.east)/d*amp,forward:(b.north-p.north)/d*amp,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      if(!q.grounded||probe.blockedCount||s.support.bodyBlocked({east:q.east,north:q.north,standH:q.height,supportHeight:q.height,radius:.33,domainId:'town'}))return;
     }return;
    }
    let p=a;const n=Math.max(1,Math.ceil(dist(a,b)/.25));
    for(let i=1;i<=n;i++){
     const east=a.east+(b.east-a.east)*i/n,north=a.north+(b.north-a.north)*i/n;
     const hit=s.support.query({east,north,heightH:p.height+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.40,domainId:'town'}))return;
     const next={east,north,height:hit.topH};
     if(!s.support.allowsGroundStep('town',p,next))return;
     p=next;
    }return p;
   };
   const step=exact?.5:3,key=(i:number,j:number)=>i+','+j,start={i:0,j:0,p:origin as P,g:0,f:dist(origin,goal),prev:null as string|null};
   const nodes=new Map<string,typeof start>([['0,0',start]]),open=new Set(['0,0']),closed=new Set<string>();
   let end:string|undefined,finish:P|undefined;
   while(open.size&&closed.size<20000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(cur.p,goal)<(exact?2:9)){const p=seg(cur.p,goal);if(p&&(goal.height===undefined||Math.abs(p.height-goal.height)<.08)){end=best;finish=p;break}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,k=key(i,j),east=origin.east+i*step,north=origin.north+j*step;
     if(closed.has(k)||(exact?(east<505||east>540||north<315||north>370):(east<80||east>610||north<110||north>400)))continue;
     const g=cur.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=seg(cur.p,{east,north});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),out:P[]=[full[0]!];let i=0;
   while(i<full.length-1){let j=Math.min(full.length-1,i+8);while(j>i+1&&!seg(full[i]!,full[j]!))j--;out.push(full[j]!);i=j}return out;
  },{goal,exact});
  evidence.routes.push({goal,route});expect(route.length,'mounted source path '+JSON.stringify(goal)).toBeGreaterThan(1);
  for(const p of route.slice(1))await walk(p.east,p.north);
 }
 try{
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.setViewportSize({width:1280,height:800});await page.goto('/?name=C-Forest-Walk',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.pose.grounded&&!x.cover&&x.status==='connected');},{timeout:60000}).toBe(true);
  evidence.start=await read();expect(evidence.start.domain).toBe('town');
  for(const [east,north] of [[250,185],[280,195],[310,210],[340,225],[370,240],[400,250],[430,255],[460,255],[480,255]])await plan({east,north});
  await plan({east:500,north:255});evidence.apron=await read();
  await plan({east:500,north:267});evidence.activation=await read();
  await expect.poll(async()=> (await read())?.front.filter((c:any)=>c.state==='mounted').length,{timeout:25000}).toBeGreaterThan(0);
  // Both route halves independently surveyed against the original mounted
  // Node supportsStep in both directions at <= .125m; never use the lower
  // town plane below the original station. These are aims, not pose writes.
  const originalApproach=[
    [500,267],[500,275],[500,276],[492,276],[490,276],[491,277],[491,285],
    [493,288],[495,290],[495,298],[495,306],[495,314],[495,321],
    [496,329],[496,337],[496,341],


  ];
  evidence.authoritySurvey=originalApproach;
  await capture('apron');
  for(const [east,north] of originalApproach)await walk(east,north);
  evidence.station=await read();expect(Math.hypot(evidence.station.pose.east-496,evidence.station.pose.north-341)).toBeLessThan(.3);
  expect(evidence.station.blocked).toBe(evidence.activation.blocked);expect(evidence.station.domain).toBe('town');expect(Math.abs(evidence.station.pose.height-26)).toBeLessThan(.08);
  await capture('near');
  for(const [east,north] of originalApproach.slice(9,-1).reverse())await walk(east,north);
  await capture('away');
  for(const [east,north] of originalApproach.slice(10))await walk(east,north);
  await capture('back');
  expect(evidence.back.blocked).toBe(evidence.activation.blocked);expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
  for(const key of ['apron','near','away','back']){
   const frame=evidence[key];
   expect(frame.owners).toHaveLength(1);
   expect(frame.active).toHaveLength(1);
   expect(frame.active[0]).toContain(['near','back'].includes(key)?':near:':':far:');
   expect(frame.draw).toContain(frame.active[0]);
  }
 }finally{
  evidence.final=await read().catch(()=>null);
  await writeFile(resolve(dir,'forest-walk.json'),JSON.stringify(evidence,null,2));
 }
 async function capture(key:string){
  await face(.10);await page.waitForTimeout(500);
  evidence[key]=await page.evaluate(()=>{
    const s=(window as any).__uw4Slice,app=s.host.app,cam=app.root.findComponents('camera').find((c:any)=>c.enabled);
    const draws=app.scene.layers.getLayerByName('World').getCulledInstances(cam.camera).opaque;
    const active=app.root.find((e:any)=>e.enabled&&e.name.endsWith('448-398/7,6')).map((e:any)=>e.name);
    const owners=s.support.bodyBlockingSurfaces({domainId:s.presence.currentDomain,east:499.79204362666985,north:419.18079236881584,standH:30.549047547744145,radius:.27}).map((o:any)=>o.id);
    return {pose:{...s.sim.pose},domain:s.presence.currentDomain,connected:s.presence.currentStatus,active,owners,
      draw:draws.map((i:any)=>i.node.name).filter((n:string)=>n.startsWith('original-front-forest:')),
      blocked:s.sim.blockedCount,phase:s.townEnvironment?.phase};
  });
  await page.locator('#app-canvas').screenshot({path:resolve(dir,'walk-'+key+'.png')});
  console.log(key,JSON.stringify(evidence[key]));
 }
});
