'use strict';

// Run from an existing checkout with Playwright installed (CWD is read-only):
// node C:\path\town-rtx-light-ab.cjs https://reachable-preview.example <full 40-char SHA>
// No output files or game-source changes; redirect stdout yourself if approved.
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const {join} = require('node:path');
const {chromium} = createRequire(join(process.cwd(),'package.json'))('playwright');
const [url,sha,previewMode] = process.argv.slice(2);
assert.match(sha ?? '', /^[0-9a-f]{40}$/, 'Full expected SHA is required');
const origin = new URL(url ?? 'none:');
assert.ok(['https:','http:'].includes(origin.protocol) && !origin.username && !origin.password && origin.pathname==='/' && !origin.search && !origin.hash,'Supply a bare approved origin, without credentials/query/fragment');
assert.ok(origin.protocol==='https:' || ['127.0.0.1','localhost'].includes(origin.hostname),'Require HTTPS outside localhost');
const localMounted = previewMode === '--local-mounted';
assert.ok(!previewMode || (localMounted && ['127.0.0.1','localhost'].includes(origin.hostname)), 'Local mounted mode is loopback only');
const armOrder = [true,false,false,true]; // ABBA, each with clean process and context.
const viewport = {width:1280,height:720};
const scenes = {plaza:[223,13.65,-180],crater:[2,12.505,-159]};
const print = (phase,data) => console.log(JSON.stringify({phase,at:new Date().toISOString(),...data}));
const health = new URL('/healthz',origin);
const release = new URL('/releasez',origin);
const quality = process.env.TOWN_RTX_QUALITY || 'balanced';
assert.ok(['smooth','balanced','fine'].includes(quality),'TOWN_RTX_QUALITY must be smooth, balanced or fine');
const entry = new URL('/town-blockout.html?profile&pPerfMeasure',origin);
const prefix = sha.slice(0,8);
const expectedBadge = '客户端 '+prefix+' · 服务器 '+prefix+' · 版本一致';

async function run(site,position,globalLights,index){
  const arm={site,arm:globalLights?'default':'external-uncull',index,sha,viewport,quality};
  print('arm-start',arm);
  const b = await chromium.launch({
    channel:process.env.CHROMIUM_PATH?undefined:'chrome',
    executablePath:process.env.CHROMIUM_PATH || undefined,
    headless:true,timeout:20000,
    args:['--use-gl=angle','--use-angle=d3d11','--disable-gpu-shader-disk-cache','--disable-gpu-program-cache'],
  });
  let ctx;
  try{
    ctx = await b.newContext({viewport,deviceScaleFactor:1,locale:'zh-CN',serviceWorkers:'block'});
    assert.deepEqual(await ctx.cookies(),[],'Fresh session unexpectedly contains cookies');
    for (const endpoint of (localMounted ? [health] : [health,release])) {
      const h = await ctx.request.get(endpoint.href,{timeout:10000,maxRedirects:0});
      assert.equal(h.status(),200,endpoint.pathname);
      assert.equal((await h.text()).trim(),'town-preview '+sha,endpoint.pathname+' revision mismatch');
    }
    const page = await ctx.newPage(), errors=[], ws={open:0,frames:0};
    page.on('pageerror',e=>errors.push({class:'page',message:e.message}));
    page.on('response',r=>{const u=new URL(r.url());if(r.status()>=400&&u.origin===origin.origin)errors.push({class:'http',status:r.status(),path:u.pathname});});
    page.on('console',m=>{if(m.type()==='error')errors.push({class:'console',message:m.text().replaceAll(/\?[^ ]+/g,'?[redacted]'),path:(()=>{try{return new URL(m.location().url).pathname;}catch{return '';}})()});});
    page.on('websocket',s=>{if(new URL(s.url()).pathname.startsWith('/presence')){ws.open++;s.on('framereceived',()=>ws.frames++);}});
    await page.addInitScript(qualityName=>{
      localStorage.setItem('unwritten.quality.tier.v1',qualityName);
      const p=globalThis.WebGL2RenderingContext?.prototype;
      if (!p) return;
      const link=p.linkProgram;
      const c=window.__townRTX={frames:0,links:0,render:null};
      p.linkProgram=function(...a){c.links++;return Reflect.apply(link,this,a);};
      document.addEventListener('town-p1-render-profile',e=>{c.frames++;c.render=e.detail;});
    },quality);
    const t=Date.now();
    const res = await page.goto(entry.href,{waitUntil:'domcontentloaded',timeout:90000});
    assert.equal(res?.status(),200,'Official entry HTTP status');
    assert.equal(new URL(page.url()).origin,origin.origin,'Entry redirected outside the approved origin');
    await page.waitForFunction(
      ()=>document.querySelector('#town-entry')?.hidden || document.querySelector('#town-entry-continue')?.hidden===false || document.querySelector('#town-entry-error')?.hidden===false,
      undefined,{timeout:90000});
    if(await page.locator('#town-entry-continue').isVisible()) await page.locator('#town-entry-continue').click();
    await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden && window.__townRTX?.frames>1,undefined,{timeout:90000});
    const badge=(await page.locator('#town-release-status').textContent()).trim();
    assert.equal(badge,expectedBadge,'Browser did not validate same full build SHA as /healthz');
    const got=await page.evaluate(()=>{
      const c=document.querySelector('#scene canvas'),g=c?.getContext('webgl2'),d=g?.getExtension('WEBGL_debug_renderer_info');
      return {renderer:d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):null,parallel:!!g?.getExtension('KHR_parallel_shader_compile'),
        visible:!document.hidden,viewport:[innerWidth,innerHeight,devicePixelRatio],realPosition:document.querySelector('#position')?.textContent};
    });
    assert.match(got.renderer??'',/NVIDIA.*RTX\s*4060\b/i,'Not RTX 4060');
    assert.ok(got.visible,'Scheduled input while page hidden');
    print('arm-mounted',{...arm,...got,entryMs:Date.now()-t,badge,ws});
    const result=await page.evaluate(async ({position,globalLights})=>{
      const c=window.__townRTX;
      const [x,y,z]=position;
      const percentile=(xs,q)=>{const sorted=[...xs].sort((a,b)=>a-b);return Math.round(sorted[Math.min(sorted.length-1,Math.ceil(q*sorted.length)-1)]*100)/100;};
      const once=()=>new Promise(ok=>requestAnimationFrame(ok));
      const slice=async phase=>{
        const start=c.links,frames=c.frames,span=[],headings=[];
        let last=await once();
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          const from=c.links,prev=c.frames;
          document.dispatchEvent(new CustomEvent('town-p1-perf-control',{detail:{enabled:true,globalLights,
            camera:{position,target:[x+Math.sin(a)*40,y-2,z-Math.cos(a)*40]}
          }}));
          let seen=false;
          for(let j=0;j<4;j++){
            const t=await once();span.push(t-last);last=t;
            seen ||= c.frames>prev && c.render?.probe===true && c.render?.globalLights===globalLights;
          }
          if(!seen)throw Error('Unverified diagnostic treatment at '+phase+'/'+i);
          const r=c.render;
          headings.push({heading:i,links:c.links-from,draws:r.draws,tris:r.tris,renderCpuMs:r.renderCpuMs,gpuMs:r.gpuMs,
            externalExcluded:r.externalExcluded,externalLightCount:r.externalLightCount,canvas:r.canvas});
        }
        return {phase,links:c.links-start,renderFrames:c.frames-frames,gapMs:{p50:percentile(span,.5),p95:percentile(span,.95),max:Math.max(...span)},headings};
      };
      return [await slice('first-sweep'),await slice('repeat-sweep')];
    },{position,globalLights});
    assert.ok(ws.frames>0,'No real Presence frames; cannot treat as mounted like-for-like');
    const blocking=errors.filter(x=>!(x.class==='http'&&x.status===404&&x.path==='/favicon.ico') &&
      !(x.class==='console'&&x.path==='/favicon.ico' && /404/.test(x.message)));
    print('arm-result',{...arm,...got,result,ws,errors,blocking});
    assert.equal(blocking.length,0,'Errors other than expected favicon 404');
    return {arm,result,ws};
  }finally{
    try{await ctx?.close();}finally{await b.close();}
  }
}
(async()=>{
  const results=[];
  for(const [scene,pos] of Object.entries(scenes)){
    for(const [i,cull] of armOrder.entries())results.push(await run(scene,pos,cull,i+1));
  }
  print('completed',{sha,origin:origin.origin,arms:results.length,
    note:'Same-SHA renderer diagnostic, not a production change. Fixed camera and clean sessions, not a gameplay/visual/publish gate by itself.'});
})().catch(e=>{print('failed',{error:e.message});process.exitCode=1;});

