// Optional test-only capture. Use the host's actual samples, retain all >100ms
// ticks, and annotate overlap without subtracting diagnostic/harness time.
export function installCraterTimeline(minimumTailMs=100) {
 const w=window as any, rows:any[]=[], tasks:any[]=[], spans:any[]=[];
 const supported=typeof PerformanceObserver==='function'?PerformanceObserver.supportedEntryTypes:[];
 const kind=['long-animation-frame','longtask'].find(k=>supported.includes(k));
 let last:any,priorDriver:Record<string,number>|undefined,seen:any,app:any,overflow=0;
 const hooks:string[]=[],restore:(()=>void)[]=[],counts:Record<string,number>={};
 const hook=(obj:any,keys:string[])=>{if(!obj)return;for(const k of keys){
   const original=obj[k];if(typeof original!=='function')continue;const own=Object.getOwnPropertyDescriptor(obj,k);
   const wrapped=function(this:any,...args:any[]){counts[k]=(counts[k]??0)+1;return original.apply(this,args)};
   try{obj[k]=wrapped;if(obj[k]!==wrapped)continue;hooks.push(k);restore.push(()=>{if(obj[k]===wrapped){if(own)Object.defineProperty(obj,k,own);else delete obj[k];}});}catch{}
 }};
 const push=(a:any[],v:any)=>{if(a.length<512)a.push(v);else overflow++};
 const collect=(entries:PerformanceEntry[])=>{for(const e of entries as any[]){
   push(tasks,{t:e.startTime,end:e.startTime+e.duration,ms:e.duration,
    scripts:e.scripts?.slice(0,8).map((x:any)=>({ms:x.duration,source:x.sourceURL?.split('?')[0].split('/').pop(),fn:x.sourceFunctionName}))});
 }};
 const observer=kind?new PerformanceObserver(l=>collect(l.getEntries())):null;
 if(kind)observer!.observe({type:kind,buffered:true});
 const sample=()=>{const s=w.__uw4Slice,f=s?.sampler.latestFrame;if(!f||f===seen)return;
   seen=f;
   const driverCalls={...counts};
   if(f.frameMs>minimumTailMs)push(rows,{id:f.frame,phase:f.phase,t:f.t,from:last?.t??null,ms:f.frameMs,draws:f.draws,cpuUpdate:f.cpuUpdateMs,cpuRender:f.cpuRenderMs,
    domain:s.presence?.currentDomain,driverCalls,previous:last?{t:last.t,draws:last.draws,cpuUpdate:last.cpuUpdateMs,cpuRender:last.cpuRenderMs,driverCalls:priorDriver}:undefined});
   for(const k of hooks)counts[k]=0;last=f;priorDriver=driverCalls;};
 const bind=()=>{if(app)return;app=w.__uw4Slice?.host?.app;if(!app){requestAnimationFrame(bind);return;}const device=app.graphicsDevice;
   hook(device?.wgpu,['createShaderModule','createRenderPipeline','createRenderPipelineAsync']);
   hook(device?.wgpu?.queue,['writeBuffer','writeTexture','copyExternalImageToTexture']);
   hook(device?.gl,['bufferData','bufferSubData','texImage2D','texSubImage2D','generateMipmap','compileShader','linkProgram']);
   app.on('frameend',sample);};
 requestAnimationFrame(bind);
 const snapshot=()=>{if(observer)collect(observer.takeRecords());
   return {kind:kind??null,hooks,overflow,spans,tasks,rows:rows.map(r=>({...r,overlap:r.from===null?null:spans.filter(s=>s.t<r.t&&s.end>r.from).map(s=>s.label)}))};};
 w.__craterTimeline={span:(label:string,t:number)=>push(spans,{label,t,end:performance.now()}),snapshot,finish:()=>{
   const result=snapshot();observer?.disconnect();app?.off('frameend',sample);for(const fn of restore)fn();return result;
 }};
}
