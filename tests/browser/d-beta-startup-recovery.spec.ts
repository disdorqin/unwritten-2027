import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('Beta WebGL2: incomplete initial ground rolls back, retries and restores real walking',async({page})=>{
 test.setTimeout(115000);
 const cookie=process.env.UW4_BETA_TEST_COOKIE;
 if(cookie){const i=cookie.indexOf('=');await page.context().addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:process.env.JA02_BASE_URL!}]);}
 let failures=0,successes=0,registryAttempts=0,officeAttempts=0;const errors:string[]=[];
 await page.route('**/vertical-slice/legacy-world.registry.json*',async route=>{
  if(++registryAttempts<=2){await route.fulfill({status:503,body:'injected manifest transport failure'});return;}
  await route.continue();
 });
 await page.route('**/original-town-office-r1/envelope.json*',async route=>{
  if(++officeAttempts===1){await route.abort('connectionreset');return;}await route.continue();
 });
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/vertical-slice/collision/uw.town.town-street.original-town-walk.01.collision.json*',async route=>{
  if(!failures++){await route.fulfill({status:503,body:'injected one-time failure'});return;}
  successes++;await route.continue();
 });
 const state=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,r=s.loader.report();
  return {pose:{...p},backend:s.host.backend,connected:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12)&&!!s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),chunks:r.chunks.filter((c:any)=>c.chunkId==='town-street'||c.chunkId==='town-core'),cover:!document.getElementById('loading-cover')!.hidden};
 });
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});const evidence:any={};
 try{
  await page.goto('/?backend=webgl2&prewarm=off&diag=1&name=BetaRecovery',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await state();return s?.chunks.some((c:any)=>c.chunkId==='town-street'&&c.state==='failed'&&c.runtime.sceneEntities===0)??false;},{timeout:55000,intervals:[100,200,250]}).toBe(true);
  evidence.failure=await state();
  await expect.poll(async()=>{const s=await state();return !!(s?.ready&&s.connected==='connected'&&!s.cover&&s.chunks.every((c:any)=>c.state==='mounted'));},{timeout:55000}).toBe(true);
  evidence.recovered=await state();expect(evidence.recovered.backend).toBe('webgl2');expect(successes).toBeGreaterThan(0);expect(registryAttempts).toBe(3);expect(officeAttempts).toBe(2);
  expect(errors).toEqual([]);
  await expect(page.locator('#desktop-enter')).toBeEnabled();
  await page.locator('#desktop-enter').click();
  await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id??'')).toBe('app-canvas');
  const before=(await state())!.pose;
  if(cookie){expect(before.east).toBeCloseTo(254.06,1);expect(before.north).toBeCloseTo(172.31,1);expect(before.height).toBeCloseTo(11.39,1);}
  const direction=await page.evaluate(()=>{
   const s=(window as any).__uw4Slice,p=s.sim.pose;
   for(const [key,offset] of [['d',Math.PI/2],['a',-Math.PI/2],['w',0],['s',Math.PI]] as const){
    let ok=true,h=p.height;const yaw=p.yaw+offset;
    for(let t=.15;t<=2;t+=.15){const east=p.east+Math.sin(yaw)*t,north=p.north+Math.cos(yaw)*t;
     const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});
     if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'})){ok=false;break;}h=hit.topH;
    }if(ok)return key;
   }return null;
  });expect(direction).not.toBeNull();
  await page.keyboard.down(direction!);await page.waitForTimeout(250);await page.keyboard.up(direction!);
  await expect.poll(async()=>{const p=(await state())!.pose;return Math.hypot(p.east-before.east,p.north-before.north);}).toBeGreaterThan(.5);
  evidence.walked=await state();
 }finally{evidence.final=await state().catch(()=>null);evidence.failures=failures;evidence.successes=successes;evidence.registryAttempts=registryAttempts;evidence.officeAttempts=officeAttempts;evidence.errors=errors;await writeFile(resolve(out,'d-beta-startup-recovery.json'),JSON.stringify(evidence,null,2));console.log('BETA_RECOVERY '+JSON.stringify(evidence));}
});
