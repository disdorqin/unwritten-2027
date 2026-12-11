import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('town spatial leases and streamed lighthouse visual survive a transient Presence disconnect',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:()=>Promise.reject(new Error('pointer lock disabled in isolated QA'))});});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 const inspect=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const p=s.sim.pose,d=s.presence.currentDomain;
  const chunks=s.loader.report().chunks;
  return {connection:s.presence.currentStatus,transport:s.presence.transportKind,pose:{east:p.east,north:p.north,height:p.height},
   support:!!s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),
   street:chunks.find((c:any)=>c.chunkId==='town-street')?.state,
   lighthouse:chunks.find((c:any)=>c.chunkId==='town-street-lighthouse-242')?.state,
   beacon:!!s.host.app.root.findByName('lighthouse-beacon'),sceneEntities:s.host.app.root.children.length,
   errors:s.log};
 });
 await expect.poll(async()=>{const s=await inspect();return !!(s!==null&&['connected','polling'].includes(s.connection)&&s.support&&s.street==='mounted'
   &&s.lighthouse==='mounted'&&s.beacon);},{timeout:90000}).toBe(true);
 // Chrome's offline emulation does not consistently tear down an already-open
 // WebSocket. Close the actual formal-presence socket to exercise its real
 // reconnect path while keeping the renderer and loaded world alive.
 const socketClosed=await page.evaluate(()=>{
  const s=(window as any).__uw4Slice?.presence,socket=s?.socket as WebSocket|undefined;
  if(!socket||socket.readyState!==WebSocket.OPEN)return false;
  socket.close(4000,'isolated reconnect regression');return true;
 });
 expect(socketClosed).toBe(true);
 await expect.poll(async()=>{const s=await inspect();return s?.connection!=='connected';},{timeout:15000}).toBe(true);
 const disconnected=await inspect();
 expect(disconnected?.support).toBe(true);expect(disconnected?.street).toBe('mounted');
 expect(disconnected?.lighthouse).toBe('mounted');expect(disconnected?.beacon).toBe(true);
 await expect.poll(async()=>{const s=await inspect();return s!==null&&['connected','polling'].includes(s.connection)&&s.support&&s.street==='mounted'
   &&s.lighthouse==='mounted'&&s.beacon;},{timeout:45000}).toBe(true);
 const reconnected=await inspect();
 expect(reconnected?.support).toBe(true);expect(reconnected?.street).toBe('mounted');
 expect(reconnected?.lighthouse).toBe('mounted');expect(reconnected?.beacon).toBe(true);
 expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 await page.screenshot({path:resolve(out,'p0-streaming-reconnected.png')});
 await writeFile(resolve(out,'p0-streaming-reconnect.json'),JSON.stringify({disconnected,reconnected,errors,httpErrors},null,2));
});
