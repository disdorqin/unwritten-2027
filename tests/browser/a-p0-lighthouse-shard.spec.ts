import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original lighthouse dynamic beacon reattaches to its independently streamed GLB root',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:()=>Promise.reject(new Error('pointer lock disabled in isolated QA'))});});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 const inspect=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const app=s.host.app,anchor=app.root.findByName('lighthouse-beacon'),expected='uw.town.town-street.original-town-walk.01.i01.node-242';
  const ancestors:string[]=[];for(let p=anchor;p;p=p.parent)ancestors.push(p.name);
  const chunk=s.loader.report().chunks.find((c:any)=>c.chunkId==='town-street-lighthouse-242');
  const meshes=anchor?.findComponents('render').flatMap((c:any)=>c.meshInstances??[])??[];
  return {connected:s.presence.currentStatus==='connected',chunk:chunk&&{state:chunk.state,entities:chunk.runtime.sceneEntities},anchor:!!anchor,
   rootBound:ancestors.includes(expected),ancestors,meshCount:meshes.length,material:meshes[0]?.material?.name,
   environment:s.townEnvironment?.phase,enabled:anchor?.enabled,errors:(window as any).__uw4Slice.log};
 });
 await expect.poll(async()=>{
  const state=await inspect();if(state?.chunk?.state==='failed')throw Error(JSON.stringify(state));
  return !!(state?.connected&&state.chunk?.state==='mounted'&&state.anchor&&state.rootBound&&state.meshCount===1
   &&state.material==='original lighthouse additive beam');
 },{timeout:90000}).toBe(true);
 const state=await inspect();
 expect(state?.ancestors).toContain('uw.town.town-street.original-town-walk.01.i01.node-242');
 expect(state?.enabled).toBe(['nightfall','deep-night'].includes(state?.environment));
 expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 await page.screenshot({path:resolve(out,'p0-lighthouse-shard.png')});
 await writeFile(resolve(out,'p0-lighthouse-shard.json'),JSON.stringify({state,errors,httpErrors},null,2));
});

test('post-office shard keeps actual geometry while only its restored companion follows the authored owner',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const issues:string[]=[];
 page.on('pageerror',e=>issues.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))issues.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:undefined});});
 const t=Date.now(),chunk='town-street-post-office-164',entity='uw.town.town-street.original-town-walk.01.i01.node-164';
 await page.setViewportSize({width:1280,height:720});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 await page.screenshot({path:resolve(out,'d-cold.png')});
 const sample=()=>page.evaluate(({chunk,entity})=>{
  const s=(window as any).__uw4Slice;if(!s?.loader)return null;
  const root=s.host.app.root.findByName(entity),post=root?.findByName('post-office'),node=post?.findByName('original-post-plaque-companion');
  const rendered=(e:any)=>e?.findComponents('render').flatMap((r:any)=>r.meshInstances??[]).length??0;
  return {cover:!document.getElementById('loading-cover')?.hidden,connection:s.presence.currentStatus,phase:s.townEnvironment?.phase,
   backend:s.host.backend,pose:s.sim.pose,lifecycle:s.loader.report().chunks.find((c:any)=>c.chunkId===chunk)?.state,
   baseMeshes:rendered(post)-rendered(node)-rendered(post?.findByName('可开启窗框'))-rendered(post?.findByName('可开启窗扇')),plaques:rendered(node), windows:rendered(post?.findByName('可开启窗框'))+rendered(post?.findByName('可开启窗扇')),log:s.log,perf:(window as any).__uw4Perf.summary()};
 },{chunk,entity});
 const awaitPlaques=async(n:number)=>expect.poll(async()=>{const s=await sample();return !!(s&&s.lifecycle==='mounted'&&!s.cover&&s.baseMeshes>0&&s.plaques===n);},{timeout:65000}).toBe(true);
 await awaitPlaques(2);
 const ms=Date.now()-t,birth=await sample();
 for(const yaw of [0,90,180,270]){
  await page.evaluate(yaw=>{
   const s=(window as any).__uw4Slice,a=s.host.app,c=a.root.findComponents('camera').find((c:any)=>c.enabled);
   const g=window as any;if(g.__auditCameraFrame)a.off('prerender',g.__auditCameraFrame);
   const p=c.entity.getPosition().clone();
   g.__auditCameraFrame=()=>{c.fov=58;c.entity.setPosition(p);c.entity.setEulerAngles(0,-yaw,0);};
   a.on('prerender',g.__auditCameraFrame);
  },yaw);
  await page.locator('#app-canvas').screenshot({path:resolve(out,'d-birth-yaw-'+yaw+'.png')});
 }
 await page.evaluate(()=>{
  const s=(window as any).__uw4Slice,a=s.host.app,c=a.root.findComponents('camera').find((c:any)=>c.enabled),g=window as any;
  a.off('prerender',g.__auditCameraFrame);
  g.__auditCameraFrame=()=>{c.fov=58;c.entity.setPosition(264,15,-194);c.entity.lookAt(264,16.56,-202);};
  a.on('prerender',g.__auditCameraFrame);
 });
 const shots=[];
 try{
  for(const [arm,count] of [['fixed',2],['reintroduced',0],['restored',2]] as const){
   await page.evaluate(({chunk,omit})=>{
    const g=window as any,l=g.__uw4Slice.loader;
    g.__auditOriginalSlot??=l.getSlot;
    l.getSlot=omit?function(this:unknown,id:string){return id===chunk?undefined:g.__auditOriginalSlot.call(this,id);}:g.__auditOriginalSlot;
   },{chunk,omit:count===0});
   await awaitPlaques(count);
   const shot=await sample();expect(shot?.baseMeshes).toBe(birth?.baseMeshes);expect(shot?.windows).toBe(count);
   await page.locator('#app-canvas').screenshot({path:resolve(out,'d-post-'+arm+'.png')});
   shots.push({arm,...shot});
  }
  expect(issues).toEqual([]);
 }finally{
  await page.evaluate(()=>{const g=window as any,s=g.__uw4Slice;s.host.app.off('prerender',g.__auditCameraFrame);if(g.__auditOriginalSlot)s.loader.getSlot=g.__auditOriginalSlot;});
  await writeFile(resolve(out,'d-post-causal.json'),JSON.stringify({ms,birth,shots,issues,scope:'one post-office owner lookup; restored plaque and window companions, no edits to base V/S or authority; camera only for closeup'},null,2));
 }
});
