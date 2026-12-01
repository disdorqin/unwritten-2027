import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {summarizeSamples} from './voxel-tavern/town-blockout/engine-perf/metrics/frame-sampler.ts';

export async function productionTurnProfile(origin, out) {
  const hardware = process.env.ZA22_HARDWARE === '1';
  const arms = (process.env.P_TURN_ARMS ?? 'baseline').split(',');
  const steps = Number(process.env.P_TURN_STEPS ?? 36);
  const cold = process.env.P_TURN_WARM !== '1';
  const trace = process.env.P_TURN_TRACE === '1';
  const report = {entry:'/town-blockout.html', viewport:{width:1280,height:720}, dpr:1, three:process.env.P_TURN_THREE, persistent:process.env.P_TURN_PERSISTENT==='1', quality:'smooth', hardware, cold, steps, arms:[]};
  assert.ok(Number.isInteger(steps) && steps >= 4 && steps <= 120);
  const probeRoot = './tools/voxel-tavern/town-blockout/engine-perf/adapters';
  const {outputFiles:[probe]} = await build({stdin:{resolveDir:process.cwd(),contents:`
    import {WebGLProbe} from '${probeRoot}/webgl-probe.ts';
    import {ShaderDigest} from '${probeRoot}/shader-digest.ts';
    Object.defineProperty(Element.prototype, 'requestPointerLock', {value:undefined});
    localStorage.setItem('unwritten.quality.tier.v1','smooth');
    const p = WebGLProbe.install(WebGL2RenderingContext.prototype);
    const d = ShaderDigest.install(WebGL2RenderingContext.prototype);
    const rows = [], longTasks = [], refresh=[];
    document.addEventListener('town-p-proxy-refresh', ({detail})=>refresh.push(detail));
    new PerformanceObserver(list => longTasks.push(...list.getEntries().map(({startTime,duration})=>({startTime,duration})))).observe({entryTypes:['longtask']});
    let latest, last;
    document.addEventListener('town-p1-render-profile', ({detail})=>{
      const {draws,tris,renderCpuMs,gpuMs,excludedLights,paddedLights,consideredLights,geometries,textures,pendingCells,pendingIndices,pendingProps,programs} = detail;
      latest={draws,tris,renderCpuMs,gpuMs,excludedLights,paddedLights,consideredLights,geometries,textures,pendingCells,pendingIndices,pendingProps,programs};
    });
    document.addEventListener('town-frame-profile', ({detail})=>{
      if(latest) Object.assign(latest,{detailMs:detail.detailMs,weatherMs:detail.weatherMs,cameraY:detail.cameraY,east:detail.actualFoot?.east,north:detail.actualFoot?.north});
    },true);
    function frame(t){
      rows.push({at:t,gapMs:last===undefined?null:t-last,render:latest, ...p.read(),...(p.read().shaderCompiles?{shaders:d.read().variants}:null)});
      latest=undefined; last=t; p.beginFrame(); d.reset(); requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.__turnCapture={rows,longTasks,refresh};
  `},bundle:true,write:false,format:'iife',platform:'browser'});
  for(const mode of arms){
    assert.ok(['baseline','stable','legacy-refresh'].includes(mode));
    const args=hardware?['--use-gl=angle','--use-angle=d3d11']:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'];
    if(cold) args.push('--disable-gpu-shader-disk-cache','--disable-gpu-program-cache');
    const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args});
    const arm={mode,browser:browser.version(),errors:[],presenceFrames:0};
    report.arms.push(arm);
    try{
      const ctx=await browser.newContext({viewport:report.viewport,deviceScaleFactor:1,locale:'zh-CN'});
      const page=await ctx.newPage();
      await page.addInitScript({content:probe.text});
      page.on('pageerror',e=>arm.errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')arm.errors.push(m.text()+' '+m.location().url);});
      page.on('response',r=>{if(r.status()>=400)arm.errors.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
      page.on('websocket',ws=>{if(new URL(ws.url()).pathname.startsWith('/presence'))ws.on('framereceived',({payload})=>{
        arm.presenceFrames++;
        if(typeof payload==='string'){try{const m=JSON.parse(payload);if(m.type==='join'&&m.self)arm.join={persistent:m.persistentGuest===true,domain:m.worldDomain};}catch{}}
      });});
      const start=Date.now();
      await page.goto(new URL('/town-blockout.html?profile&pPerfMeasure&pProxyRefreshReview'+(mode==='stable'?'&pStablePointLights':mode==='legacy-refresh'?'&pLegacyProxyRefresh':''),origin).href,{timeout:120000,waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden||!document.querySelector('#town-entry-continue')?.hidden||!document.querySelector('#town-entry-error')?.hidden,{},{timeout:120000});
      assert.ok(await page.locator('#town-entry-error').evaluate(e=>e.hidden),'Entry failed');
      if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
      await page.waitForFunction(()=>window.__turnCapture.rows.some(r=>r.render),{},{timeout:90000});
      arm.entryMs=Date.now()-start;
      arm.gpu=await page.evaluate(()=>{
        const gl=document.querySelector('#scene canvas').getContext('webgl2'), ext=gl.getExtension('WEBGL_debug_renderer_info');
        return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
      });
      await page.locator('#town-panel-toggle').click();
      await page.locator('#jump').selectOption({label:'陨石坑口'});
      if (await page.locator('#town-settings').evaluate(e=>e.open)) await page.locator('#town-settings-close').click();
      await page.waitForFunction(()=>/东\s*2(?:\.\d+)?\s*m\s*·\s*北\s*159(?:\.\d+)?\s*m/.test(document.querySelector('#position')?.textContent??''),{},{timeout:45000});
      arm.pose=await page.locator('#position').textContent();
      const cdp=trace?await ctx.newCDPSession(page):null;
      if(cdp){await cdp.send('Profiler.enable');await cdp.send('Profiler.start');}
      arm.samples=await page.evaluate(async (steps)=>{
        const cap=window.__turnCapture, start=cap.rows.length, marks=[];
        // Use the production render-only camera hook at the real rim.
        // Do not modify authoritative player pose or bypass area gates.
        const initial=cap.rows.findLast(r=>r.render);
        const liveY=initial?.render.cameraY;
        const height=Number(document.querySelector('#position')?.textContent?.match(/高\s*(-?[\d.]+)/)?.[1]);
        const position=[2,Number.isFinite(liveY)?liveY:Number.isFinite(height)?height+1.65:18,-159];
        function turn(i){
          const a=i*2*Math.PI/steps;
          document.dispatchEvent(new CustomEvent('town-p1-perf-control',{detail:{enabled:true,camera:{position,target:[2+Math.sin(a)*50,position[1]-5,-159+Math.cos(a)*50]}}}));
        }
        const raf=()=>new Promise(done=>requestAnimationFrame(done));
        turn(0);
        marks.push(['still',cap.rows.length]); for(let i=0;i<12;i++)await raf();
        for(const phase of ['firstTurn','repeatTurn']){
          marks.push([phase,cap.rows.length]);
          for(let i=1;i<=steps;i++){turn(i);for(let hold=0;hold<4;hold++)await raf();}
        }
        marks.push(['end',cap.rows.length]);
        document.dispatchEvent(new CustomEvent('town-p1-perf-control',{detail:{enabled:true}}));
        return {position,initial, marks:marks.map(([k,i])=>[k,i-start]), rows:cap.rows.slice(start), startup:cap.rows.slice(0,start),longTasks:cap.longTasks};
      },steps);
      if(cdp){
        const {profile}=await cdp.send('Profiler.stop');
        await writeFile(join(out,'cpu-'+report.arms.length+'.json'),JSON.stringify(profile));
        await cdp.detach();
      }
      for(let i=0;i<arm.samples.marks.length-1;i++){
        const [phase,start]=arm.samples.marks[i], [,end]=arm.samples.marks[i+1];
        const frames=arm.samples.rows.slice(start,end).filter(r=>r.render);
        arm[phase]={frames:frames.length,gap:summarizeSamples(frames.map(r=>({atMs:r.at,frameMs:r.gapMs,counters:{draws:r.render.draws,triangles:r.render.tris,gpuMs:r.render.gpuMs,cpuStages:{render:r.render.renderCpuMs,details:r.render.detailMs,weather:r.render.weatherMs},uploadBytes:r.bufferBytes}}))),
          compiles:frames.reduce((sum,r)=>sum+r.shaderCompiles,0),
          uploadedBytes:frames.reduce((sum,r)=>sum+r.bufferBytes,0)};
      }
      await page.screenshot({path:join(out,`rim-${report.arms.length}.png`),timeout:30000});
      arm.proxyRefresh=await page.evaluate(()=>window.__turnCapture.refresh);
      assert.ok(arm.presenceFrames>0,'No real Presence frames');
      if(report.persistent)assert.equal(arm.join?.persistent,true,'No persistent guest acceptance');
    }catch(e){arm.failure=String(e.stack??e);throw e;}
    finally{
      await browser.close();
      await writeFile(join(out,'turn-profile.json'),JSON.stringify(report,null,2));
      const {samples, ...summary}=arm;
      console.log(JSON.stringify(summary));
    }
  }
}
