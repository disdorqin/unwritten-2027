import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('ordinary HUD: horizontal pointer lock and WASD, desktop plus mobile rendered screenshots',async({browser})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const pc=await browser.newContext({viewport:{width:1280,height:800}});
 const page=await pc.newPage(),evidence:any={errors:[]};
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;return {pose:s.sim.pose,ready:!!s.support.query({domainId:s.presence.currentDomain,east:s.sim.pose.east,north:s.sim.pose.north,heightH:s.sim.pose.height+.12,maxDrop:.24})&&s.loader.hasTraversableChunkAt(s.presence.currentDomain,s.sim.pose.east,s.sim.pose.north,s.sim.pose.height+.12),connected:s.presence.currentStatus==='connected',cover:!document.getElementById('loading-cover')!.hidden,lock:s.input.pointerLocked,active:s.input.state.active,release:s.input.releaseDiagnostic,trace:(window as any).__hudInputTrace};});
 try{
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return !!(s?.ready&&s.connected&&!s.cover);},{timeout:50000}).toBe(true);
  await expect(page.locator('#desktop-enter')).toBeEnabled();
  const ground=await page.evaluate(()=>{const s=(window as any).__uw4Slice,root=s.host.app.root.findByName('original-town-ground-visual');if(!root?.enabled)return null;
   const p=s.sim.pose,e=Math.floor(p.east/64)*64,n=Math.floor(p.north/64)*64,cell=root.findByName('canonical-town-terrain:'+e+','+n),m=cell?.render?.meshInstances?.[0];
   return {tiles:root.children.length,mesh:!!m,triangles:m?.mesh?.primitive?.[0]?.count/3,position:cell?.getPosition().toString(),height:m?.aabb?.center?.y};});
  evidence.ground=ground;expect(ground?.mesh).toBe(true);expect(ground?.triangles).toBe(8192);
  await page.screenshot({path:resolve(out,'hud-desktop.png')});
  await page.evaluate(()=>{const rows:any[]=[];(window as any).__hudInputTrace=rows;
   for(const type of ['mousemove','pointerlockchange','pointerleave','blur','focusin','visibilitychange'])window.addEventListener(type,e=>{if(e.isTrusted){const m=e as MouseEvent;rows.push({type,dx:m.movementX,dy:m.movementY,lock:document.pointerLockElement?.id??null,target:(e.target as HTMLElement)?.id??null,at:performance.now()});if(rows.length>100)rows.shift();}},true);});
  await page.locator('#desktop-enter').click();
  await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('app-canvas');
  const before=(await read())!;
  // Preserve the exact failing F6 absolute-mouse path, no diagnostic-only
  // foreground or settle changes. Both axes must actually affect simulation.
  await page.mouse.move(130,110);await page.mouse.move(210,135,{steps:6});
  await expect.poll(async()=>Math.abs(Math.sin(((await read())!.pose.yaw-before.pose.yaw)/2)),{timeout:6000}).toBeGreaterThan(.005);
  const after=(await read())!;expect(after.lock).toBe(true);evidence.look={before,after};
  const direction=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose;for(const [key,angle] of [['d',Math.PI/2],['a',-Math.PI/2],['w',0],['s',Math.PI]] as const){let ok=true,h=p.height;for(let t=.15;t<3;t+=.15){const east=p.east+Math.sin(p.yaw+angle)*t,north=p.north+Math.cos(p.yaw+angle)*t;const hit=s.support.query({east,north,heightH:h+.43,maxDrop:.89,domainId:'town'});if(!hit||s.support.bodyBlocked({east,north,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:'town'})){ok=false;break;}h=hit.topH;}if(ok)return key;}return null;});expect(direction).not.toBeNull();
  await page.keyboard.down(direction!);await page.waitForTimeout(600);await page.keyboard.up(direction!);
  await expect.poll(async()=>{const p=(await read())!.pose;return Math.hypot(p.east-after.pose.east,p.north-after.pose.north);}).toBeGreaterThan(.6);
  expect((await read())!.lock).toBe(true);evidence.walked=await read();
  await page.keyboard.press('Escape');await expect.poll(()=>page.evaluate(()=>!!document.pointerLockElement)).toBe(false);
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{const m=await mobile.newPage();await m.goto('/',{waitUntil:'domcontentloaded'});await expect.poll(()=>m.evaluate(()=>{const s=(window as any).__uw4Slice;return !!s?.sim.pose.grounded&&document.getElementById('loading-cover')?.hidden===true;}),{timeout:50000}).toBe(true);await expect(m.locator('#touch-jump')).toBeVisible();await expect(m.locator('#desktop-enter')).toBeHidden();expect(await m.evaluate(()=>{const s=(window as any).__uw4Slice;return s.host.app.root.findByName('original-town-ground-visual')?.enabled===true;})).toBe(true);await m.screenshot({path:resolve(out,'hud-mobile.png')});}finally{await mobile.close();}
  expect(evidence.errors).toEqual([]);
 }finally{evidence.final=await read().catch(()=>null);await writeFile(resolve(out,'f7-hud-input.json'),JSON.stringify(evidence,null,2));console.log('F7_HUD_INPUT '+JSON.stringify(evidence));await pc.close();}
});
