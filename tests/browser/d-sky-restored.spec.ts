import {test,expect} from '@playwright/test';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';

async function skyNeighbourhoodRoutePins(){
 const academy=JSON.parse(await readFile('assets-source/world-v4/sky/academy-full-v1/mount-pins-r1.json','utf8'));
 const annex=JSON.parse(await readFile('assets-source/world-v4/sky/annex-neighbourhood-intake-v1/mount-pins-r1.json','utf8'));
 const active=new Set<string>(academy.academy.visual.map((x:any)=>x.assetId));
 for(const row of academy.terrain)if(row.cell!=='0-0')active.add(row.assetId);
 const root='/models/world-v4/sky/';
 const pins:Array<{uri:string;bytes:number;sha:string}> = [];
 for(const row of academy.academy.visual)pins.push({uri:row.uri,bytes:row.bytes,sha:row.sha});
 for(const row of academy.terrain)if(row.cell!=='0-0')pins.push({uri:row.v.uri,bytes:row.v.bytes,sha:row.v.sha});
 for(const row of academy.pins)if(active.has(row.id))pins.push({uri:root+'academy-intake-v1/support/'+row.support.file,bytes:row.support.bytes,sha:row.support.sha256});
 for(const row of annex.assets){
  pins.push({uri:row.visual.uri,bytes:row.visual.bytes,sha:row.visual.sha256});
  pins.push({uri:root+'annex-neighbourhood-intake-v1/support/'+row.support.file,bytes:row.support.bytes,sha:row.support.sha256});
 }
 if(pins.length!==154||new Set(pins.map(row=>row.uri)).size!==154)throw Error('Unexpected closed sky neighborhood route count');
 return pins.map(row=>({...row,etag:'"'+row.sha+'"'}));
}
test('ordinary Host restores original sky guest and walks actual dorm route in both directions',async({page,context})=>{
 const neighborhood=process.env.UW4_SKY_NEIGHBOURHOOD_FIXTURE==='1';
 test.setTimeout(neighborhood?190000:120000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SKY_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const eastLink=process.env.UW4_SKY_EAST_FIXTURE==='1',annex=process.env.UW4_SKY_ANNEX_FIXTURE==='1';
 const result:any={legs:[],errors:[],http:[],mode:neighborhood?'closed-neighborhood-from-verified-residential-apron':annex?'annex-connector-from-proven-apron':eastLink?'east-bridge-from-isolated-checkpoint':'original-dorm'};
 page.on('pageerror',e=>result.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))result.http.push(r.status()+' '+r.url())});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose;return {pose:{...p},domain:s.presence.currentDomain,rev:s.presence.domainRevisionValue,id:s.presence.id,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt('sky',p.east,p.north,p.height+.12),cover:!document.getElementById('loading-cover')!.hidden,blocked:s.sim.blockedCount,owner:s.loader.getSlot('original-sky-core-r1')?.state,support:s.support.diagnostics,log:s.log,restoredFoot:s.presence.restoredWorldFoot,sky:{clock:s.presence.townEnvironment?.epochMs,dawn:s.presence.townEnvironment?.dawnEpoch,clear:['r','g','b'].map(k=>Math.round(255*s.camera.camera.clearColor[k])),fog:[s.host.app.scene.fog.start,s.host.app.scene.fog.end]}, annexPieces:['original-sky-annex-west-link-r1','original-sky-annex-receiving-floor-r1'].map(id=>({id,state:s.loader.getSlot(id)?.state,render:s.loader.getSlot(id)?.mounted?.roots.flatMap((r:any)=>r.findComponents('render')).length??0})), eastPieces:['core-link-r3-0--1-0','main-island-r2-1--1-0'].map(id=>({id,state:s.loader.getSlot(id)?.state,render:s.loader.getSlot(id)?.mounted?.roots.flatMap((r:any)=>r.findComponents('render')).length??0}))};});
 const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
 async function walk(e:number,n:number){
  for(let k=0;k<25;k++){
   const p=(await read())!.pose,dist=Math.hypot(e-p.east,n-p.north);if(dist<.13)return;
   const yaw=Math.atan2(e-p.east,n-p.north);
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   for(let j=0;j<10;j++){
    const d=angle(yaw-(await read())!.pose.yaw);if(Math.abs(d)<.004)break;
    const dx=Math.max(-490,Math.min(490,Math.round(-d/.002)));
    await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+dx,400,{steps:4});await page.mouse.up();await page.waitForTimeout(50);
   }
   await page.keyboard.down('w');await page.waitForTimeout(Math.max(20,Math.min(1800,dist/7.5*850)));await page.keyboard.up('w');await page.waitForTimeout(80);
   result.legs.push(await read());
  }throw Error('sky walk stuck '+JSON.stringify(await read()));
 }
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?name=D-Sky-Restore',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.rev===1&&p.ready&&(neighborhood||p.owner==='mounted')&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:60000}).toBe(true);
  result.start=await read();
  if(!neighborhood){
   // The opt-in must stay isolated: ordinary sky routes remain available,
   // but the dormant annex must neither register nor fetch its large closure.
   result.neighborhoodGate=await page.evaluate(async()=>{
    const response=await fetch('/__uw4/sky-neighborhood-ready',{cache:'no-store'});
    const status=response.status,body=await response.json();
    const s=(window as any).__uw4Slice;
    return {status,enabled:body.enabled===true,
     chunks:s.loader.report().chunks.filter((c:any)=>c.chunkId==='original-sky-academy-closed-r1'||c.chunkId.startsWith('original-sky-residential-')).map((c:any)=>c.chunkId),
     requested:performance.getEntriesByType('resource').map((r:any)=>new URL(r.name).pathname)};
   });
   expect(result.neighborhoodGate.status).toBe(200);
   expect(result.neighborhoodGate.enabled).toBe(false);
   expect(result.neighborhoodGate.chunks).toEqual([]);
   const dormantRoutes=(await skyNeighbourhoodRoutePins()).map(x=>x.uri);
   expect(result.neighborhoodGate.requested.filter((uri:string)=>dormantRoutes.includes(uri))).toEqual([]);
  }
  if(neighborhood){
   expect(result.start.restoredFoot?.east).toBeCloseTo(134.87,1);
   const routePins=await skyNeighbourhoodRoutePins();
   result.resourceClosure=await page.evaluate(async pins=>{
    const outcomes=[] as Array<{uri:string;status:number;length:string|null;etag:string|null;ok:boolean}>;
    for(const pin of pins){
     const r=await fetch(pin.uri,{method:'HEAD',cache:'no-store'});
     const length=r.headers.get('content-length'),etag=r.headers.get('etag');
     outcomes.push({uri:pin.uri,status:r.status,length,etag,
      ok:r.status===200&&length===String(pin.bytes)&&etag===pin.etag});
    }
    return {count:outcomes.length,passed:outcomes.filter(x=>x.ok).length,failed:outcomes.filter(x=>!x.ok)};
   },routePins);
   expect(result.resourceClosure.count).toBe(154);
   expect(result.resourceClosure.passed).toBe(154);
   expect(result.resourceClosure.failed).toEqual([]);
   const academy=()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice,l=s.loader.getSlot('original-sky-academy-closed-r1');
    return {mounted:!!l?.mounted,state:l?.state??'not-indexed',error:l?.error,blocked:l?.blocked,
      roots:l?.mounted?.roots?.map((r:any)=>({name:r.name,draws:r.findComponents('render').length}))??[],
      neighbouring:s.loader.report().chunks.filter((c:any)=>c.chunkId.startsWith('original-sky-')).map((c:any)=>({id:c.chunkId,state:c.state,error:c.error})),
      requests:performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname).filter(p=>p.includes('academy')||p.includes('neighbourhood'))};
   });
   // Exercise all four authored residential tiles, not only the diagonal
   // approach into the academy. The north-west tile is off that diagonal and
   // was previously never visited by the browser acceptance route.
   const residentialIds=['original-sky-residential-0-0','original-sky-residential-0-1',
    'original-sky-residential-1-0','original-sky-residential-1-1'];
   const residential=()=>page.evaluate((ids:string[])=>{
    const s=(window as any).__uw4Slice;
    return ids.map(chunkId=>{
     const slot=s.loader.getSlot(chunkId),roots=slot?.mounted?.roots??[];
     return {chunkId,state:slot?.state??'not-indexed',error:slot?.error??null,
      draws:roots.reduce((n:number,r:any)=>n+r.findComponents('render').length,0)};
    });
   },residentialIds);
   result.residentialVisits=[];
   // Positions skirt the authored dwellings while deliberately entering each
   // 64m tile; this remains ordinary input/collision movement, never teleports.
   for(const [tile,e,n] of [[0,156,32],[1,190,90],[3,224,90],[2,224,32]] as const){
    await walk(e,n);
    await expect.poll(async()=>{
     const sample=(await residential())[tile]!;
     return sample.state==='mounted'&&sample.draws>0;
    },{timeout:25000}).toBe(true);
    const tileState=(await residential())[tile]!;
    result.residentialVisits.push({tile:tileState,pose:(await read())!.pose});
    await page.screenshot({path:resolve(dir,`sky-residential-tile-${tileState.chunkId.slice(-3)}.png`)});
   }
   expect(new Set(result.residentialVisits.map((v:any)=>v.tile.chunkId))).toEqual(new Set(residentialIds));
   result.academy=await read();
   expect(result.academy.pose.height).toBeCloseTo(750,1);
   result.academyMountStates=[];
   await expect.poll(async()=>{
    const sample=await academy();
    if(JSON.stringify(result.academyMountStates.at(-1))!==JSON.stringify(sample))result.academyMountStates.push(sample);
    return sample.mounted;
   },{timeout:25000}).toBe(true);
   result.academySource=await academy();expect(result.academySource.roots.length).toBeGreaterThan(35);
   expect(result.academySource.roots.some((x:any)=>x.draws>0)).toBe(true);
   result.academySightLine=await page.evaluate(()=>{
    const s=(window as any).__uw4Slice,c=s.camera,o=c.getPosition(),d=c.forward;
    const origin=[o.x,o.y,o.z],direction=[d.x,d.y,d.z];
    const nearest=s.host.app.root.findComponents('render').flatMap((r:any)=>(r.meshInstances??[]).flatMap((m:any)=>{
     const {center,halfExtents}=m.aabb;
     let lo=0,hi=150;
     for(const [i,k] of ['x','y','z'].entries()){
      const x=origin[i]!,v=direction[i]!,a=center[k]-halfExtents[k],b=center[k]+halfExtents[k];
      if(Math.abs(v)<.0001){if(x<a||x>b)return [];continue;}
      lo=Math.max(lo,Math.min((a-x)/v,(b-x)/v));hi=Math.min(hi,Math.max((a-x)/v,(b-x)/v));
     }
     if(lo>hi||!r.entity.enabled)return [];
     return [{name:r.entity.name,parents:[r.entity.parent?.name,r.entity.parent?.parent?.name,r.entity.parent?.parent?.parent?.name],
      material:m.material.name,near:lo,far:hi,bounds:[[center.x,center.y,center.z],[halfExtents.x,halfExtents.y,halfExtents.z]]}];
    })).sort((a:any,b:any)=>a.near-b.near).slice(0,10);
    return {origin,direction,nearest};
   });
   await page.screenshot({path:resolve(dir,'sky-academy-original-approach.png')});
   await page.waitForTimeout(1200);await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.ready&&!p.cover&&p.status==='connected'&&p.pose.grounded);},{timeout:45000}).toBe(true);
   result.academyRestored=await read();
   expect(Math.hypot(result.academyRestored.pose.east-224,result.academyRestored.pose.north-94.5)).toBeLessThan(.45);
   expect(result.academyRestored.rev).toBe(1);
   for(const [e,n] of [[209,66],[192,45],[176,32],[156,32],[134.87,32]])await walk(e!,n!);
   result.end=await read();
   expect(result.end.rev).toBe(1);expect(result.end.pose.height).toBeCloseTo(750,1);
   expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
   return;
  }
  if(annex){
   await expect.poll(async()=>((await read())?.annexPieces??[]).filter((p:any)=>p.state==='mounted'&&p.render>0).length,{timeout:25000}).toBe(2);
   for(const [e,n] of [[101,-5],[101,32],[119.5,32],[123,32],[135,32]])await walk(e!,n!);
   result.east=await read();expect(result.east.pose.height).toBeCloseTo(750,1);
   await page.screenshot({path:resolve(dir,'sky-annex-arrival.png')});
   await page.waitForTimeout(1400);await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.ready&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:45000}).toBe(true);
   result.annexRestored=await read();expect(result.annexRestored.restoredFoot?.east).toBeGreaterThan(134);
   for(const [e,n] of [[123,32],[119.5,32],[101,32],[101,-5],[97.97,-5]])await walk(e!,n!);
   result.end=await read();expect(result.end.pose.height).toBeCloseTo(750,1);
   expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
   return;
  }
  if(eastLink){
   await expect.poll(async()=>((await read())?.eastPieces??[]).filter((p:any)=>p.state==='mounted'&&p.render>0).length,{timeout:22000}).toBe(2);
   await walk(58,-5);
   result.atmosphere=(await read())!.sky;
   const [r,g,b]=result.atmosphere.clear;
   const source=townNightWeatherAt(result.atmosphere.clock,result.atmosphere.dawn);
   expect(result.atmosphere.fog).toEqual([360,1300]);
   expect((r<<16)|(g<<8)|b).toBe(source.skyColor);
   await page.screenshot({path:resolve(dir,'sky-east-authored-bridge.png')});
   for(const e of [69,82,94,98])await walk(e,-5);
   result.east=await read();
   expect(result.east.pose.height).toBeCloseTo(750,1);
   await page.waitForTimeout(1300);
   await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.rev===1&&p.ready&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:45000}).toBe(true);
   result.eastRestored=await read();
   expect(result.eastRestored.restoredFoot?.east).toBeGreaterThan(97);
   expect(Math.abs(result.eastRestored.pose.east-98)).toBeLessThan(.25);
   for(const e of [94,82,69,58,42.6])await walk(e,-5);
   result.end=await read();expect(result.end.domain).toBe('sky');expect(result.end.rev).toBe(1);
   expect(result.end.pose.height).toBeCloseTo(750,1);
   await page.waitForTimeout(1500);
   await page.reload({waitUntil:'domcontentloaded'});
   await expect.poll(async()=>{const p=await read();return !!(p&&p.ready&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:45000}).toBe(true);
   result.westRestored=await read();
   expect(result.westRestored.restoredFoot?.east).toBeLessThan(43);
   expect(Math.abs(result.westRestored.pose.east-42.6)).toBeLessThan(.45);
   expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
   return;
  }
  const policy=JSON.parse(await readFile('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json','utf8'));
  for(const [e,,z] of [...policy.dormRoute.slice(1),...policy.dormRoute.slice(0,-1).reverse()])await walk(e,-z);
  result.end=await read();expect(result.end.rev).toBe(1);expect(result.end.id).toBe(result.start.id);expect(result.end.blocked).toBe(result.start.blocked);
  expect(Math.hypot(result.end.pose.east+13,result.end.pose.north+12)).toBeLessThan(.15);
  expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
  result.perf=await page.evaluate(()=>(window as any).__uw4Perf.summary());
  // Ordinary reload with the same genuine issued cookie and durable foot.
  await page.waitForTimeout(450);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const p=await read();return !!(p&&p.domain==='sky'&&p.rev===1&&p.ready&&(neighborhood||p.owner==='mounted')&&p.pose.grounded&&!p.cover&&p.status==='connected');},{timeout:60000}).toBe(true);
  result.restored=await read();expect(Math.hypot(result.restored.pose.east-result.end.pose.east,result.restored.pose.north-result.end.pose.north)).toBeLessThan(.15);
  expect(result.restored.support.analyticSurfaces).toBeGreaterThanOrEqual(6);expect(result.errors).toEqual([]);expect(result.http).toEqual([]);
 }finally{result.final=await read().catch(()=>null);await writeFile(resolve(dir,'d-sky-restored.json'),JSON.stringify(result,null,2));console.log('D_SKY_RESTORED '+JSON.stringify({start:result.start,end:result.end,final:result.final,legs:result.legs.length,errors:result.errors,http:result.http}));}
});
