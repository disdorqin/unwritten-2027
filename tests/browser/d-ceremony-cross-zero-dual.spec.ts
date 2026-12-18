import {expect,test,type Page} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('independent ordinary WS and POLL guests share the ceremony at the server boundary',async({browser})=>{
 test.setTimeout(145000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const contexts=await Promise.all([browser.newContext({viewport:{width:1280,height:800}}),browser.newContext({viewport:{width:800,height:600}})]);
 const pages=await Promise.all(contexts.map(c=>c.newPage()));
 const log:any={scope:'real formal loopback host, two real guests and private advancing server test clock; no production override',clients:[],errors:[]};
 const read=(page:Page)=>page.evaluate(()=>{
  const w=window as any,s=w.__uw4Slice,clock=s?.presence.townEnvironment;
  const root=document.querySelector('[data-luna-ceremony]'),count=root?.firstElementChild,banner=root?.lastElementChild;
  return {time:clock?.epochMs,id:s?.presence.id,transport:s?.presence.transportKind,release:s?.startupViewGate,domain:s?.presence.currentDomain,
   vis:document.visibilityState,count:count?.textContent,banner:banner?.textContent,shown:banner instanceof HTMLElement&&!banner.hidden,
   traces:w.__ceremonyObserved??[]};
 });
 try{
  for(const p of pages){
   p.on('pageerror',e=>log.errors.push(String(e)));
   await p.addInitScript(()=>{
    const rows:unknown[]=[];(window as any).__ceremonyObserved=rows;
    let old='';
    new MutationObserver(()=>{
     const screen=document.querySelector('[data-luna-ceremony]');if(!screen)return;
     const count=screen.firstElementChild?.textContent??'',banner=screen.lastElementChild as HTMLElement|undefined;
     const shown=!!banner&&!banner.hidden&&!!banner.textContent,sample=JSON.stringify({count,shown});
     if(old===sample)return;old=sample;
     if(rows.length<60)rows.push({count,shown,authoritative:(window as any).__uw4Slice?.presence.townEnvironment?.epochMs});
    }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
   });
  }
  await pages[1]!.routeWebSocket(/\/presence$/,ws=>ws.close());
  await Promise.all(pages.map((p,i)=>p.goto('/?name=Rehearsal-'+(i+1)+'&backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'})));
  await Promise.all(pages.map((p,i)=>expect.poll(async()=>{const a=await read(p);return a.release==='released'&&a.domain==='town'&&a.transport===(i?'poll':'ws');},{timeout:45000}).toBe(true)));
  const before=await Promise.all(pages.map(read));
  expect(before[0]!.id).not.toBe(before[1]!.id);
  expect(before.every(x=>x.vis==='visible'&&x.time<Date.parse('2026-12-31T23:59:50+08:00'))).toBe(true);
  for(const p of pages)await p.locator('#app-canvas').click({position:{x:380,y:250}});
  await Promise.all(pages.map(async(p,i)=>{
   const banner=p.getByText('新年快乐 · 雪镇开镇',{exact:true});
   await expect(banner).toBeVisible({timeout:105000});
   log.clients[i]=await read(p);
   await p.screenshot({path:resolve(dir,'ceremony-zero-'+i+'.png')});
  }));
  const midnight=Date.parse('2027-01-01T00:00:00+08:00');
  for(const c of log.clients){
   const visible=c.traces.filter((x:any)=>x.shown);
   expect(visible.length).toBe(1);expect(visible[0].authoritative).toBeGreaterThanOrEqual(midnight);
   expect(visible[0].authoritative-midnight).toBeLessThan(1200);
   expect(c.traces.some((x:any)=>/^[1-9]|10$/.test(x.count.trim()))).toBe(true);
  }
  expect(Math.abs(log.clients[0].time-log.clients[1].time)).toBeLessThan(1800);
  expect(log.errors).toEqual([]);
 }finally{
  log.end=await Promise.all(pages.map(p=>read(p).catch(()=>null)));
  await writeFile(resolve(dir,'ceremony-cross-zero-dual.json'),JSON.stringify(log,null,2));
  await Promise.all(contexts.map(c=>c.close()));
 }
});
