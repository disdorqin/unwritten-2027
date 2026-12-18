import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {mixTownSkyColor,townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';
import {execFileSync} from 'node:child_process';
import eastCliff from '../../src/shared/world-v4/original-rear-east-cliff-pins.json' with {type:'json'};

test('original summit east-cliff plank and guardrail render and a visitor walks and returns',async({page,context})=>{
 test.setTimeout(115000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const leg=JSON.parse(await readFile(resolve(dirname(dir),'rear-east-cliff-fixture.json'),'utf8'));
 const cookie=process.env.UW4_REAR_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const out:any={scope:'isolated original summit checkpoint, true V/S and ordinary input, not an end-to-end summit arrival',leg,errors:[],requests:[]};
 page.on('pageerror',e=>out.errors.push(String(e)));
 page.on('response',r=>{if(new URL(r.url()).pathname.includes('/original-rear-east-e08-r1/'))out.requests.push({path:new URL(r.url()).pathname,code:r.status()});});
 const inspect=()=>page.evaluate(chunk=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,slot=s.loader.getSlot(chunk);
  return {p,domain:d,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.worldGroundReady,
   started:s.startupViewGate,mounted:!!slot?.mounted,wall:getComputedStyle(document.getElementById('loading-cover')!).display,
   blocked:s.sim.blockedCount,escape:s.sim.needsEscape,active:s.input.state.active,log:s.log,
   environment:s.presence.townEnvironment,
   clear:[s.camera.camera.clearColor.r,s.camera.camera.clearColor.g,s.camera.camera.clearColor.b],
   fog:[s.host.app.scene.fog.start,s.host.app.scene.fog.end]};
 },eastCliff.chunkId);
 const along=(p:any)=>{const {start,end}=leg;return ((p.east-start.east)*(end.east-start.east)+(p.north-start.north)*(end.north-start.north))/Math.hypot(end.east-start.east,end.north-start.north);};
 async function move(key:string,target:number,sign:number){
  await page.keyboard.down(key);
  try{await expect.poll(async()=>{const s=await inspect();return !!(s?.p.grounded&&(along(s.p)-target)*sign>=0);},{timeout:4500,intervals:[25,50]}).toBe(true);}
  finally{await page.keyboard.up(key);}
  return await inspect();
 }
 try{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await inspect();return !!(s?.domain==='summit'&&s.ready&&s.started==='released'&&s.mounted&&s.p.grounded&&!s.escape);},{timeout:75000}).toBe(true);
  out.initial=await inspect();expect(Math.abs(along(out.initial.p))).toBeLessThan(.6);
  expect(out.requests.filter((r:any)=>r.code===200).map((r:any)=>r.path)).toEqual(expect.arrayContaining(eastCliff.pins.map(p=>p.uri)));
  await page.screenshot({path:resolve(dir,'original-east-cliff-walkway.png')});
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  out.outbound=await move('w',.50,1);
  out.returned=await move('s',.30,-1);
  expect(out.returned.domain).toBe('summit');expect(out.returned.rev).toBe(out.initial.rev);
  expect(out.returned.blocked).toBe(out.initial.blocked);expect(out.errors).toEqual([]);
  // An ordinary mouse look downhill to show the restored source deck and
  // rail, rather than taking the only picture along the steep hillside.
  const vp=page.viewportSize()!,x=vp.width/2,y=vp.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x-leg.lookSign*385,y-280,{steps:8});await page.mouse.up();
  await expect.poll(async()=>Math.abs((await inspect())!.p.yaw-out.returned.p.yaw)).toBeGreaterThan(.30);
  out.look=await inspect();
  expect(out.look.p.pitch).toBeLessThan(-.3);
  const env=out.look.environment;
  expect(env.dawnEpoch,'server weather anchor').toBeGreaterThan(0);
  const sky=townNightWeatherAt(env.epochMs,env.dawnEpoch);
  const place=out.look.p;
  const reference="import {sampleSouthRegionalWeather} from './tools/voxel-tavern/town-blockout/town-night-a-summit-weather-field.ts';const {state,p}=JSON.parse(process.argv[1]);console.log(JSON.stringify(sampleSouthRegionalWeather(state,p.east,p.north,p.height,true)));";
  const {weather}=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',reference,JSON.stringify({state:env.weather,p:place})],{encoding:'utf8',timeout:20000}));
  const blend=weather.skyColor?.length ? .35+.5*weather.severity : 0;
  const tint=mixTownSkyColor(sky.skyColor,0xd8e2e9,blend);
  const expected=[(tint>>16)&255,(tint>>8)&255,tint&255];
  const far=Math.max(.1,weather.fogFar*sky.fogFarScale),near=Math.min(far-.05,Math.max(0,weather.fogNear*sky.fogNearScale));
  out.authoritativeExpected={tint,near,far,region:weather.region,severity:weather.severity};
  expect(out.look.clear.every((v:number,k:number)=>Math.abs(v*255-expected[k])<=1),'summit actually uses the original regional color').toBe(true);
  expect(Math.abs(out.look.fog[0]-near)).toBeLessThan(2);
  expect(Math.abs(out.look.fog[1]-far)).toBeLessThan(10);

  await page.screenshot({path:resolve(dir,'original-east-cliff-downhill.png')});

 }finally{
  out.final=await inspect().catch(()=>null);
  await writeFile(resolve(dir,'rear-east-cliff.json'),JSON.stringify(out,null,2));
  await page.screenshot({path:resolve(dir,'original-east-cliff-final.png')}).catch(()=>{});
 }
});
