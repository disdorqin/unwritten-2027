import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// Same real formal host, no seeded identity, no fake support or skipped assets.
// CDP imposes network throughput, not a claim about a particular user's ISP.
test('P0 ordinary cold entry at 4 Mbit/s preserves full town V/S and input',async({page})=>{
 test.setTimeout(115000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Network.enable');
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:500000,uploadThroughput:500000,connectionType:'cellular4g'});
 await page.addInitScript(()=>performance.setResourceTimingBufferSize(3000));
 const errors:string[]=[],httpErrors:string[]=[],encodings:Record<string,string|undefined>={};
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{const path=new URL(r.url()).pathname;if(r.status()>=400&&!path.endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+path);if(path.endsWith('.glb'))encodings[path]=r.headers()['content-encoding'];});
 const state=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,c=s.loader.report().chunks;
  const terrain=s.host.app.root.findByName('original-town-ground-visual');
  return {at:performance.now(),backend:s.host.backend,cover:!document.getElementById('loading-cover')!.hidden,gate:s.startupViewGate,connection:s.presence.currentStatus,pose:{...p},
   chunks:c.filter((x:any)=>['town-core','town-street'].includes(x.chunkId)).map((x:any)=>({id:x.chunkId,state:x.state,entities:x.runtime.sceneEntities})),
   support:!!s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),terrain:terrain?.enabled===true&&terrain.children.length>0,
   transfer:performance.getEntriesByType('resource').filter((r:any)=>r.name.includes('/vertical-slice/')&&r.name.split('?')[0].endsWith('.glb')).map((r:any)=>({path:new URL(r.name).pathname,encoded:r.encodedBodySize,decoded:r.decodedBodySize,ms:r.duration}))};
 });
 let evidence:any={limitBytesPerSecond:500000,latencyMs:60};
 try{
  await page.goto('/?diag=1',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await state();return !!(s&&s.connection==='connected'&&!s.cover&&s.support&&s.terrain&&s.chunks.length===2&&s.chunks.every((x:any)=>x.state==='mounted'&&x.entities>0));},{timeout:90000,intervals:[500]}).toBe(true);
  evidence.ready=await state();expect(encodings['/vertical-slice/runtime/Scene_tavern-local.glb']).toBe('gzip');
  expect(encodings['/vertical-slice/glb/uw.town.town-street.original-town-walk.01.glb']).toBe('gzip');
  await page.screenshot({path:resolve(out,'p0-cold-first-frame.png')});
  await expect(page.locator('#desktop-enter')).toBeEnabled();
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  evidence.final=await state().catch(()=>null);evidence.errors=errors;evidence.httpErrors=httpErrors;evidence.encodings=encodings;
  await writeFile(resolve(out,'p0-cold-bandwidth.json'),JSON.stringify(evidence,null,2));
  console.log('P0_COLD_BANDWIDTH '+JSON.stringify({ready:evidence.ready?.at,backend:evidence.ready?.backend,gate:evidence.final?.gate,chunks:evidence.final?.chunks,errors,httpErrors}));
 }
});
