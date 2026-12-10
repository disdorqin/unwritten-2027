import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalCraterWorkshopSites} from '../../src/shared/original-crater-workshop-sites';
test('ordinary restored west operator draws original turnout, aims with real input and commits once',async({page,context})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const cookie=process.env.UW4_WORKSHOP_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const evidence:any={fixture:'saved operator only; no ore credit',errors:[],http:[]};
 page.on('pageerror',e=>evidence.errors.push(String(e)));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,c=s.loader.getSlot('original-west/q1-crater/0:1'),root=s.host.app.root.findByName('original-crater-turnout');
  return {p,domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,cover:!document.getElementById('loading-cover')!.hidden,gate:s.startupViewGate,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt('west',p.east,p.north,p.height+.12),display:s.presence.craterWorkshopDisplay,workshops:s.craterWorkshops,root:!!root,children:root?.children.length,asset:c?.chunk?.assets[0]?.visual?.lods[0]?.uri,lock:s.input.pointerLocked,log:s.log};});
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return !!(s?.domain==='west'&&s.revision===1&&s.ready&&s.p.grounded&&!s.cover&&s.root&&s.workshops?.mounted.includes('turnout'));},{timeout:60000}).toBe(true);
  const s=originalCraterWorkshopSites.find(x=>x.id==='turnout')!,initial=(await read())!;evidence.initial=initial;
  expect(initial.asset).toContain('original-crater-workshop-split-r1');
  await page.locator('#desktop-enter').click();await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('app-canvas');
  // Trusted mouse movement only. The saved yaw is legitimate; pitch is not saved.
  for(let i=0;i<16;i++){
   const p=(await read())!.p,de=s.target.east-p.east,dn=s.target.north-p.north,dh=s.target.height-p.height-1.6;
   const yaw=Math.atan2(de,dn)-p.yaw,dy=Math.atan2(dh,Math.hypot(de,dn))-p.pitch,dx=Math.atan2(Math.sin(yaw),Math.cos(yaw));
   if(Math.abs(dx)<.025&&Math.abs(dy)<.025)break;
   const clamp=(n:number)=>Math.max(-160,Math.min(160,Math.round(n)));
   await page.mouse.move(640,400);await page.mouse.move(640+clamp(-dx/.002),400+clamp(dy/.002),{steps:4});await page.waitForTimeout(100);
  }
  await expect(page.locator('#scene-interact')).toContainText('道岔扳杆',{timeout:12000});
  const before=(await read())!.display;expect(before).toBeTruthy();evidence.before=await read();
  await page.keyboard.press('e');
  await expect.poll(async()=>{const d=(await read())?.display;return !!(d&&d.revision===before.revision+1&&d.workshop.track.thrown!==before.workshop.track.thrown);},{timeout:10000}).toBe(true);
  evidence.after=await read();expect(evidence.after.display.pack.canEquip).toEqual([]);
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{evidence.final=await read().catch(()=>null);await page.screenshot({path:resolve(out,'workshop-restored.png')}).catch(()=>{});await writeFile(resolve(out,'workshop-restored.json'),JSON.stringify(evidence,null,2));console.log('WORKSHOP_RESTORED '+JSON.stringify(evidence));}
});
