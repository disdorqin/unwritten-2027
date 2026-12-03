'use strict';
// verify-town-live-zones.cjs: add installLiveRoute as init script before navigation;
// after official entry/badge/GPU verification call runLiveRoute({page,mark}).
const deg=x=>Math.atan2(Math.sin(x),Math.cos(x));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const path=[
 ['plazaNortheastRoad',222.49,192,'bridge-corridor'],
 ['plazaEastRoad',251,192,'bridge-corridor'],
 ['riverWestLip',278,192,'bridge-corridor'],
 ['centralBridgeEast',304,192,'bridge-corridor'],
 ['extensionRoadBend',315,199,'bridge-corridor'],
 ['extension',322,201,'east-extension'],
 ['eastExtensionInner',335,200.75,'east-neighborhood'],
 ['eastRoadForestBend',347,200.8,'east-neighborhood'],
 ['walkAroundMachiya',354,199.5,'east-neighborhood'],
 ['machiyaSafeNorthEdge',360,199,'east-neighborhood'],
 ['terrainCellEdge',374,199,'east-neighborhood'],
 ['coasterRoadWest',380,199,'east-neighborhood'],
 ['coasterRoadBend',398,207,'east-neighborhood'],
 ['coasterApproach',405,207,'coaster-approach'],
];
function zone([e,n]){
  if(n<184||n>212)return 'outside-corridor';
  if(e<320)return 'bridge-corridor';
  if(e<333)return 'east-extension';
  if(e<403)return 'east-neighborhood';
  return 'coaster-approach';
}
function move([x,n],h,e,nn){
  const u=e-x,v=nn-n;
  if(Math.hypot(u,v)<=1.2)return null;
  const f=u*Math.sin(h)+v*Math.cos(h),r=u*Math.cos(h)-v*Math.sin(h);
  return Math.abs(f)>Math.abs(r)?(f>0?'w':'s'):(r>0?'d':'a');
}
function windowStats(rows){
  if(!rows.length||rows.some(x=>x.hidden||!Number.isFinite(x.stamp)))return {status:'HOLD',reason:'incomplete or background frames'};
  const d=[];
  for(let i=1;i<rows.length;i++){
    const x=rows[i].stamp-rows[i-1].stamp;
    if(!(x>0))return {status:'HOLD',reason:'invalid or duplicate canvas draw clock'};
    d.push(x);
  }
  d.sort((a,b)=>a-b);
  if(d.length<25)return {status:d.at(-1)>100?'FAIL':'HOLD',intervals:d.length,max:d.at(-1),reason:'short measurement'};
  const mean=d.reduce((a,b)=>a+b,0)/d.length,q=p=>d[Math.ceil(d.length*p)-1],max=d.at(-1);
  const p95=q(.95),p99=q(.99);
  return {status:mean<=16.7&&p95<=20&&p99<=33.3&&max<=100?'PASS':'FAIL',intervals:d.length,mean,p95,p99,max};
}
function matchRouteFrames(samples,draws){
  const r=new Set(samples.map(x=>x.stamp));
  const valid=draws.filter(x=>Number.isFinite(x.rafStamp));
  const by=new Map();for(const x of valid)by.set(x.rafStamp,(by.get(x.rafStamp)??0)+1);
  const matched=samples.filter(x=>by.has(x.stamp));
  const noDraw=samples.filter(x=>!by.has(x.stamp));
  const unmatched=valid.filter(x=>!r.has(x.rafStamp));
  const first=samples[0]?.stamp,last=samples.at(-1)?.stamp;
  const insideUnmatched=unmatched.filter(x=>x.rafStamp>first&&x.rafStamp<last);
  const unattributed=draws.length-valid.length;
  const consecutiveDrawGaps=matched.map((x,i)=>i?x.stamp-matched[i-1].stamp:0).slice(1);
  const consecutiveNoDrawMs=consecutiveDrawGaps.reduce((a,b)=>Math.max(a,b),0);
  const gapOwners=[];
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1].stamp,b=samples[i].stamp;
    if(b-a>100)gapOwners.push({from:a,to:b,ms:b-a,previousDraw:by.has(a),nextDraw:by.has(b)});
  }
  const timing=windowStats(samples), drawTiming=windowStats(matched);
  const edgeNoDrawMs=matched.length&&samples.length?Math.max(matched[0].stamp-first,last-matched.at(-1).stamp):null;
  let status=timing.status;
  if(timing.max>100||consecutiveNoDrawMs>100||edgeNoDrawMs>100)status='FAIL';
  else if(!matched.length||unattributed||insideUnmatched.length||drawTiming.status==='HOLD')status='HOLD';
  else if(drawTiming.status==='FAIL')status='FAIL';
  return {status,raf:timing,draw:drawTiming,matched:matched.length,noDraw:noDraw.length,edgeNoDrawMs,
    unmatchedDraws:unmatched.length,interiorUnmatchedDraws:insideUnmatched.length,unattributed,
    duplicateDrawCallbacks:[...by.values()].reduce((n,v)=>n+Math.max(0,v-1),0),maxGapBetweenMatchedDrawsMs:consecutiveNoDrawMs,gapOwners};
}
function installLiveRoute(){
  const rows=[], independent=[];let seq=0,hidden=0,blur=0,dropped=0,active=null;
  const original=window.requestAnimationFrame;
  window.requestAnimationFrame=function(cb){return Reflect.apply(original,this,[function(stamp){
    const previous=active;active=stamp;
    try{return Reflect.apply(cb,this,[stamp]);}finally{active=previous;}
  }]);};
  function sampleRAF(stamp){
    if(independent.length<62000)independent.push({stamp,t:performance.now(),hidden:document.hidden,focused:document.hasFocus()});else dropped++;
    Reflect.apply(original,window,[sampleRAF]);
  }
  Reflect.apply(original,window,[sampleRAF]);
  // Browser draw events are emitted once per regular game render; receive them on the canvas capture path.
  document.addEventListener('town-frame-profile',({target,detail})=>{
    if(!target?.matches?.('#scene canvas')||document.querySelector('#town-entry')?.hidden!==true)return;
    const pose=detail?.ridge?.foot,h=detail?.ridge?.heading;
    if(!Array.isArray(pose)||pose.length!==3||!pose.every(Number.isFinite)||!Number.isFinite(h))return;
    if(rows.length>=62000){dropped++;return;}
    const hud=document.querySelector('#position')?.textContent??'';
    const state=hud.includes('腾空')?'airborne':hud.includes('落地')?'landing':/行走|疾跑/.test(hud)?'ground':'unknown';
    rows.push({seq:++seq,stamp:performance.now(),rafStamp:active,cameraY:Number.isFinite(detail.cameraY)?detail.cameraY:null,pose:pose.slice(),heading:h,state,hidden:document.hidden,weatherTier:detail.weatherTier,surface:typeof detail.ridge.surface==='number'?detail.ridge.surface:null});
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hidden++});
  window.addEventListener('blur',()=>{blur++});
  window.__townLiveRoute={position:()=>rows.at(-1),count:()=>rows.length,
    slice:a=>rows.slice(a),cursor:()=>({draw:rows.length,raf:independent.length,at:performance.now(),hidden,blur,dropped}),
    collect:a=>({draws:rows.slice(a.draw),raf:independent.slice(a.raf),end:{at:performance.now(),hidden,blur,dropped}}),
    meta:()=>({hidden,blur,dropped})};
}
function checkJump(rows){
  const air=rows.findIndex(x=>x.state==='airborne');
  const grounded=air>0&&(rows[air-1].state==='ground'||rows[air-1].state==='landing');
  const land=air>=0?rows.findIndex((x,i)=>i>air&&(x.state==='ground'||x.state==='landing')):-1;
  const d=air>=0&&land>air?Math.hypot(rows[land].pose[0]-rows[air].pose[0],rows[land].pose[1]-rows[air].pose[1]):0;
  return {verified:grounded&&land>air&&d>.35,airIndex:air,landIndex:land,duringAirMetres:d};
}
async function runLiveRoute({page,mark,clock='unchanged',position,maxMs=210000}){
  if(!['unchanged','loopback-day-fixture'].includes(clock))throw Error('unknown time evidence label');
  const url=new URL(page.url());
  if(clock==='loopback-day-fixture'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('fixture requires loopback');
  const read=(method,arg)=>page.evaluate(([m,a])=>window.__townLiveRoute[m](a),[method,arg]);
  const pose=position??(()=>read('position'));
  const publicState=()=>page.evaluate(()=>({focused:document.hasFocus(),visible:!document.hidden,locked:!!document.pointerLockElement?.matches('#scene canvas')}));
  const out={status:'HOLD',source:url.origin,clock,typedZones:[],points:[],windows:{},jump:null};
  const since=Date.now();
  let held=null;
  const hold=async k=>{if(held===k)return;if(held)await page.keyboard.up(held);held=null;if(k){await page.keyboard.down(k);held=k;}};
  const collect=async(label,start)=>{
    const {draws,raf,end}=await read('collect',start);
    const both=matchRouteFrames(raf,draws);
    const background=end.hidden!==start.hidden||end.blur!==start.blur||raf.some(x=>x.hidden||!x.focused);
    const edges=raf.length?{fromStartMs:raf[0].t-start.at,toEndMs:end.at-raf.at(-1).t}:null;
    out.windows[label]={...both,status:background||end.dropped!==start.dropped?'HOLD':both.status,
      reason:background?'tab hidden or blurred during stage':end.dropped!==start.dropped?'sampling overflow':undefined,
      startAt:start.at,endAt:end.at,edges,from:draws[0]?.pose,to:draws.at(-1)?.pose,
      cameraFrom:draws[0]&&{yaw:draws[0].heading,y:draws[0].cameraY},
      cameraTo:draws.at(-1)&&{yaw:draws.at(-1).heading,y:draws.at(-1).cameraY},weatherTier:draws[0]?.weatherTier};
    return draws;
  };
  const stage=async(label,action)=>{
    await mark?.('liveRoute/'+label);const start=await read('cursor');
    let err;try{await action();}catch(e){err=e;}
    const rows=await collect(label,start);
    if(err){out.windows[label].routeError=err.message;throw err;}return rows;
  };
  async function goto(name,e,n){
    const initial=await pose();let last=initial,best=Infinity,advanced=Date.now();
    const deadline=Math.min(since+maxMs,Date.now()+55000);
    while(Date.now()<deadline&&Date.now()-advanced<5200){
      last=await pose();
      const d=Math.hypot(last.pose[0]-e,last.pose[1]-n);
      if(d<best-.15){best=d;advanced=Date.now();}
      const k=move(last.pose,last.heading,e,n);
      if(!k)break;
      await hold(k);await wait(d>3?120:65);
    }
    const now=await pose();const typed=zone(now.pose);
    out.points.push({name,target:[e,n],observed:now.pose,typed});
    if(Math.hypot(now.pose[0]-e,now.pose[1]-n)>1.2)throw Error('ROUTE_BLOCKED at '+name);
    return typed;
  }
  async function turn(label,reverse,full=false){
    await stage(label,async()=>{
      const before=await pose();
      const state=await publicState();
      if(!state.visible||!state.focused)throw Error('background browser');
      // Relative native look when locked, otherwise real pointer drag from a safe canvas region.
      // Viewport must be >=1240x680. No pointer-lock or event injection.
      if(full){
        // Real fallback drag. Stay at each 30 degree stop for at least two RAFs,
        // and ensure actual camera motion, not merely sent input, accumulated.
        if(state.locked)throw Error('full ordinary stage requires the offered fallback pointer mode');
        let actual=0,previous=before.heading;
        const step=2*Math.PI/.003/12;
        for(let group=0;group<3;group++){
          await page.mouse.move(300,390);await page.mouse.down();
          try{for(let i=1;i<=4;i++){
            await page.mouse.move(300+step*i,390);await wait(55);
            const current=(await pose()).heading;
            actual+=deg(current-previous);previous=current;
          }}finally{await page.mouse.up();}
        }
        out[label+'YawRad']=actual;
        if(actual<2*Math.PI-.16)throw Error('ordinary complete 360 not verified');
      }else if(state.locked)await page.mouse.move(reverse?160:1140,390);
      else{
        await page.mouse.move(reverse?1140:160,390);await page.mouse.down();
        try{await page.mouse.move(reverse?160:1140,390);}finally{await page.mouse.up();}
      }
      await wait(950);
      if(full)return;
      const actual=Math.abs(deg((await pose()).heading-before.heading));
      out[label+'YawRad']=actual;
      if(actual<2.25)throw Error('ordinary pointer turn not verified');
    });
  }
  try{
    const s=await publicState();if(!s.visible||!s.focused)throw Error('normal foreground browser required');
    const start=await pose();
    if(!start||Math.hypot(start.pose[0]-223,start.pose[1]-180)>5)throw Error('ordinary plaza spawn not proven');
    out.spawn=start.pose;
    // Optional native lock is acquired normally by the user's canvas click; no forced enable/disable.
    await turn('firstTurn',false,true);
    await stage('continuousNearToFar',async()=>{
      for(const [name,e,n,expected] of path){
        await mark?.('liveRoute/enter/'+name);const cursor=await read('cursor');let z,err;
        try{z=await goto(name,e,n);}catch(e){err=e;}
        const samples=await collect('enter/'+name,cursor);
        if(err){out.windows['enter/'+name].routeError=err.message;throw err;}
        if(z!==expected||samples.filter(s=>zone(s.pose)===z).length<2)throw Error('typed physical traversed zone not confirmed at '+name);
        for(let n=1;n<samples.length;n++) if(Math.hypot(samples[n].pose[0]-samples[n-1].pose[0],samples[n].pose[1]-samples[n-1].pose[1])>8)throw Error('discontinuous reported foot path at '+name);
        out.typedZones.push(z);
        if(name==='extension'){
          await hold(null);
          const jumpRows=await stage('afterCrossingMovingJump',async()=>{
            const a=await pose();
            const k=move(a.pose,a.heading,330,a.pose[1])||'d';
            try{
              await hold(k);await wait(320);
              await page.keyboard.press('Space');
              await wait(1050);
            }finally{await hold(null);}
          });
          out.jump=checkJump(jumpRows);
          if(!out.jump.verified)out.jump.note='actual moving ground-air-land was not verified';
        }

      }
    });
    await hold(null);
    await turn('afterCrossingTurn',true);
    if(!out.jump?.verified)throw Error('moving jump lacked visible ground→air→land plus sustained displacement');
    const meta=await read('meta');if(meta.hidden||meta.dropped)throw Error('visibility changed or samples dropped');
    const verdict=Object.values(out.windows).map(x=>x.status);
    out.status=verdict.includes('FAIL')?'FAIL':verdict.includes('HOLD')?'HOLD':'PASS';
  }catch(e){out.error=e.message;out.status=Object.values(out.windows).some(x=>x.status==='FAIL')?'FAIL':'HOLD';}
  finally{try{await hold(null);}catch(e){out.cleanupError=e.message;if(out.status==='PASS')out.status='HOLD';}}
  return out;
}
module.exports={installLiveRoute,runLiveRoute,zone,move,windowStats,matchRouteFrames,checkJump};
