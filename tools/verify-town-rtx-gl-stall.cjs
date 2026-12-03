#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const {verifyWindow}=require('./town-rtx-route-gate.cjs');
const liveRoute=process.env.TOWN_GL_LIVE_ROUTE==='1'?require('./verify-town-live-zones.cjs'):undefined;
const gpuUploadTrace=process.env.TOWN_GL_TAG_UPLOADS==='1'?require('./town-gpu-upload-trace.cjs'):undefined;
const [, , input, output='town-rtx-gl-stall.json', expected]=process.argv;
assert(/^[0-9a-f]{40}$/.test(expected??''),'supply the expected full built SHA');
const origin=new URL(input??'http://127.0.0.1:8787');
assert(origin.protocol==='http:'&&['127.0.0.1','localhost'].includes(origin.hostname),'loopback host only');
const cacheMode=process.env.TOWN_GL_CACHE;
const reenter=cacheMode==='normal-repeat';
const cache=reenter||cacheMode==='normal-fresh';
const steps=Number(process.env.TOWN_GL_STEPS??24);
assert(Number.isInteger(steps)&&steps>=4&&steps<=48);
const quality=process.env.TOWN_GL_QUALITY??'balanced';
const tagPrograms=process.env.TOWN_GL_TAG_PROGRAMS==='1';
const tagMainThread=process.env.TOWN_GL_TAG_MAIN_THREAD==='1';
const tagOwners=process.env.TOWN_GL_TAG_OWNERS==='1';
const entryMode=process.env.TOWN_GL_ENTRY_WARMUP;
const entryWarmup=entryMode==='1'||entryMode==='live'||entryMode==='settled'||entryMode==='parity';
const viewport={width:1280,height:720};
function install({quality,tagPrograms,tagMainThread}){
  localStorage.setItem('unwritten.quality.tier.v1',quality);
  Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined,configurable:true});
  const methods=['linkProgram','getProgramInfoLog','getProgramParameter','getActiveUniform','getActiveAttrib','getUniformLocation','bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D','compressedTexImage2D','compressedTexSubImage2D','texStorage2D','texStorage3D','compileShader'];
  const api=WebGL2RenderingContext.prototype,contexts=new WeakMap(),programs=new WeakMap();
  const shaderTags=new WeakMap(), programTags=new WeakMap();
  if(tagPrograms){
    const source=api.shaderSource, attach=api.attachShader;
    api.shaderSource=function(shader,code){
      if(typeof code==='string'){
        shaderTags.set(shader,{
          type:/^[\t ]*#define SHADER_TYPE[\t ]+([^\r\n]+)/m.exec(code)?.[1]?.trim()??'unknown',
          name:/^[\t ]*#define SHADER_NAME[\t ]+([^\r\n]*)/m.exec(code)?.[1]?.trim().slice(0,90)??'',
          points:Number(/uniform\s+PointLight\s+pointLights\s*\[\s*(\d+)\s*\]/.exec(code)?.[1]??0),
          instanced:/^\s*#define USE_INSTANCING\b/m.test(code),
          chars:code.length
        });
      }
      return Reflect.apply(source,this,[shader,code]);
    };
    api.attachShader=function(program,shader){
      const tag=shaderTags.get(shader);
      if(tag){
        const set=programTags.get(program)??[];
        if(!programTags.has(program))programTags.set(program,set);
        if(set.length<2)set.push(tag);
      }
      return Reflect.apply(attach,this,[program,shader]);
    };
  }
  let contextCount=0,programCount=0,phase='entry',dropped=0; const headings=[];
  const calls=[],renders=[],raf=[];
  let warmup=null, craterPrewarm=null, audioPrime=null,eastStreets=null;
  const slowOwners=[],warmBudgets=[];
  const longAnimationFrames=[];
  if(tagMainThread&&PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
    new PerformanceObserver(list=>{
      for(const e of list.getEntries()){
        if(longAnimationFrames.length>=256)break;
        longAnimationFrames.push({t:e.startTime,duration:e.duration,blocking:e.blockingDuration,
          render:e.renderStart,layout:e.styleAndLayoutStart,uiEvent:e.firstUIEventTimestamp,
          scripts:e.scripts?.slice(0,8).map(x=>({url:x.sourceURL,fn:x.sourceFunctionName,
            ms:x.duration,layoutMs:x.forcedStyleAndLayoutDuration,invoker:x.invokerType}))??[]});
      }
    }).observe({type:'long-animation-frame',buffered:true});
  }

  document.addEventListener('town-crater-warm-budget',e=>{
    if(warmBudgets.length<2048)warmBudgets.push({phase,...e.detail});
  });
  document.addEventListener('town-slow-draw-owner',e=>{if(slowOwners.length<256)slowOwners.push({...e.detail,phase});});
  const collisionIndexes=[],cpuStages=[];
  document.addEventListener('town-cpu-stage-trace',({detail})=>{
    if(cpuStages.length<1024)cpuStages.push({phase,...detail});
  });
  document.addEventListener('town-collision-index-profile',({detail})=>{
    if(collisionIndexes.length<256)collisionIndexes.push({phase,...detail});
  });
  window.addEventListener('town-entry-east-streets',({detail})=>{eastStreets=detail;});
  window.addEventListener('town-entry-audio-prime',({detail})=>{audioPrime=detail;});
  window.addEventListener('town-entry-target-crater-report',({detail})=>{craterPrewarm=detail;});
  window.addEventListener('town-entry-warmup-report',({detail})=>{warmup=detail;});
  let callbackSeq=0, activeCallback=null;
  const nativeRaf=window.requestAnimationFrame;
  window.requestAnimationFrame=function(cb){return Reflect.apply(nativeRaf,this,[function(t){
    const previous=activeCallback;
    activeCallback={id:++callbackSeq,stamp:t,startedAt:performance.now()};
    try{return Reflect.apply(cb,this,[t]);}finally{activeCallback=previous;}
  }]);};
  function id(map,key,next){if(!key||typeof key!=='object')return null; if(!map.has(key))map.set(key,next());return map.get(key);}
  for(const name of methods){
    const original=api[name]; if(typeof original!=='function')continue;
    Object.defineProperty(api,name,{configurable:true,writable:true,value:function(...args){
      const start=performance.now();
      try{return Reflect.apply(original,this,args);}
      finally{
        const end=performance.now();
        if(calls.length>=100000){dropped++;}
        else{
          const pid=/Program|Uniform|Attrib/.test(name)?id(programs,args[0],()=>++programCount):null;
          let bytes=null;
          if(name==='bufferData'||name==='bufferSubData'){
            const v=args[name==='bufferData'?1:2];
            if(typeof v==='number')bytes=v;
            else if(v?.byteLength!==undefined){
              const divisor=v.BYTES_PER_ELEMENT??1,offset=args[3]??0,len=args[4]??0;
              bytes=Math.max(0,len>0?len*divisor:v.byteLength-offset*divisor);
            }
          }
          calls.push({name,start,end,phase,pid,bytes,callbackId:activeCallback?.id??null,param:name==='getProgramParameter'?args[1]:null,
            ctx:id(contexts,this,()=>++contextCount),town:this.canvas?.matches?.('#scene canvas')??false,
            tags:tagPrograms&&name==='getProgramInfoLog'?programTags.get(args[0]):undefined});
        }
      }
    }});
  }
  document.addEventListener('town-p1-render-profile',({detail:d})=>{
    const end=performance.now();
    renders.push({phase,end,callback:activeCallback,estimatedStart:end-d.renderCpuMs,renderCpuMs:d.renderCpuMs,
      gpuMs:d.gpuMs,draws:d.draws,tris:d.tris,programs:d.programs,countedPrograms:d.countedPrograms,globalLights:d.globalLights,externalExcluded:d.externalExcluded});
  });
  document.addEventListener('town-frame-profile',({detail:d})=>{
    headings.push({t:performance.now(),stamp:activeCallback?.stamp,phase,heading:d.ridge?.heading,foot:d.ridge?.foot,hidden:document.hidden,frameMs:d.frameMs,detailMs:d.detailMs,weatherMs:d.weatherMs,movementMs:d.movementMs});
    if(headings.length>4096)headings.shift();
  },true);
  function sample(t){
    if(raf.length<20000)raf.push({t,cb:performance.now(),phase});
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
  window.__townGLStall={mark(s){phase=s;return performance.now();},ready(){return renders.length>0;},
    snapshot(){return {calls,renders,raf,dropped,headings,programCount,contextCount,warmup,craterPrewarm,audioPrime,eastStreets,collisionIndexes,cpuStages,slowOwners,warmBudgets,longAnimationFrames};}};
}
function analyze(cap){
  // The profile records its CPU end just before dispatch, but first-frame breakdown
  // can introduce lag. Window is an estimate, not an exact renderer entry stamp.
  // Work outside these monotonic intervals stays in the raw ledger, not the next rAF bucket.
  const callbacks=new Map();
  for(const c of cap.calls){if(c.callbackId==null||!c.town)continue; const g=callbacks.get(c.callbackId)??{}; if(!callbacks.has(c.callbackId))callbacks.set(c.callbackId,g);
    const t=g[c.name]??={count:0,ms:0}; t.count++;t.ms+=c.end-c.start;}
  let j=0;
  for(const row of cap.renders){
    row.callbackGl=callbacks.get(row.callback?.id)??{};
    row.gl={}; row.links=[]; row.slowPrograms=[];
    while(j<cap.calls.length && cap.calls[j].start<=row.end){
      const c=cap.calls[j++];
      if(c.start<row.estimatedStart||c.end>row.end||!c.town)continue;
      const t=row.gl[c.name]??={count:0,ms:0,maxMs:0,bytes:0};
      const ms=c.end-c.start;
      t.count++; t.ms+=ms; t.maxMs=Math.max(t.maxMs,ms); t.bytes+=c.bytes??0;
      if(c.name==='linkProgram')row.links.push(c.pid);
      if(c.pid!=null&&ms>=5)row.slowPrograms.push({pid:c.pid,name:c.name,ms,param:c.param});
    }
  }
  // RAF callbacks do not by themselves establish which render blocked it. Join only
  // interval membership by monotonic performance.now timestamps; preserve raw clocks.
  let k=0;
  for(let i=1;i<cap.raf.length;i++){
    const a=cap.raf[i-1], b=cap.raf[i];
    while(k<cap.renders.length&&cap.renders[k].end<=a.cb)k++;
    b.followingPreviousRafRenders=[];
    for(let m=k;m<cap.renders.length&&cap.renders[m].end<=b.cb;m++)b.followingPreviousRafRenders.push(m);
  }
  const livePhases=[...new Set(cap.renders.map(x=>x.phase).filter(x=>x.startsWith('liveRoute/')))];
  return ['entry','still','firstTurn','repeatTurn',...livePhases].map(phase=>{
    const watched=cap.renders.filter(x=>x.phase===phase);
    const all=cap.calls.filter(x=>x.phase===phase&&x.town);
    const sums={};
    for(const x of all){const t=sums[x.name]??={n:0,ms:0,maxMs:0};const dt=x.end-x.start;t.n++;t.ms+=dt;t.maxMs=Math.max(t.maxMs,dt);}
    const groups=new Map();
    for(const x of all){
      if(x.name!=='getProgramInfoLog'||!x.tags?.length)continue;
      const tag=[...x.tags].sort((a,b)=>b.points-a.points||b.chars-a.chars)[0];
      const key=[tag.type,tag.name,tag.points,tag.instanced?'instances':'direct'].join('|');
      const g=groups.get(key)??{key,n:0,totalMs:0,maxMs:0};
      g.n++;g.totalMs+=x.end-x.start;g.maxMs=Math.max(g.maxMs,x.end-x.start);groups.set(key,g);
    }
    return {phase,frames:watched.length,method:sums,programFamilies:[...groups.values()].sort((a,b)=>b.totalMs-a.totalMs).slice(0,16),slowFrames:watched.sort((a,b)=>b.renderCpuMs-a.renderCpuMs).slice(0,10)};
  });
}
async function main(){
  const {chromium}=require('playwright');
  const health=await fetch(new URL('/healthz',origin),{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(health.status,200);
  assert.equal((await health.text()).trim(),'town-preview '+expected);
  const args=['--use-gl=angle','--use-angle=d3d11'];
  if(!cache)args.push('--disable-gpu-shader-disk-cache','--disable-gpu-program-cache');
  const shared=cache?fs.mkdtempSync(path.join(os.tmpdir(),'town-gl-cache-')):undefined;
  const result={origin:origin.origin,sha:expected,mode:reenter?'fresh isolated profile then restart with same browser profile':cache?'fresh normal browser cache':'forced-cold',args,viewport,quality,steps,arms:[]};
  try{
    for(const label of reenter?['normal-unprimed','normal-revisit']:cache?['normal-unprimed']:['forced-cold']){
      const ctx=await chromium.launchPersistentContext(shared??'',{headless:process.env.TOWN_GL_HEADED!=='1',
        executablePath:process.env.CHROMIUM_PATH||undefined,args,viewport,deviceScaleFactor:1,locale:'zh-CN'});
      const arm={label,errors:[]};result.arms.push(arm);
      try {
        const page=ctx.pages()[0]??await ctx.newPage();
        page.on('pageerror',e=>arm.errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error')arm.errors.push(m.text());});
        if(liveRoute)await page.addInitScript(liveRoute.installLiveRoute);
        if(gpuUploadTrace)await page.addInitScript(gpuUploadTrace.installTownGPUUploadTrace,{});
        await page.addInitScript(install,{quality,tagPrograms,tagMainThread});
        const target=new URL('/town-blockout.html?profile&pPerfMeasure',origin);
        if(entryWarmup)target.searchParams.set('pEntryTurnWarmup',entryMode);
        if(['day','night'].includes(process.env.TOWN_GL_LIGHT_CLOCK))target.searchParams.set('pAuditLightClock',process.env.TOWN_GL_LIGHT_CLOCK);
        if(process.env.TOWN_GL_COUNTED_LIGHTS==='1')target.searchParams.set('pCountedPoints','1');
        if(process.env.TOWN_GL_COUNTED_CRATER==='1')target.searchParams.set('pCountedCrater','1');
        if(process.env.TOWN_GL_EAST_STREETS==='1')target.searchParams.set('pEastExtensionEntry','1');
        if(process.env.TOWN_GL_EAST_LANDMARK==='1')target.searchParams.set('pEastLandmarkEntry','1');
        if(liveRoute){target.searchParams.set('profileCollisionIndex','1');target.searchParams.set('pStageTimeTrace','1');}
        if(process.env.TOWN_GL_AUDIO_PRIME==='1')target.searchParams.set('pAudioDriverWarm','1');
        if(process.env.TOWN_GL_COUNTED_LANTERN==='1')target.searchParams.set('pCountedLantern','1');
        if(process.env.TOWN_GL_COUNTED_TERRAIN==='1')target.searchParams.set('pCountedTerrain','1');
        if(process.env.TOWN_GL_COUNTED_WIDE==='1')target.searchParams.set('pCountedWideLights','1');
        if(process.env.TOWN_GL_CRATER_PALETTE_SLICED==='1')target.searchParams.set('pCraterPaletteSliced','1');
        if(process.env.TOWN_GL_CRATER_SHARED_BUDGET==='1')target.searchParams.set('pCraterSharedWarmBudget','1');
        if(tagOwners||gpuUploadTrace)target.searchParams.set('pDrawOwners','1');
        if(['1','wide'].includes(process.env.TOWN_GL_TARGET_CRATER_SHADERS))target.searchParams.set('pTargetCraterShaders',process.env.TOWN_GL_TARGET_CRATER_SHADERS);
        await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:120000});
        await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden||!document.querySelector('#town-entry-continue')?.hidden||!document.querySelector('#town-entry-error')?.hidden,null,{timeout:120000});
        if(await page.locator('#town-entry-error').isVisible())throw Error(await page.locator('#town-entry-error').innerText());
        if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
        await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden&&window.__townGLStall?.ready(),null,{timeout:120000});
        arm.badge=(await page.locator('#town-release-status').textContent()).trim();
        const short=expected.slice(0,8);
        assert.equal(arm.badge,'客户端 '+short+' · 服务器 '+short+' · 版本一致');
        arm.renderer=await page.evaluate(()=>{
          const gl=document.querySelector('#scene canvas')?.getContext('webgl2');
          const ext=gl?.getExtension('WEBGL_debug_renderer_info');
          return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
        });
        assert.match(arm.renderer??'',/NVIDIA.*RTX\s*4060\b/i,'physical RTX 4060 required');
        arm.controlAt=await page.evaluate(()=>performance.now());
        arm.positionBefore=await page.locator('#position').textContent();
        const raf=async n=>page.evaluate(n=>new Promise(done=>{function x(){if(--n<=0)done();else requestAnimationFrame(x)}requestAnimationFrame(x)}),n);
        const mark=async name=>page.evaluate(name=>{window.__townGPUUploadTrace?.mark(name);return window.__townGLStall.mark(name);},name);
        async function drag(){
          const stepX=2*Math.PI/.003/steps;
          const group=Math.max(1,Math.min(6,Math.floor((viewport.width-400)/stepX)));
          for(let i=0;i<steps;){
            await page.mouse.move(360,380);await page.mouse.down();
            try{for(let n=1;n<=group&&i<steps;n++,i++){await page.mouse.move(360+n*stepX,380);await raf(4);}}
            finally{await page.mouse.up();}
          }
        }
        if(liveRoute)arm.liveRoute=await liveRoute.runLiveRoute({
          page,mark,clock:process.env.TOWN_NIGHT_SCHEDULE?'loopback-day-fixture':'unchanged',
        });
        else{
          arm.marks={still:await mark('still')};await raf(12);
          arm.marks.firstTurn=await mark('firstTurn');await drag();
          arm.marks.repeatTurn=await mark('repeatTurn');await drag();await raf(2);
        }
        arm.positionAfter=await page.locator('#position').textContent();
        arm.raw=await page.evaluate(()=>window.__townGLStall.snapshot());
        arm.summary=analyze(arm.raw);
        if(gpuUploadTrace){
          arm.gpuUploads=await page.evaluate(()=>window.__townGPUUploadTrace?.snapshot());
          arm.gpuUploadSummary=gpuUploadTrace.summarizeTownGPUUploadTrace(arm.gpuUploads);
          arm.gpuUploadOwners=gpuUploadTrace.identifyTownGPUUploadOwners(arm.gpuUploads);
        }
        arm.turnGates=['firstTurn','repeatTurn'].map(phase=>({phase,...verifyWindow(arm.raw.headings.filter(x=>x.phase===phase),{require360:true})}));
        arm.entryWarmup=arm.raw.warmup;
        arm.craterPrewarm=arm.raw.craterPrewarm;
        arm.audioPrime=arm.raw.audioPrime;
        arm.eastStreets=arm.raw.eastStreets;
        arm.routeOwners=(arm.raw.slowOwners??[]).filter(o=>!o.duringEntry&&o.phase.startsWith('liveRoute/')).sort((a,b)=>b.ms-a.ms).slice(0,20);

        const physicalHeadings=arm.raw.headings.filter(h=>h.phase==='firstTurn'&&Number.isFinite(h.heading));
        arm.firstTurnHeading=physicalHeadings.length?{atStart:physicalHeadings[0].heading,atEnd:physicalHeadings.at(-1).heading,samples:physicalHeadings.length}:null;
        arm.slowOwners=(arm.raw.slowOwners??[]).filter(o=>!o.duringEntry&&o.phase==='firstTurn').sort((a,b)=>b.ms-a.ms).slice(0,30);
        if(process.env.TOWN_GL_COUNTED_LIGHTS==='1')assert.ok(arm.raw.renders.some(r=>r.countedPrograms>0),'counted-light program never ran');
        if(entryWarmup)assert.ok(arm.entryWarmup,'requested entry treatment did not run');
        arm.postEntryFrames=['firstTurn','repeatTurn'].map(phase=>{
          const gaps=arm.raw.raf.slice(1).map((row,i)=>({row,previous:arm.raw.raf[i]}))
            .filter(({row,previous})=>row.phase===phase&&previous.phase===phase)
            .map(({row,previous})=>row.t-previous.t).filter(Number.isFinite).sort((a,b)=>a-b);
          return {phase,n:gaps.length,mean:gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:null,p95:gaps[Math.ceil(gaps.length*.95)-1],p99:gaps[Math.ceil(gaps.length*.99)-1],max:gaps.at(-1)};
        });
        assert(arm.raw.renders.length&&(liveRoute||arm.summary[2].frames),'no town render data');
        assert(!arm.raw.dropped,'call ledger capped; rerun with fewer steps');
      }catch(err){arm.failure=String(err.stack??err);throw err;}
      finally{await ctx.close();}
    }
  }finally{
    fs.writeFileSync(output,JSON.stringify(result),{flag:'wx'});
    if(shared)fs.rmSync(shared,{recursive:true,force:true});
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={install,analyze};
