/** Normal UI and genuine 25s server clocks, isolated saved upper operator.
 * No injected arrival receipt, synthetic clock advance or client teleport. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('original second shaft actual board, descend, arrive, ascend and return',async({page,context})=>{
 test.setTimeout(185000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const evidence:any={fixture:'saved upper operator; no trip or inventory seeded',errors:[],http:[],rides:[]};
 page.on('pageerror',e=>evidence.errors.push(String(e)));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;const p=s.sim.pose,d=s.presence.currentDomain;
 return {p,domain:d,rev:s.presence.domainRevisionValue,status:s.presence.currentStatus,ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),floor:s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24})?.topH,locked:s.presence.legacyTransportLocked,cover:!document.getElementById('loading-cover')!.hidden,trip:s.presence.undergroundProtectedTrip,arrival:s.presence.protectedArrival,offers:s.presence.undergroundDepartureOffers,label:document.getElementById('scene-interact')?.textContent,lower:s.loader.getSlot('original-second-shaft-arrival-r1')?.state,log:s.log};});
 const waitReady=async(domain:string,rev:number,h:number)=>{await expect.poll(async()=>{const s=await read();return !!(s?.domain===domain&&s.rev===rev&&s.ready&&s.p.grounded&&!s.cover&&!s.locked&&Math.abs(s.floor-h)<.025&&s.status==='connected');},{timeout:45000}).toBe(true);return (await read())!;};
 try{
  await page.setViewportSize({width:1280,height:800});await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
  evidence.start=await waitReady('underground/mine',1,-91);
  for(const [target,rev,h] of [['underground/mine-2',2,-140],['underground/mine',3,-91]] as const){
   const button=page.locator('#scene-interact');
   await expect(button).toContainText('乘坐升降笼',{timeout:18000});await expect(button).toBeVisible();
   const before=Date.now(),departure=await read();await button.click();
   await expect.poll(async()=>{const s=await read();return !!(s?.locked&&s.trip?.kind==='lift'&&s.trip.targetDomain===target&&s.trip.elapsedMs<25000);},{timeout:18000}).toBe(true);
   const riding=await read();await expect.poll(async()=>{const s=await read();return !!(s?.locked&&s.arrival?.targetDomain===target&&s.arrival.receipt?.kind==='lift');},{timeout:38000}).toBe(true);
   const arrival=await read();expect(Date.now()-before).toBeGreaterThanOrEqual(24500);
   await expect(button).toContainText('确认受理抵达');await button.click();
   const landing=await waitReady(target,rev,h);evidence.rides.push({departure,riding,arrival,landing,elapsed:Date.now()-before});
  }
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{evidence.final=await read().catch(()=>null);await page.screenshot({path:resolve(dir,'second-shaft-ride.png')}).catch(()=>{});await writeFile(resolve(dir,'second-shaft-ride.json'),JSON.stringify(evidence,null,2));console.log('SECOND_SHAFT_RIDE '+JSON.stringify(evidence));}
});
