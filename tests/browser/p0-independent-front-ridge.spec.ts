import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('birth front ridge waits for its real source, not for player proximity or rear travel',async({page})=>{
 test.setTimeout(90000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 await page.setViewportSize({width:1280,height:720});
 await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
 const errors:string[]=[],requests:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>requests.push(new URL(r.url()).pathname));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+new URL(r.url()).pathname);});
 let unblock!:()=>void,intercepted=0;
 const release=new Promise<void>(done=>{unblock=done;});
 await page.route('**/original-front-ridge-connector-r2/review.json?*',async route=>{
  intercepted++;await release;await route.continue();
 });
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const pose=s.sim.pose,d=s.presence.currentDomain,rows=s.loader.report().chunks;
  const app=s.host.app,camera=app.root.findComponents('camera').find((c:any)=>c.enabled);
  const ridge=rows.filter((c:any)=>c.chunkId.startsWith('front-r2/town/'));
  const culled=app.scene.layers.getLayerByName('World')?.getCulledInstances(camera.camera);
  const owners=(culled?.opaque??[]).flatMap((draw:any)=>{
   for(let p=draw.node;p;p=p.parent)if(p.name.startsWith('front-r2/town/'))return [p.name];
   return [];
  });
  const foot=s.support.query({east:pose.east,north:pose.north,heightH:pose.height+.12,maxDrop:.24,domainId:d});
  return {pose:{...pose},phase:s.townEnvironment?.phase,domain:d,gate:s.startupViewGate,owner:foot?.canonicalId,
   indexed:ridge.length,mounted:ridge.filter((c:any)=>c.state==='mounted').length,visibleRidgeDraws:owners.length,
   routeExtras:rows.filter((c:any)=>c.chunkId.startsWith('original-rear-')||c.chunkId.startsWith('original-front-fixed-frame/')).map((c:any)=>c.chunkId),log:s.log};
 });
 const sample:any={};
 try{
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(()=>intercepted,{timeout:22000}).toBe(1);
  sample.held=await read();
  expect(sample.held).toMatchObject({gate:'released',indexed:0,visibleRidgeDraws:0,domain:'town',phase:'day',routeExtras:[]});
  await page.locator('#app-canvas').screenshot({path:resolve(dir,'front-ridge-held.png')});
  unblock();
  await expect.poll(async()=> (await read())?.visibleRidgeDraws,{timeout:30000}).toBeGreaterThan(3);
  await expect.poll(async()=> (await read())?.mounted,{timeout:30000}).toBeGreaterThan(18);
  sample.released=await read();
  expect(sample.released.pose).toEqual(sample.held.pose);expect(sample.released.owner).toBe(sample.held.owner);
  expect(sample.released.routeExtras).toEqual([]);
  expect(requests.filter(p=>p.endsWith('/original-front-ridge-connector-r2/support.bin'))).toHaveLength(1);
  expect(requests.some(p=>p.includes('original-railway-hall-r1/envelope.json'))).toBe(false);
  await page.locator('#app-canvas').screenshot({path:resolve(dir,'front-ridge-available.png')});
  expect(errors).toEqual([]);
 }finally{
  unblock();
  await writeFile(resolve(dir,'front-ridge-causal.json'),JSON.stringify({...sample,errors,requests},null,2));
 }
});
