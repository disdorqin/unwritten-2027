'use strict';
// Append RAF stamp and visibility to the existing tracer's town-frame-profile row:
// {t:performance.now(), stamp:activeCallback?.stamp, phase, heading:d.ridge?.heading,
//  foot:d.ridge?.foot, hidden:document.hidden, frameMs:d.frameMs}.
// One entire normal-render stage at a time, strictly bounded by controls.
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
function verifyWindow(rows,{require360=false,minIntervals=30}={}){
  if(!Array.isArray(rows)||!rows.length)return {status:'HOLD',reason:'no visible live samples'};
  if(rows.some(r=>r.hidden!==false||!Number.isFinite(r.stamp)||!Number.isFinite(r.heading)))
    return {status:'HOLD',reason:'visibility, RAF lineage or actual rendered heading missing'};
  const canon=[];
  for(const r of rows){
    const prev=canon.at(-1);
    if(prev&&r.stamp<prev.stamp)return {status:'HOLD',reason:'non-monotonic RAF stamp'};
    if(prev&&r.stamp===prev.stamp){
      if(Math.abs(wrap(r.heading-prev.heading))>1e-5)return {status:'HOLD',reason:'multiple different headings in one RAF'};
      continue;
    }
    canon.push(r);
  }
  const d=[],bins=new Set();
  let net=0,dist=0,maxStep=0;
  canon.forEach((r,i)=>{
    const bin=Math.floor((((r.heading%(2*Math.PI))+2*Math.PI)%(2*Math.PI))*12/(2*Math.PI));
    bins.add(bin);
    if(!i)return;
    const a=canon[i-1],step=wrap(r.heading-a.heading);
    d.push(r.stamp-a.stamp);net+=step;dist+=Math.abs(step);maxStep=Math.max(maxStep,Math.abs(step));
  });
  const sorted=d.slice().sort((a,b)=>a-b),n=d.length;
  if(n<minIntervals)return {status:'HOLD',reason:'too few unique rendered intervals',n};
  const mean=d.reduce((a,b)=>a+b,0)/n,p95=sorted[Math.ceil(.95*n)-1],p99=sorted[Math.ceil(.99*n)-1],max=sorted.at(-1);
  const metrics={n,mean,p95,p99,max,over100:d.filter(v=>v>100).length};
  const full=Math.abs(net)>=2*Math.PI-.16&&bins.size===12&&maxStep<=Math.PI/3&&Math.abs(net)/Math.max(dist,1e-9)>=.9;
  const yaw={verified360:full,netRad:net,absoluteRad:dist,uniqueBins:bins.size,maxStepRad:maxStep};
  if(require360&&!full)return {status:'HOLD',reason:'ordinary yaw did not prove a complete unidirectional 360',metrics,yaw};
  return {status:mean<=16.7&&p95<=20&&p99<=33.3&&max<=100?'PASS':'FAIL',metrics,yaw};
}
module.exports={verifyWindow};
