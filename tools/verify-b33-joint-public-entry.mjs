import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from '@playwright/test';
const [origin,output]=process.argv.slice(2),url=new URL(origin);
assert.equal(url.hostname,'127.0.0.1');
const report={scope:'actual frozen A production client + B server, normal UI entry; profile events are read-only instrumentation; no seeded repair or cable release, no clock jumps, no boarding claim',clients:[],errors:[],complete:false};
const save=()=>writeFile(join(output,'joint-public-entry.json'),JSON.stringify(report,null,2));
const viewport={width:960,height:540},scale=Number(process.env.ZA22_DEVICE_SCALE??.65);
const args=process.env.ZA22_HARDWARE==='1'?['--use-gl=angle','--use-angle=d3d11']:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'];
let browser;
async function open(index,profile){
 const ctx=await browser.newContext({viewport,deviceScaleFactor:scale,locale:'zh-CN'});
 const p=await ctx.newPage(),e={index,profile,joins:[],lines:{},poses:0,sockets:[]};
 report.clients.push(e);
 p.on('pageerror',x=>report.errors.push({index,kind:'page',message:String(x)}));
 p.on('console',m=>{if(m.type()==='error')report.errors.push({index,kind:'console',message:m.text()});});
 p.on('requestfailed',r=>report.errors.push({index,kind:'request',message:r.url()+' '+r.failure()?.errorText}));
 p.on('response',r=>{if(r.status()>=400)report.errors.push({index,kind:'http',message:r.status()+' '+r.url()});});
 p.on('websocket',s=>{
  if(!new URL(s.url()).pathname.startsWith('/presence'))return;
  e.sockets.push(s.url());
  s.on('framereceived',({payload})=>{if(typeof payload!=='string')return;try{
   const f=JSON.parse(payload);
   if(f.type==='join'&&f.self===true)e.joins.push({id:f.id,epochMs:f.epochMs,frame:f.presenceFrame});
   if(f.type==='cable-line')e.lines[f.line]={stage:f.stage,version:f.version,wokeAt:f.wokeAt,openedAt:f.openedAt,flags:f.flags};
  }catch{}});
  s.on('framesent',({payload})=>{if(Buffer.isBuffer(payload)&&payload.length===12&&payload.readUInt16LE(0)===0)e.poses++;});
 });
 await p.addInitScript(({index})=>{
  localStorage.setItem('unwritten.quality.tier.v1','smooth');
  localStorage.setItem('unwritten.presence.name.v1','B33终验'+index);
  document.addEventListener('town-frame-profile',ev=>{window.__b33Profile=ev.detail;},true);
 },{index});
 const response=await p.goto(new URL(profile?'/?profile':'/',origin).href,{waitUntil:'domcontentloaded',timeout:60000});
 assert.equal(response?.status(),200);
 await p.waitForFunction(()=>document.querySelector('#town-entry')?.hidden===true||document.querySelector('#town-entry-continue')?.hidden===false||document.querySelector('#town-entry-error')?.hidden===false,null,{timeout:90000});
 assert.notEqual(await p.locator('#town-entry-error').evaluate(el=>el.hidden),false,'Normal entry error');
 if(await p.locator('#town-entry-continue').isVisible())await p.locator('#town-entry-continue').click();
 await p.locator('#scene canvas').waitFor({state:'visible',timeout:60000});
 await p.waitForFunction(()=>/东\s*-?[\d.]+\s*m\s*·\s*北\s*-?[\d.]+\s*m/.test(document.querySelector('#position')?.textContent??''),null,{timeout:60000});
 await p.locator('#scene canvas').click({position:{x:Math.round(viewport.width*.35),y:Math.round(viewport.height*.51)}});
 await p.waitForFunction(()=>document.querySelector('#town-presence-status')?.textContent?.includes('已连接'),null,{timeout:30000});
 const start=Date.now();while((!e.joins.length||!e.lines[1]||!e.lines[2])&&Date.now()-start<12000)await p.waitForTimeout(100);
 assert.ok(e.joins.length&&e.lines[1]&&e.lines[2],'Both actual cable authority frames required');
 e.entry=await p.locator('#position').innerText();await save();
 return {p,ctx,e};
}
function compact(f){
 const s=f.summitProduction,r=f.ridge;
 return {summit:{status:s?.status,ready:s?.ready,cable:s?.cable,publicTransportBound:s?.publicTransportBound,rearSeam:s?.rearSeam,frontPreparationError:s?.frontPreparationError,frontAuditSlices:s?.frontAuditSlices,hiking:s?.hiking,registrationRoutes:s?.registrationRoutes,installed:s?.installed},ridge:{foot:r?.foot,transportReady:r?.transportReady,cloudSeam:r?.cloudSeam},weatherCycle:f.weatherCycle};
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args});
 const first=await open(1,true);
 await first.p.screenshot({path:join(output,'ordinary-entry.png')});
 // Native player escape releases captured mouse before opening the real menu.
 if(await first.p.evaluate(()=>!!document.pointerLockElement)){
  await first.p.keyboard.press('Escape');
  await first.p.waitForFunction(()=>!document.pointerLockElement,null,{timeout:5000});
 }
 await first.p.locator('#town-panel-toggle').click();
 await first.p.locator('#jump').selectOption({label:'山口站'});
 if(await first.p.locator('#town-settings').evaluate(d=>d.open))await first.p.locator('#town-settings-close').click();
 await first.p.waitForFunction(()=>{const p=window.__b33Profile?.ridge?.foot;return p&&Math.hypot(p[0]-296,p[1]-520)<1.2;},null,{timeout:30000});
 first.e.station=await first.p.locator('#position').innerText();await save();
 await first.p.waitForFunction(()=>window.__b33Profile?.summitProduction?.publicTransportBound===true,null,{timeout:150000});
 report.mounted=compact(await first.p.evaluate(()=>window.__b33Profile));await save();
 assert.equal(report.mounted.summit.status,'ready');
 assert.equal(report.mounted.summit.cable?.certified,true);
 assert.equal(report.mounted.ridge.transportReady,true);
 assert.equal(report.mounted.ridge.cloudSeam?.domainReady,true);
 assert.equal(report.mounted.summit.rearSeam?.open,true);
 await first.p.screenshot({path:join(output,'actual-production-prefetch-ready.png')});
 report.firstReady=true;await save();
 const second=await open(2,false);
 await Promise.all([first,second].map(c=>c.p.waitForFunction(()=>document.querySelector('#town-presence-status')?.textContent.includes('2 人'),null,{timeout:20000})));
 assert.notEqual(first.e.joins.at(-1).id,second.e.joins.at(-1).id);
 for(const line of [1,2]){
  assert.deepEqual(first.e.lines[line],second.e.lines[line]);
  assert.equal(first.e.lines[line].stage,'dormant');
 }
 report.twoClients=true;
 first.e.status=await first.p.locator('#town-presence-status').innerText();
 second.e.status=await second.p.locator('#town-presence-status').innerText();
 await second.p.screenshot({path:join(output,'second-ordinary-client.png')});
 assert.equal(report.errors.length,0);
 report.complete=true;
}catch(error){report.failure=error?.stack??String(error);process.exitCode=1;}
finally{
 await save();await browser?.close();
 console.log(JSON.stringify({firstReady:report.firstReady,twoClients:report.twoClients,complete:report.complete,mounted:report.mounted,errors:report.errors,failure:report.failure}));
}
