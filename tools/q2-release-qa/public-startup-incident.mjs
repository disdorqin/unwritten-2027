/** One ordinary isolated visitor per arm. No user desktop, no saved profile,
 * no writes to production, no artificial foot or authority. Diagnostic only. */
import {chromium} from 'playwright';
import {writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
if(!scratch)throw Error('managed temp required');
const origin='https://town.disdorqin.cn:8443', evidence=join(scratch,'evidence');
await mkdir(evidence,{recursive:true});
const report={origin,at:new Date().toISOString(),arms:[]};
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
try{
 for(const query of ['?diag=1','?backend=webgl2&prewarm=off&diag=1']){
  const ctx=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await ctx.newPage(), start=Date.now(), arm={query,samples:[],requests:[],errors:[]};
  report.arms.push(arm);
  const relative=url=>{const u=new URL(url);return u.origin===origin?u.pathname:u.origin+u.pathname;};
  const pending=new Map();
  page.on('request',r=>pending.set(r,{path:relative(r.url()),ms:Date.now()-start}));
  page.on('requestfinished',r=>{const p=pending.get(r);pending.delete(r);if(p)arm.requests.push({...p,finished:Date.now()-start,status:'finished'});});
  page.on('requestfailed',r=>{const p=pending.get(r);pending.delete(r);arm.requests.push({...p,failed:Date.now()-start,status:r.failure()?.errorText});});
  page.on('response',r=>{if(r.status()>=400)arm.errors.push({type:'HTTP',status:r.status(),path:relative(r.url())});});
  page.on('pageerror',e=>arm.errors.push({type:'pageerror',message:e.message}));
  page.on('console',m=>{if(['error','warning','warn'].includes(m.type()))arm.errors.push({type:m.type(),message:m.text().slice(0,1000)});});
  try{
   await page.goto(origin+'/'+query,{waitUntil:'domcontentloaded',timeout:20000});
   for(let i=0;i<10;i++){
    await page.waitForTimeout(3000);
    const sample=await page.evaluate(()=>{
     const s=window.__uw4Slice,cover=document.getElementById('loading-cover'),status=document.getElementById('loading-cover-status');
     return {coverHidden:cover?.hidden??null,status:status?.textContent??null,diag:document.getElementById('diag')?.textContent?.slice(0,1800),host:!!s,gate:s?.startupViewGate,backend:s?.host?.backend,connection:s?.presence?.currentStatus,prewarm:s?.startupPrewarm?.status,report:s?.loader?.report?.()?.chunks?.map(c=>({id:c.chunkId,state:c.state,entities:c.runtime?.sceneEntities})),ground:s?.sim?.pose?.grounded};
    });
    arm.samples.push({ms:Date.now()-start,...sample,pending:[...pending.values()].slice(0,60)});
    if(sample.coverHidden)break;
   }
   await page.screenshot({path:join(evidence,'startup-'+report.arms.length+'.png'),timeout:10000});
  }catch(e){arm.errors.push({type:'probe',message:String(e).slice(0,1200)});}
  arm.pending=[...pending.values()];await ctx.close();
  console.log(JSON.stringify({query,last:arm.samples.at(-1),errors:arm.errors.slice(-12),requests:arm.requests.length}).slice(0,8000));
 }
}finally{await browser.close();await writeFile(join(evidence,'public-startup-incident.json'),JSON.stringify(report,null,2));}
