import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {runRestoredMineRockProof} from './d-restored-mine-rock-proof';
test('original second shaft lower dock restored guest mounts actual ground and reconnects',async({page,context})=>{
 if(process.env.UW4_DAOT_MINE_ROCK_PROOF==='1'){
  test.setTimeout(210000);
  await runRestoredMineRockProof(page,context);
  return;
 }
 test.setTimeout(110000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const evidence:any={errors:[],http:[],fixture:true};page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,domain=s.presence.currentDomain,c=s.loader.getSlot('original-second-shaft-arrival-r1');
 return {pose:{...p},domain,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt(domain,p.east,p.north,p.height+.12),floor:s.support.query({domainId:domain,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24})?.topH,cover:!document.getElementById('loading-cover')!.hidden,owner:c?.state,gate:s.startupViewGate,locked:s.presence.legacyTransportLocked,coverLabel:document.getElementById('loading-cover-status')?.textContent,frame:s.sampler.latestFrame,autoRender:s.host.app.autoRender,report:s.report.chunks.filter((c:any)=>c.domainId===domain),roots:c?.mounted?.roots?.map((r:any)=>({name:r.name,enabled:r.enabled,draws:r.findComponents('render').length})),log:s.log};});
 const ready=async()=>{await expect.poll(async()=>{const s=await read();return !!(s?.domain==='underground/mine-2'&&s.rev===1&&s.owner==='mounted'&&s.ready&&s.pose.grounded&&!s.cover&&s.floor===-140&&s.status==='connected');},{timeout:45000}).toBe(true);return (await read())!;};
 try{
  await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  evidence.start=await ready();expect(evidence.start.roots.length).toBe(5);
  expect(evidence.start.roots.filter((r:any)=>r.name.endsWith('.bore')||r.name.endsWith('.travel-cage')).every((r:any)=>!r.enabled)).toBe(true);
  expect(evidence.start.roots.some((r:any)=>r.name.endsWith('.station')&&r.enabled&&r.draws>0)).toBe(true);
  expect(Math.hypot(evidence.start.pose.east-7.485619423,evidence.start.pose.north-149.07021063)).toBeLessThan(.05);
  expect(Math.abs(Math.sin((evidence.start.pose.yaw-4.504772120660682)/2))).toBeLessThan(.002);
  await page.screenshot({path:resolve(dir,'second-shaft.png')});
  // The original survival authority sends a reconnect-fire ticket after
  // a real disconnect. It deliberately does NOT resume unrestricted walking.
  await page.waitForTimeout(800);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await read();return !!(s?.domain==='underground/mine-2'&&s.rev===1&&s.ready&&s.locked&&!s.cover);},{timeout:45000}).toBe(true);
  evidence.restored=await read();
  await expect(page.locator('#scene-interact')).toContainText('返回篝火');
  await page.locator('#scene-interact').click();
  await expect.poll(async()=>{const s=await read();return !!(s?.domain==='underground/mine'&&s.rev===2&&s.ready&&!s.locked&&!s.cover&&s.pose.grounded);},{timeout:35000}).toBe(true);
  evidence.recovered=await read();
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await page.screenshot({path:resolve(dir,'second-shaft.png')}).catch(()=>{});evidence.final=await read().catch(()=>null);await writeFile(resolve(dir,'second-shaft-restored.json'),JSON.stringify(evidence,null,2));console.log('SECOND_SHAFT_RESTORE '+JSON.stringify(evidence));}
});
