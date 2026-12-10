// Browser ResourceTiming windows overlap: report elapsed union, never sum as startup time.
// Request through response end is not network-only; body delivery excludes TTFB.
export function startupWaterfall(rows,until){
  function coverage(intervals){let end=0,sum=0;for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])){sum+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}return sum}
  const groups={};
  for(const r of rows){
    if(!/^https?:/.test(r.name)||!(r.startTime<until)||!(r.responseEnd>r.startTime))continue;
    const path=new URL(r.name).pathname;
    const key=/\.glb$/i.test(path)?'glb':/\.s\.json$|\/collision\//i.test(path)?'collision':/\.(png|jpe?g|webp|ktx2)$/i.test(path)?'texture':/\.m?js$/i.test(path)?'script':'other';
    const g=groups[key]??={requests:0,complete:0,encodedCompleteBytes:0,opaqueOrEmpty:0,spans:[],bodies:[]};
    const end=Math.min(r.responseEnd,until);g.requests++;g.spans.push([r.startTime,end]);
    if(r.responseStart>=r.startTime&&r.responseStart<end)g.bodies.push([r.responseStart,end]);
    if(r.responseEnd<=until){g.complete++;if(r.encodedBodySize>0)g.encodedCompleteBytes+=r.encodedBodySize;else g.opaqueOrEmpty++}
  }
  return Object.fromEntries(Object.entries(groups).map(([k,{spans,bodies,...g}])=>[k,{...g,requestWallUnionMs:coverage(spans),responseBodyUnionMs:coverage(bodies)}]));
}
export function installStartupClock(){
  performance.setResourceTimingBufferSize(3000);
  function tick(){
    const s=window.__uw4Slice,cover=document.getElementById('loading-cover');
    if(!s||!cover||!cover.hidden||!s.sim?.pose.grounded||s.presence?.currentStatus!=='connected'){requestAnimationFrame(tick);return}
    const x=window.__uw4Perf?.summary();if(!(x?.draws>0&&x.world?.mounted>0)){requestAnimationFrame(tick);return}
    window.__f5FirstWorld={at:performance.now(),draws:x.draws,mounted:x.world.mounted,backend:x.backend,domain:s.presence.currentDomain,stages:s.containers.assetStageHistory};
  }requestAnimationFrame(tick)
}
