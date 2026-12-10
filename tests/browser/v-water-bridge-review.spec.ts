/** V-line visual fidelity review: ordinary visitor walks to the original
 * central bridge and screenshots the restored 3.x water surface from two
 * headings. No teleport, seeded foot, fake clock or authority grant: the
 * authoritative clock comes from the isolated presence server schedule. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('restored original river is visible from the central bridge at the authoritative phase',async({page})=>{
 test.setTimeout(300000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const ev:any={errors:[],http:[],legs:[],routes:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,app=s.host.app,water=app.root.findByName('original-town-river-and-inlet');
  const mi=water?.findComponents('render')[0]?.meshInstances?.[0],m=mi?.material;
  const colors=app.root.findComponents('render').flatMap((c:any)=>c.meshInstances??[])
   .filter((mi:any)=>mi.instancingData?.vertexBuffer?.format.hasColor)
   .reduce((r:any,mi:any)=>({groups:r.groups+1,instances:r.instances+mi.instancingData.count}),{groups:0,instances:0});
  return {pose:{...p},domain:s.presence.currentDomain,phase:s.townEnvironment?.phase,colors,
   vram:(window as any).__uw4Perf.summary().vramEstimatedBytes,
   ready:s.loader.hasTraversableChunkAt(s.presence.currentDomain,p.east,p.north,p.height+.12),
   cover:!document.getElementById('loading-cover')!.hidden,blocked:s.sim.blockedCount,
   water:water&&{enabled:water.enabled,triangles:mi?.mesh?((mi.mesh.indexBuffer?.[0]?.numIndices??mi.mesh.vertexBuffer?.numVertices??0)/3):null,
    emissive:m?.emissive?[m.emissive.r,m.emissive.g,m.emissive.b]:null,blend:m?.blendType},
   ground:s.host.app.root.findByName('original-town-ground-visual')?.children.length??0};});
 const motion=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return {pose:{...s.sim.pose},blocked:s.sim.blockedCount};});
 const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 async function face(yaw:number){
  for(let i=0;i<12;i++){const d=angle(yaw-(await motion()).pose.yaw);if(Math.abs(d)<.006)return;
   const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(60);}
 }
 async function walk(east:number,north:number){
  for(let i=0;i<50;i++){const p=(await motion()).pose,d=Math.hypot(east-p.east,north-p.north);if(d<.24)return;
   await face(Math.atan2(east-p.east,north-p.north));await page.keyboard.down('w');
   await page.waitForTimeout(Math.max(20,Math.min(2600,d/7.5*850)));await page.keyboard.up('w');await page.waitForTimeout(50);
   const q=await motion();ev.legs.push({target:[east,north],...q});
   if(i>4&&Math.hypot(q.pose.east-p.east,q.pose.north-p.north)<.001)throw Error('real path stopped '+JSON.stringify(q));}
  throw Error('route timeout');
 }
 async function plan(goal:{east:number;north:number}){
  const route=await page.evaluate((goal)=>{
   const s=(window as any).__uw4Slice,origin=s.sim.pose;
   type P={east:number;north:number;height:number};
   const dist=(a:P,b:{east:number;north:number})=>Math.hypot(a.east-b.east,a.north-b.north);
   const seg=(a:P,b:{east:number;north:number}):P|undefined=>{
    const probe=new s.sim.constructor(a,s.support);probe.setDomainId('town');
    const n=Math.ceil(dist(a,b)/.125)+4;
    for(let i=0;i<n;i++){
     const p=probe.pose,d=dist(p,b);if(d<.001)return {...b,height:p.height};
     const amp=Math.sqrt(Math.min(1,d/.125));
     const q=probe.update(1/60,{right:(b.east-p.east)/d*amp,forward:(b.north-p.north)/d*amp,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     if(!q.grounded||probe.blockedCount||s.support.bodyBlocked({east:q.east,north:q.north,standH:q.height,supportHeight:q.height,radius:.33,domainId:'town'}))return;
    }return;
   };
   const step=3,key=(i:number,j:number)=>i+','+j,start:P={...origin};
   const nodes=new Map<string,{i:number;j:number;p:P;g:number;f:number;prev:string|null}>([['0,0',{i:0,j:0,p:start,g:0,f:dist(start,goal),prev:null}]]);
   const open=new Set(['0,0']),closed=new Set<string>();let end:string|undefined,finish:P|undefined;
   while(open.size&&closed.size<12000){
    let best='',cost=Infinity;for(const k of open){const q=nodes.get(k)!;if(q.f<cost){cost=q.f;best=k}}
    const cur=nodes.get(best)!;open.delete(best);closed.add(best);
    if(dist(cur.p,goal)<6){const p=seg(cur.p,goal);if(p){end=best;finish=p;break}}
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const i=cur.i+di,j=cur.j+dj,k=key(i,j),east=origin.east+i*step,north=origin.north+j*step;
     if(closed.has(k)||east<180||east>320||north<150||north>230)continue;
     const g=cur.g+step*Math.hypot(di,dj);if(g>=(nodes.get(k)?.g??Infinity))continue;
     const p=seg(cur.p,{east,north});if(!p)continue;
     nodes.set(k,{i,j,p,g,f:g+dist(p,goal)*1.05,prev:best});open.add(k);
    }
   }
   if(!end||!finish)return [];
   const rev:P[]=[finish];for(let k:string|null=end;k!==null;k=nodes.get(k)!.prev)rev.push(nodes.get(k)!.p);
   const full=rev.reverse(),out:P[]=[full[0]!];let i=0;
   while(i<full.length-1){let j=Math.min(full.length-1,i+8);while(j>i+1&&!seg(full[i]!,full[j]!))j--;out.push(full[j]!);i=j}return out;
  },goal);
  ev.routes.push({goal,route});expect(route.length,'walkable original path '+JSON.stringify(goal)).toBeGreaterThan(1);
  for(const p of route.slice(1))await walk(p.east,p.north);
 }
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?name=V-Water-Bridge-Review',{waitUntil:'domcontentloaded'});
  const ready=async()=>expect.poll(async()=>{const x=await read();return !!(x?.ready&&x.pose.grounded&&!x.cover&&x.domain==='town');},{timeout:70000}).toBe(true);
  await ready();ev.start=await read();expect(ev.start.water).toBeTruthy();expect(ev.start.water.enabled).toBe(true);
  expect(ev.start.water.triangles).toBeGreaterThan(100);
  // Reload repeatedly: every cycle tears down the real WebGL2 resources and
  // mounts them again through the ordinary entry. Instance RGB and the
  // restored water must survive without drift or fabricated state.
  ev.cycles=[ev.start];
  for(let i=0;i<2;i++){
   await page.reload({waitUntil:'domcontentloaded'});await ready();
   const cycle=await read();ev.cycles.push(cycle);
   expect(cycle!.colors.groups).toBeGreaterThan(40);expect(cycle!.colors.instances).toBeGreaterThan(50000);
   expect(cycle!.water?.enabled).toBe(true);expect(cycle!.water?.triangles).toBe(ev.start.water.triangles);
   expect(cycle!.vram).toBeLessThan(ev.start.vram*1.25);
  }
  ev.start=ev.cycles.at(-1)!;
  await plan({east:291,north:192});ev.bridge=await read();
  expect(Math.hypot(ev.bridge.pose.east-291,ev.bridge.pose.north-192)).toBeLessThan(3);
  expect(ev.bridge.blocked).toBe(0);expect(ev.bridge.domain).toBe('town');
  await face(0);await page.waitForTimeout(400);await page.screenshot({path:resolve(out,'bridge-north.png')});ev.north=await read();
  await face(Math.PI);await page.waitForTimeout(400);await page.screenshot({path:resolve(out,'bridge-south.png')});ev.south=await read();
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{await writeFile(resolve(out,'water-bridge-review.json'),JSON.stringify(ev,null,2));}
});
