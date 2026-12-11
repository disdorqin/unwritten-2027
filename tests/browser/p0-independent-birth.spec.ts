import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

test('ordinary formal host: fixed birth camera, cold and stable actual world frames',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 await page.setViewportSize({width:1280,height:720});
 await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:undefined}));
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(String(r.status())+' '+new URL(r.url()).pathname);});
 const t=Date.now();
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 await page.screenshot({path:resolve(out,'town-birth-cold.png')});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const app=s.host.app,cam=app.root.findComponents('camera').find((c:any)=>c.enabled),p=cam.entity.getPosition();
  return {cover:!document.getElementById('loading-cover')?.hidden,connected:s.presence.currentStatus==='connected',backend:s.host.backend,
   environment:s.townEnvironment,pose:s.sim.pose,camera:[p.x,p.y,p.z],liveFov:cam.fov,farClip:cam.farClip,
   perf:(window as any).__uw4Perf.summary(),rows:s.loader.report().chunks.map((c:any)=>({id:c.chunkId,domain:c.domainId,state:c.state,reason:c.error}))};
 });
 await expect.poll(async()=>{if(errors.length)throw Error(errors.join('\n'));const s=await read();return !!(s&&!s.cover&&s.connected&&s.pose.grounded);},{timeout:90000}).toBe(true);
 const groundMs=Date.now()-t;
 await expect.poll(async()=>{const s=await read();return !!(s&&!s.rows.some((c:any)=>c.state==='loading')&&s.rows.some((c:any)=>c.id==='town-core'&&c.state==='mounted'));},{timeout:45000}).toBe(true);
 const state=await read();
 for(const yaw of [0,90,180,270]){
  await page.evaluate(yaw=>{
   const app=(window as any).__uw4Slice.host.app,c=app.root.findComponents('camera').find((c:any)=>c.enabled),g=window as any;
   if(g.__p0ReviewCamera)app.off('prerender',g.__p0ReviewCamera);
   g.__p0ReviewCamera=()=>{c.fov=58;c.entity.setPosition(223,13.62,-180);c.entity.setEulerAngles(0,-yaw,0);};
   app.on('prerender',g.__p0ReviewCamera);
  },yaw);
  await page.locator('#app-canvas').screenshot({path:resolve(out,'town-birth-'+yaw+'.png')});
 }
 let skyline;
 if(state?.rows.some((c:any)=>c.id==='town-skyline')){
  await expect.poll(async()=> (await read())?.rows.find((c:any)=>c.id==='town-skyline')?.state).toBe('mounted');
  const rows=[];
  for(const mode of ['on','missing','legacy-far','restored']){
   const row=await page.evaluate(async mode=>{
    const g=window as any,s=g.__uw4Slice,app=s.host.app,c=app.root.findComponents('camera').find((c:any)=>c.enabled);
    const m=s.loader.getSlot('town-skyline').mounted;
    app.off('prerender',g.__p0ReviewCamera);
    g.__p0ReviewCamera=()=>{
     c.fov=58;c.entity.setPosition(223,13.62,-180);c.entity.setEulerAngles(0,0,0);
     if(mode==='legacy-far')c.farClip=1000;
    };
    for(const root of m.roots)root.enabled=mode!=='missing';
    app.on('prerender',g.__p0ReviewCamera);
    await new Promise<void>(done=>app.once('frameend',()=>done()));
    return {mode,renderRoots:m.roots.length,colliders:m.colliders.length,farClip:c.farClip,phase:s.townEnvironment?.phase};
   },mode);
   expect(row.renderRoots).toBe(1);expect(row.colliders).toBe(0);rows.push(row);
   await page.locator('#app-canvas').screenshot({path:resolve(out,'skyline-'+mode+'.png')});
  }
  const pixel=JSON.parse(execFileSync('python',['-c',String.raw`from PIL import Image,ImageChops
import json,sys
def load(s):return Image.open(sys.argv[1]+'/skyline-'+s+'.png').convert('RGB').crop((80,0,500,160))
def diff(a,b):return sum(v!=(0,0,0) for v in ImageChops.difference(load(a),load(b)).getdata())
print(json.dumps(dict(without=diff('on','missing'),clip1000=diff('on','legacy-far'),restored=diff('on','restored'))))`,out],{encoding:'utf8'}));
  expect(pixel.without).toBeGreaterThan(1000);
  expect(pixel.without).toBeGreaterThan(pixel.restored);
  skyline={rows,pixel,region:[80,0,500,160]};
 }
 await writeFile(resolve(out,'town-birth.json'),JSON.stringify({state,errors,groundMs,reviewCamera:[223,13.62,-180],fov:58,yaws:[0,90,180,270],skyline},null,2));
 expect(errors).toEqual([]);
});
