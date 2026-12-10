// Install within page.evaluate; dependencies must stay browser-native. Use only
// on a diagnostic run (do not compare instrumented FPS to uninstrumented FPS).
export function observeCraterMainThread(){
  const supported=new Set(typeof PerformanceObserver==='function'?PerformanceObserver.supportedEntryTypes:[]);
  const rows=[],observers=[];
  const collect=entries=>{for(const e of entries){
    rows.push({kind:e.entryType,start:e.startTime,end:e.startTime+e.duration,layout:e.styleAndLayoutStart||null,render:e.renderStart||null,scripts:(e.scripts??[]).map(s=>({
      name:s.sourceFunctionName||s.invoker||'anonymous',start:s.startTime,end:s.startTime+s.duration,
      file:s.sourceURL?new URL(s.sourceURL,location.href).pathname.split('/').pop():null
    }))});
  }};
  for(const type of ['longtask','long-animation-frame']){
    if(!supported.has(type))continue;
    const o=new PerformanceObserver(events=>collect(events.getEntries()));
    o.observe({entryTypes:[type]});observers.push(o);
  }
  window.__q2MainThread={finish(frames){
    for(const o of observers){collect(o.takeRecords());o.disconnect()}
    // Keep independent signals separate; overlapping LoAFs, long tasks,
    // script time and synchronous driver calls must not be added together.
    return {origin:typeof performance==='undefined'?null:performance.timeOrigin,supported:[...supported].filter(t=>['longtask','long-animation-frame'].includes(t)),
      frames:frames.map(({from,to})=>({from,to,overlaps:rows.filter(r=>Math.min(to,r.end)>Math.max(from,r.start))
        .map(r=>({kind:r.kind,renderStart:r.render,styleAndLayoutStart:r.layout,ms:Math.min(to,r.end)-Math.max(from,r.start),scripts:r.scripts.flatMap(s=>{
          const ms=Math.min(to,s.end)-Math.max(from,s.start);return ms>0?[{file:s.file,name:s.name,ms}]:[];
        })}))}))};
  }};
}
