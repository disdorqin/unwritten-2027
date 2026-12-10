// Attach to an existing isolated Playwright page BEFORE navigation. Does not launch a browser.
// deliver(row) must mirror JSONL checkpoints outside the disposable executor (e.g. the coordinator's evidence sink).
// Capture slow off/on separately. Low-latency control already has a fixed receipt; do not rerun it.
export async function attachSlowWestLedger(page,{sha,bundleSha,arm,deliver}){
 if(!/^[0-9a-f]{40}$/.test(sha)||!/^[0-9a-f]{64}$/.test(bundleSha)||!['off','on'].includes(arm)||typeof deliver!=='function')throw Error('fixed commit, bundle, arm, and external receipt sink required');
 let serial=Promise.resolve(),seq=0;
 await page.exposeBinding('__f5Send',({frame},row)=>{if(frame!==page.mainFrame())return;const record={sha,bundleSha,arm,seq:++seq,...row};serial=serial.then(()=>deliver(record));return serial});
 await page.addInitScript(installWestLedger);
 return async label=>{await page.evaluate(label=>window.__f5WestLedger.finish(label),label);await serial};
}
export function installWestLedger(){
 if(window!==window.top)return;
 let ticks=[],last,started=0,taken=0,cancelled=0,done=false,attached=false,pending=[],active=0;
 const send=(event,s,extra={})=>{const pose=s?.sim?.pose,t=s?.loader?.westTimings??[];const world=window.__uw4Perf?.summary?.();
  const row={event,timeOrigin:performance.timeOrigin,at:performance.now(),attached,started,taken,cancelled,active,
   timings:t.map(x=>({path:new URL(x.name).pathname,request:x.requestStart,headers:x.responseStart,transfer:x.transferSize,ttfb:x.responseStart-x.requestStart})),
   domain:s?.presence?.currentDomain,grounded:pose?.grounded,e:pose?.east,n:pose?.north,h:pose?.height,cover:!!document.querySelector('#loading-cover')&&!document.querySelector('#loading-cover').hidden,
   draws:world?.draws,mounted:world?.world?.mounted,intervals:ticks.slice(),...extra};
  const p=window.__f5Send(row);pending.push(p);p.catch(()=>{});return p};
 const bind=s=>{const owner=s?.loader?.sReadAhead;if(!owner||attached)return;attached=true;
  const begin=owner.begin,take=owner.take;
  owner.begin=function(key,signal,read){return begin.call(this,key,signal,async sig=>{
    started++;active++;const aborted=()=>{cancelled++;send('read-aborted',s)};sig.addEventListener('abort',aborted,{once:true});
    try{const promise=read(sig);send('read-started',s);return await promise}
    finally{active--;sig.removeEventListener('abort',aborted)}
  })};
  owner.take=function(...args){const result=take.apply(this,args);if(result){taken++;send('verified-consumer-took-read',s)}return result};
  send('instrumented',s);
 };
 function loop(now){if(done)return;if(last!==undefined){ticks.push([last,now]);if(ticks.length>40)ticks.shift()}last=now;const s=window.__uw4Slice;
  bind(s);if(s&&!loop.ready&&s.presence?.currentDomain==='west'&&s.sim?.pose?.grounded&&document.querySelector('#loading-cover')?.hidden){
   const w=window.__uw4Perf?.summary?.();if(w?.draws>0&&w?.world?.mounted>0){loop.ready=true;send('west-visible-grounded',s)}}
  if(started&&ticks.length&&active===0&&!loop.after){loop.after=true;let n=0;const post=()=>{if(done)return;if(++n<8)requestAnimationFrame(post);else send('first-read-post-window',s)};requestAnimationFrame(post)}
  requestAnimationFrame(loop)}
 window.__f5WestLedger={async finish(label){done=true;send('arm-ended',window.__uw4Slice,{label});await Promise.all(pending)}};
 // The fixed host assigns this diagnostic just before starting its stream loop.
 // No properties of game state are replaced; the setter immediately restores a normal writable property.
 if(!Object.getOwnPropertyDescriptor(window,'__uw4Slice'))Object.defineProperty(window,'__uw4Slice',{configurable:true,set(value){Object.defineProperty(window,'__uw4Slice',{configurable:true,writable:true,enumerable:true,value});bind(value)}});
 requestAnimationFrame(loop);
}
