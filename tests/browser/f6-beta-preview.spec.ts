// Never run against the 3.x public entry. A separate, approved TLS origin and disposable ledger are prerequisites.
import {test,expect,type Page} from '@playwright/test';
import {browserReceipts} from '../../tools/q2-release-qa/browser-stage-receipts.mjs';
const key='unwritten_guest_v1';
const state=(page:Page)=>page.evaluate(()=>{
 const s=(window as any).__uw4Slice,p=s?.sim?.pose;if(!p||!s.presence)return null;
 const domain=s.presence.currentDomain,cs=s.loader.report().chunks.filter((c:any)=>['town-core','town-street'].includes(c.chunkId));
 return {connected:s.presence.currentStatus==='connected',pose:{east:p.east,north:p.north,height:p.height,yaw:p.yaw},restored:s.presence.restoredWorldFoot,
 groundVisual:(()=>{const root=s.host.app.root.findByName('original-town-ground-visual'),n=root?.findByName('canonical-town-terrain:'+Math.floor(p.east/64)*64+','+Math.floor(p.north/64)*64);return {enabled:root?.enabled===true,triangles:(n?.render?.meshInstances?.[0]?.mesh?.primitive?.[0]?.count??0)/3,tiles:root?.children?.length??0};})(),
 ground:domain==='town'&&s.loader.hasTraversableChunkAt(domain,p.east,p.north,p.height+.12)&&!!s.support.query({domainId:domain,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),
 shown:document.getElementById('loading-cover')?.hidden===true&&cs.length===2&&cs.every((c:any)=>c.state==='mounted'&&c.runtime.sceneEntities>0),backend:s.host.backend};
});
async function ready(page:Page){await expect.poll(async()=>{const s=await state(page);return !!(s?.connected&&s.ground&&s.shown);},{timeout:95000}).toBe(true);}
const distance=(a:any,b:any)=>Math.hypot(a.east-b.east,a.north-b.north);
const variant=process.env.UW4_F6_INPUT_DIAGNOSTIC??'';
const variants=['foreground','settle','mouse-path','prewarm-off','viewport','headed','release-stack'];
if(variant&&!variants.includes(variant))throw Error('unknown input comparison');
if(variant==='viewport')test.use({viewport:{width:1280,height:720}});
if(variant==='headed')test.use({headless:false});
for(const recovery of variant?[false]:[false,true])test((variant?'F6 DIAGNOSTIC ONLY '+variant+' ':'F6 isolated real entry ')+(recovery?'after transient asset failure':'normal'),async({page,context},info)=>{
 test.setTimeout(260000);const site=new URL(process.env.UW4_REVIEWED_PREVIEW_ORIGIN??'https://invalid/'),sha=process.env.UW4_REVIEWED_PREVIEW_SHA??'';
 expect(sha).toMatch(/^[a-f0-9]{40}$/);expect(site.protocol).toBe('https:');expect(site.hostname).not.toBe('invalid');expect(site.hostname).not.toBe('town.disdorqin.cn');
 expect(site.href).toBe(site.origin+'/');expect(process.env.UW4_PREVIEW_DISPOSABLE_LEDGER).toBe('confirmed');
 const receipt=browserReceipts(process.env.UW4_BROWSER_EVIDENCE_DIR??'',sha,recovery?'recovery':'normal');
 await context.route('**/*',async r=>new URL(r.request().url()).origin===site.origin?await r.continue():await r.abort('blockedbyclient'));
 for(const path of ['/releasez','/healthz']){const r=await page.request.get(site.origin+path,{maxRedirects:0});expect(r.status()).toBe(200);expect((await r.text()).trim()).toBe('town-preview '+sha);}
 receipt.note('public-markers-match');
 receipt.note('configuration',{diagnostic:variant||null,viewport:page.viewportSize(),browser:context.browser()?.version(),prewarm:variant==='prewarm-off'?'off':'default'});
 const jsErrors:string[]=[],failedLoads=new Map<string,number>(),served=new Set<string>();page.on('pageerror',e=>jsErrors.push(e.message));
 const matchers=['/vertical-slice/legacy-world.registry.json','/models/world-v4/legacy/original-town-office-r1/envelope.json','/vertical-slice/collision/uw.town.town-street.original-town-walk.01.collision.json'];
 page.on('response',r=>{if(r.status()===200)served.add(new URL(r.url()).pathname);});
 if(recovery)for(const p of matchers)await page.route(u=>u.origin===site.origin&&u.pathname===p,async r=>{const n=failedLoads.get(p)??0;if(!n){failedLoads.set(p,1);await r.fulfill({status:503,contentType:'text/plain',body:'isolated QA transient'});}else await r.continue();});
 await page.goto(site.origin+'/?diag=1'+(variant==='prewarm-off'?'&prewarm=off':''),{waitUntil:'domcontentloaded'});await ready(page);
 for(const p of matchers){expect(served.has(p),p).toBe(true);if(recovery)expect(failedLoads.get(p),p).toBe(1);}
 const start=(await state(page))!;if(sha==='5c1493403cbb8a2260cd8e758d548490b8c6df65'){expect(start.groundVisual.enabled).toBe(true);expect(start.groundVisual.triangles).toBe(8192);receipt.note('original-ground-mesh',start.groundVisual);}
 receipt.note('ground-ready',{backend:start.backend,pose:start.pose,verifiedResources:matchers,faults:[...failedLoads]});const screen=await page.screenshot();receipt.photo('grounded',screen);await info.attach('first-real-frame',{body:screen,contentType:'image/png'});
 const cookie=(await context.cookies(site.origin)).find(c=>c.name===key);expect(cookie?.httpOnly&&cookie.secure).toBe(true);
 // Read-only, bounded native-event trace. No event is dispatched; no text, URL or key is recorded.
 await page.evaluate(()=>{
   const rows:any[]=[];let seq=0;(window as any).__f6InputTimeline=rows;
   const record=(e:Event)=>{if(!e.isTrusted)return;const m=e as MouseEvent;
     rows.push({seq:++seq,ms:Math.round(performance.now()),kind:e.type,lock:document.pointerLockElement?.id==='app-canvas',focus:document.activeElement?.id==='app-canvas',visible:!document.hidden,release:(window as any).__uw4Slice?.input?.releaseDiagnostic??null,...(e.type==='mousemove'?{dx:m.movementX,dy:m.movementY}:{})});if(rows.length>128)rows.shift();};
   for(const name of ['pointerlockchange','visibilitychange','focus','blur','focusin','focusout','pointerleave','mousemove'])window.addEventListener(name,record,true);
 });
 if(variant==='release-stack')await page.evaluate(()=>{
   const w=window as any,b=w.__uw4Slice.input,release=b.release;
   b.release=function(...args:any[]){try{const sites=(new Error().stack??'').split('\n').slice(1,7).map(x=>x.match(/\/assets\/[\w.-]+:\d+:\d+/)?.[0]).filter(Boolean);
     w.__f6InputTimeline.push({ms:Math.round(performance.now()),kind:'release-stack',sites});if(w.__f6InputTimeline.length>128)w.__f6InputTimeline.shift();}finally{return Reflect.apply(release,this,args);}};
 });
 if(variant==='foreground')await page.bringToFront();
 try{
 await page.locator('#desktop-enter').click();await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('app-canvas');
 if(variant==='settle')await page.waitForTimeout(200);
 if(variant==='mouse-path')await page.mouse.move(720,360);else{await page.mouse.move(130,110);await page.mouse.move(210,135,{steps:6});}await expect.poll(async()=>Math.abs(Math.sin(((await state(page))!.pose.yaw-start.pose.yaw)/2))).toBeGreaterThan(.005);
 }finally{const timeline=await page.evaluate(()=>(window as any).__f6InputTimeline??[]).catch(()=>null);const release=await page.evaluate(()=>(window as any).__uw4Slice?.input?.releaseDiagnostic??null).catch(()=>null);receipt.note('native-input-timeline',{timeline,release});}
 receipt.note('mouse-turn',{yawBefore:start.pose.yaw,yawAfter:(await state(page))!.pose.yaw});
 const walk=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose;for(const [k,a] of [['w',0],['d',Math.PI/2],['s',Math.PI],['a',-Math.PI/2]] as const){let h=p.height,ok=true;for(let t=.15;t<3.5;t+=.15){const east=p.east+Math.sin(p.yaw+a)*t,north=p.north+Math.cos(p.yaw+a)*t;const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'})){ok=false;break;}h=hit.topH;}if(ok)return k;}return null;});expect(walk).not.toBeNull();
 await page.keyboard.down(walk!);try{await expect.poll(async()=>distance((await state(page))!.pose,start.pose),{timeout:5000,intervals:[100]}).toBeGreaterThan(2);}finally{await page.keyboard.up(walk!);}
 await expect.poll(async()=>{const s=await state(page);return s?.ground&&s.connected;}).toBe(true);
 const moved=(await state(page))!.pose;receipt.note('wasd-grounded',{key:walk,meters:distance(moved,start.pose),pose:moved});
 await page.keyboard.press('Escape');await expect.poll(()=>page.evaluate(()=>!!document.pointerLockElement)).toBe(false);receipt.note('escape-unlocked');
 await page.waitForTimeout(1200);await page.reload({waitUntil:'domcontentloaded'});await ready(page);const restored=(await state(page))!;
 expect(!!restored.restored).toBe(true);expect(distance(restored.restored,moved)).toBeLessThan(1.0);expect(distance(restored.pose,moved)).toBeLessThan(1.0);
 expect((await context.cookies(site.origin)).find(c=>c.name===key)?.value===cookie!.value).toBe(true);
 expect(jsErrors).toEqual([]);receipt.note('same-visitor-reconnected',{pose:restored.pose,metersFromSaved:distance(restored.pose,moved)});const finalScreen=await page.screenshot();receipt.photo('reconnected',finalScreen);await info.attach('restored-frame',{body:finalScreen,contentType:'image/png'});receipt.note(variant?'diagnostic-complete':'pass');
 await info.attach('result',{body:JSON.stringify({sha,arm:recovery?'recovery':'normal',backend:start.backend,meters:distance(moved,start.pose),reconnectErrorM:distance(restored.pose,moved),fetched:matchers,errors:jsErrors}),contentType:'application/json'});
});
