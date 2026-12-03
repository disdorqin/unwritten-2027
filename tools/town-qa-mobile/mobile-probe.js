/* tools/verify-town-physical-android.js
  Injection for isolated preview only: Android Chrome remote DevTools console or
  owner-installed diagnostic bookmark, after opening /town-blockout.html?profile
  and before pressing Continue. Pre-entry loading measurement requires installing
  the observer while Continue is still visible. No browser/game controls simulated.
*/
(()=>{
  'use strict';
  const labels=['spawn-live','cold-turn','new-area-walk','new-area-turn','moving-jump','hot-return'];
  const NS='__townPhysicalAndroidQA';
  if(window[NS])throw Error('QA already installed; use a fresh session');
  const tabs=[],runs={},entry={observerInstalledAt:performance.now(),continueAt:null,firstWorldFrameAt:null,
    firstTrustedGameInputAt:null,firstObservedMovementAt:null,excluded:[]};
  const held=new Set();
  let rafId=0,hiddenCount=0,blurCount=0;
  const RAF_CAP=20000;
  let current=null,last=null,previousAnchor=null,closed=false;
  const ua=navigator.userAgent;
  const env={ua,androidUA:/Android/i.test(ua),chromeUA:/Chrome\//.test(ua),webdriver:navigator.webdriver,
    touch:navigator.maxTouchPoints,view:[innerWidth,innerHeight,devicePixelRatio],profile:new URLSearchParams(location.search).has('profile'),
    startedUtc:new Date().toISOString()};
  const fmt=v=>Number.isFinite(v)?Number(v.toFixed(3)):null;
  function stats(values){
    if(values.length<2)return null;
    const dt=values.slice(1).map((v,i)=>v-values[i]);
    if(dt.some(t=>!Number.isFinite(t)||t<=0))return null;
    const sort=dt.slice().sort((a,b)=>a-b),q=p=>sort[Math.ceil(p*sort.length)-1];
    const mean=dt.reduce((r,v)=>r+v,0)/dt.length;
    return {intervals:dt.length,meanMs:fmt(mean),fps:fmt(1000/mean),p95Ms:fmt(q(.95)),p99Ms:fmt(q(.99)),
      maxMs:fmt(sort.at(-1)),over50:dt.filter(x=>x>50).length,over100:dt.filter(x=>x>100).length,
      reaches30:mean<=1000/30};
  }
  const foot=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)?p.slice():null;
  const diff=(a,b)=>a&&b?Math.hypot(b[0]-a[0],b[1]-a[1]):0;
  function jumpEvidence(rows){
    const grounded=s=>s==='ground'||s==='landing';
    for(let i=1;i<rows.length;i++){
      if(rows[i].state!=='airborne'||!grounded(rows[i-1].state))continue;
      for(let j=i+1;j<rows.length;j++){
        if(rows[j].state==='airborne')continue;
        if(!grounded(rows[j].state))break;
        const displacement=diff(rows[i].pos,rows[j].pos);
        if(displacement>=.35)return {verified:true,launchAt:rows[i].t,landAt:rows[j].t,airDisplacementM:fmt(displacement)};
        break;
      }
    }
    return {verified:false};
  }
  const angle=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a))):0;
  const target=e=>e.target?.closest?.('button,[role="button"],#scene canvas');
  function worldDone(){return Boolean(document.querySelector('#town-entry')?.hidden);}
  function handleInput(e){
    if(!e.isTrusted||document.hidden||e.pointerType!=='touch'||e.target?.closest?.('[data-town-qa-overlay]'))return;
    if(e.type==='pointerdown'||e.type==='pointermove') {
      if(e.type==='pointerdown')held.add(e.pointerId);
      if((e.type==='pointerdown'||held.has(e.pointerId))&&worldDone()){
        if(entry.firstTrustedGameInputAt===null){entry.firstTrustedGameInputAt=performance.now();previousAnchor=last?.pos??null;}
        if(current)current.trustedTouch[e.type]++;
      }
    }else held.delete(e.pointerId);
  }
  const kinds=['pointerdown','pointermove','pointerup','pointercancel'];
  for(const e of kinds)document.addEventListener(e,handleInput,true);
  function continueListener(e){
    if(e.isTrusted&&target(e)?.id==='town-entry-continue')entry.continueAt??=performance.now();
  }
  document.addEventListener('click',continueListener,true);
  function sample({target,detail}){
    if(!target?.matches?.('#scene canvas')||document.hidden||!worldDone())return;
    const pos=foot(detail?.ridge?.foot),yaw=detail?.ridge?.heading;
    if(!pos||!Number.isFinite(yaw))return;
    const t=performance.now();
    entry.firstWorldFrameAt??=t;
    if(entry.firstTrustedGameInputAt!==null&&!entry.firstObservedMovementAt){
      previousAnchor??=pos;
      if(diff(previousAnchor,pos)>.15)entry.firstObservedMovementAt=t;
    }
    last={pos,yaw,t};
    if(!current)return;
    if(current.times.length>=20000){current.invalid.push('sample cap exceeded');return;}
    if(current.previous){
      current.travel+=diff(current.previous.pos,pos);
      current.yawTravel+=angle(current.previous.yaw,yaw);
    }else current.startFoot=pos;
    current.previous=last;
    current.times.push(t);
    if(current.label==='moving-jump'){
      const hud=document.querySelector('#position')?.textContent??'';
      const state=hud.includes('腾空')?'airborne':hud.includes('落地')?'landing':/行走|疾跑/.test(hud)?'ground':'unknown';
      current.jump.push({state,pos,t});
    }
  }
  document.addEventListener('town-frame-profile',sample,true);
  function sampleRAF(stamp){
    if(closed)return;
    if(current&&!document.hidden&&document.hasFocus()){
      if(current.raf.length<RAF_CAP)current.raf.push(stamp);
      else if(!current.invalid.includes('RAF sample cap exceeded'))current.invalid.push('RAF sample cap exceeded');
    }
    rafId=requestAnimationFrame(sampleRAF);
  }
  rafId=requestAnimationFrame(sampleRAF);
  function vis(){
    tabs.push({at:performance.now(),state:document.visibilityState});
    if(document.hidden){hiddenCount++;if(current){current.invalid.push('tab hidden');current.previous=null;}}
  }
  document.addEventListener('visibilitychange',vis,true);
  function blur(){blurCount++;if(current){current.invalid.push('window blurred');current.previous=null;}}
  window.addEventListener('blur',blur,true);
  function onPageHide(){if(current)current.invalid.push('pagehide');}
  window.addEventListener('pagehide',onPageHide,true);
  function start(label){
    if(closed||current||!labels.includes(label)||runs[label])throw Error('unknown/repeated label or active recording');
    if(document.hidden||!document.hasFocus()||!worldDone()||!last)throw Error('ordinary game not rendered and foreground yet');
    current={label,times:[],raf:[],jump:[],trustedTouch:{pointerdown:0,pointermove:0},travel:0,yawTravel:0,invalid:[],started:performance.now()};
    return 'recording '+label+'; perform the normal on-screen controls';
  }
  function stop(){
    if(!current)throw Error('nothing recorded');
    const c=current;current=null;
    const s=stats(c.times),raf=stats(c.raf);
    const jump=c.label==='moving-jump'?jumpEvidence(c.jump):null;
    const endFoot=c.previous?.pos??null,net=diff(c.startFoot,endFoot);
    const span=c.times.length>1?c.times.at(-1)-c.times[0]:0;
    const inputCount=c.trustedTouch.pointerdown+c.trustedTouch.pointermove;
    const invalid=c.invalid.slice();
    if(!s||s.intervals<5||span<5000)invalid.push('record at least five canvas intervals over ≥5 seconds');
    const rafSpan=c.raf.length>1?c.raf.at(-1)-c.raf[0]:0;
    if(!raf||raf.intervals<5||rafSpan<5000)invalid.push('record at least five independent RAF intervals over ≥5 seconds');
    if(document.hidden||!document.hasFocus())invalid.push('stage ended in background');
    if(jump&&!jump.verified)invalid.push('moving jump lacked actual HUD ground→air→land with ≥.35 m horizontal travel');
    if(c.label!=='spawn-live'&&!inputCount)invalid.push('no trusted touch during stage');
    if(/turn/.test(c.label)&&c.yawTravel<2.4)invalid.push('no ≥2.4-rad camera sweep observed');
    if(/walk|return/.test(c.label)&&net<4)invalid.push('no ≥4-m net traversal observed');
    const row={label:c.label,spanMs:fmt(span),trustedTouch:c.trustedTouch,startFoot:c.startFoot??null,endFoot,
      travelM:fmt(c.travel),netM:fmt(net),yawTravelRad:fmt(c.yawTravel),invalid,frames:s,
      independentRaf:raf,rafSpanMs:fmt(rafSpan),movingJump:jump,
      status:invalid.length?'HOLD':(s.reaches30&&raf.reaches30&&s.max<=100&&raf.max<=100&&s.p95<=33.3&&raf.p95<=33.3&&s.p99<=50&&raf.p99<=50)?'PASS':'FAIL'};
    runs[c.label]=row;return row;
  }
  function report(expectedSha,device,sessionKind,physicalAttest,endpointEvidence={},platformEvidence={}){
    if(current)throw Error('stop current stage before exporting');
    if(!/^[a-f0-9]{40}$/.test(expectedSha)||!device||!['site-data-reset','normal-revisit'].includes(sessionKind))
      throw Error('give exact 40 SHA, actual device model, and site-data-reset or normal-revisit');
    let gpu=null;
    try{
      const gl=document.querySelector('#scene canvas')?.getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');
      if(ext)gpu=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    }catch{}
    const badge=document.querySelector('#town-release-status')?.textContent?.trim()??null,short=expectedSha.slice(0,8);
    const identity=badge==='客户端 '+short+' · 服务器 '+short+' · 版本一致'&&
      endpointEvidence.healthz===expectedSha&&endpointEvidence.releasez===expectedSha;
    const platform=platformEvidence.platform??'android-chrome';
    const common=physicalAttest===true&&!env.webdriver&&env.touch>0&&typeof gpu==='string'&&!!gpu&&!/SwiftShader|llvmpipe|software rasterizer/i.test(gpu);
    const manualHarmony=platform==='harmonyos-huawei-browser'&&/\bMate\s*80\b/i.test(device)&&
      /^6(?:\.\d+){1,4}$/.test(platformEvidence.osVersion??'')&&
      /^[0-9]+(?:\.\d+){1,5}$/.test(platformEvidence.browserVersion??'')&&platformEvidence.checkedAboutScreens===true;
    // Huawei Browser UA may be switched or include Chromium compatibility tokens; platform is independently observed.
    const realDevice=common&&(platform==='android-chrome'?(env.androidUA&&env.chromeUA):manualHarmony);
    const platformLabel=platform==='android-chrome'?'Android · Chrome':manualHarmony?'HarmonyOS 6 · Huawei Browser':'unverified platform';
    const gaps=labels.filter(k=>!runs[k]||runs[k].status==='HOLD');
    if(!runs['new-area-walk']?.startFoot||!runs['new-area-walk']?.endFoot||runs['new-area-walk'].startFoot[0]>=320||runs['new-area-walk'].endFoot[0]<320) gaps.push('new-area-walk: E320 entry not demonstrated');
    if(!runs['new-area-turn']?.startFoot||runs['new-area-turn'].startFoot[0]<320) gaps.push('new-area-turn: ran outside requested new area');
    const failed=labels.filter(k=>runs[k]?.status==='FAIL');
    if(hiddenCount||blurCount)gaps.push('session lost visibility or focus; rerun foreground');
    return {status:failed.length?'FAIL':!identity||!realDevice||gaps.length?'HOLD':'DEVICE_SESSION_PASS',
      device,sessionKind,expectedSha,endpointEvidence,identity,badge,physicalAttest,realDevice,platformLabel,platformEvidence,gpu,env,tabs,entry,hiddenCount,blurCount,
      continueToWorldMs:entry.continueAt!==null&&entry.firstWorldFrameAt!==null?
        fmt(entry.firstWorldFrameAt-entry.continueAt):null,
      firstInputToMovementMs:entry.firstTrustedGameInputAt!==null&&entry.firstObservedMovementAt!==null?
        fmt(entry.firstObservedMovementAt-entry.firstTrustedGameInputAt):null,
      gaps,failed,runs,notice:'Single physical-device session, not a release verdict. HarmonyOS is not Android coverage. Site-data reset does not prove GPU shader-cache purge.'};
  }
  function remove(){
    if(current)stop();closed=true;cancelAnimationFrame(rafId);
    for(const e of kinds)document.removeEventListener(e,handleInput,true);
    document.removeEventListener('click',continueListener,true);
    document.removeEventListener('town-frame-profile',sample,true);
    document.removeEventListener('visibilitychange',vis,true);
    window.removeEventListener('pagehide',onPageHide,true);
    window.removeEventListener('blur',blur,true);
  }
  window[NS]={start,stop,report,remove};
  console.info('Install ready: __townPhysicalAndroidQA.start("spawn-live") then .stop()');
})();
