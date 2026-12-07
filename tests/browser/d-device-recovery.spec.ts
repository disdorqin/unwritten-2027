/** Real WebGL2 context loss in the sole candidate host, original Node.
 * No fixture pose or direct sim movement. Not RTX/mobile/WebGPU proof. */
import {test,expect,chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('D actual WebGL2 lost/restored: host gates walk and publication until V rebuild',async()=>{
 test.setTimeout(120000);
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:900,height:650}});
 const errors:string[]=[],bad:string[]=[];let uploads=0;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))bad.push(r.status()+' '+r.url());});
 page.on('websocket',ws=>ws.on('framesent',f=>{if(typeof f.payload!=='string'&&f.payload.length===12)uploads++;}));
 const info=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,r=s.loader.report();
  return {backend:s.host.backend,phase:{...s.deviceRecovery},pose:{...p},domain:d,revision:s.presence.domainRevisionValue,id:s.presence.id,status:s.presence.currentStatus,input:s.input.state.active,
  ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),world:r.runtime,failed:r.chunks.filter((c:any)=>c.state==='failed').length,failedDetails:r.chunks.filter((c:any)=>c.state==='failed').map((c:any)=>({id:c.chunkId,error:c.error})),interrupted:s.deviceRecovery.cancelledFresh.map((id:string)=>({id,state:r.chunks.find((c:any)=>c.chunkId===id)?.state}))};});
 const evidence:any={};const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 try{
 await page.goto(process.env.JA02_BASE_URL+'/?backend=webgl2&name=D设备恢复',{waitUntil:'domcontentloaded'});
 await expect.poll(async()=>{const s=await info();return !!(s?.ready&&s.status==='connected'&&s.pose.grounded&&s.world.chunks>0);},{timeout:50000}).toBe(true);
 // Trigger during a real fresh in-flight load where possible, not a fake error.
 await expect.poll(()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return s.loader.report().chunks.some((c:any)=>c.state==='loading'&&c.runtime.lod===-1);}),{timeout:12000}).toBe(true);
 evidence.before=await info();
 expect(evidence.before.backend).toBe('webgl2');
 await page.evaluate(()=>{const s=(window as any).__uw4Slice;const gl=s.host.device.gl;const ext=gl.getExtension('WEBGL_lose_context');if(!ext)throw Error('WEBGL_lose_context unavailable');(window as any).__dLostExt=ext;ext.loseContext();});
 await expect.poll(async()=>(await info())?.phase.phase).toBe('lost');
 evidence.lost=await info();const held=uploads;
 await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w');
 expect((await info())?.pose).toEqual(evidence.lost.pose);expect(uploads).toBe(held);
 await page.evaluate(()=>{(window as any).__dLostExt.restoreContext();});
 await expect.poll(async()=>(await info())?.phase.phase,{timeout:45000}).toBe('ready');
 evidence.restored=await info();expect(evidence.restored.phase.generation).toBe(1);
 expect(evidence.restored.phase.expected).toBeGreaterThan(0);expect(evidence.restored.phase.rebuilt).toBe(evidence.restored.phase.expected);
 expect(evidence.restored.pose).toEqual(evidence.lost.pose);expect(evidence.restored.id).toBe(evidence.before.id);expect(evidence.restored.revision).toBe(0);
 expect(evidence.restored.input).toBe(false);expect(evidence.restored.ready).toBe(true);expect(evidence.restored.failed,JSON.stringify(evidence.restored.failedDetails)).toBe(0);
 await expect.poll(async()=>{const s=await info();return s?.interrupted.every((c:any)=>['mounted','blocked'].includes(c.state));},{timeout:30000}).toBe(true);
 evidence.retried=await info();
 const direction=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose,d=s.presence.currentDomain;
 for(const [key,angle] of [['d',Math.PI/2],['a',-Math.PI/2],['w',0],['s',Math.PI]] as const){let ok=true;for(let t=.15;t<2;t+=.15){const e=p.east+Math.sin(p.yaw+angle)*t,n=p.north+Math.cos(p.yaw+angle)*t;
 const hit=s.support.query({east:e,north:n,heightH:p.height+.43,maxDrop:.89,domainId:d});if(!hit||s.support.bodyBlocked({east:e,north:n,standH:hit.topH,supportHeight:hit.topH,radius:.27,domainId:d})){ok=false;break;}}if(ok)return key;}return null;});
 expect(direction).not.toBeNull();await page.locator('#app-canvas').click({position:{x:600,y:300}});
 await page.keyboard.down(direction!);
 try{await expect.poll(async()=>{const s=await info();return s?Math.hypot(s.pose.east-evidence.restored.pose.east,s.pose.north-evidence.restored.pose.north):0;},{timeout:12000}).toBeGreaterThan(.4);}finally{await page.keyboard.up(direction!);}
 evidence.walked=await info();
 await expect.poll(()=>uploads,{timeout:8000}).toBeGreaterThan(held);
 expect(Math.hypot(evidence.walked.pose.east-evidence.restored.pose.east,evidence.walked.pose.north-evidence.restored.pose.north)).toBeGreaterThan(.4);
 expect(uploads).toBeGreaterThan(held);expect(errors).toEqual([]);expect(bad).toEqual([]);
 }finally{evidence.final=await info().catch(()=>null);await writeFile(resolve(out,'d-device-recovery.json'),JSON.stringify({evidence,errors,bad,uploads},null,2));console.log('D_DEVICE_RECOVERY '+JSON.stringify({evidence,errors,bad,uploads}));await browser.close();}
});
