'use strict';
// verify-town-live-zones.cjs: add installLiveRoute as init script before navigation;
// after official entry/badge/GPU verification call runLiveRoute({page,mark}).
const deg=x=>Math.atan2(Math.sin(x),Math.cos(x));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const path=[['bridge',223,192],['extension',322,192],['coaster',335,192],['hotSpring',405,192],['outerTile',450,192]];
function zone([e,n]){
  if(n<184||n>200)return 'outside-corridor';
  if(e<320)return 'bridge-corridor';
  if(e<333)return 'east-extension';
  if(e<403)return 'coaster-side';
  if(e<448)return 'hot-spring-side';
  return 'outer-terrain-tile';
}
const expected=['bridge-corridor','east-extension','coaster-side','hot-spring-side','outer-terrain-tile'];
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
function installLiveRoute(){
  const rows=[];let seq=0,hidden=0,dropped=0;
  // Browser draw events are emitted once per regular game render; receive them on the canvas capture path.
  document.addEventListener('town-frame-profile',({target,detail})=>{
    if(!target?.matches?.('#scene canvas')||document.querySelector('#town-entry')?.hidden!==true)return;
    const pose=detail?.ridge?.foot,h=detail?.ridge?.heading;
    if(!Array.isArray(pose)||pose.length!==3||!pose.every(Number.isFinite)||!Number.isFinite(h))return;
    if(rows.length>=62000){dropped++;return;}
    const hud=document.querySelector('#position')?.textContent??'';
    const state=hud.includes('腾空')?'airborne':hud.includes('落地')?'landing':/行走|疾跑/.test(hud)?'ground':'unknown';
    rows.push({seq:++seq,stamp:performance.now(),pose:pose.slice(),heading:h,state,hidden:document.hidden,weatherTier:detail.weatherTier,surface:typeof detail.ridge.surface==='number'?detail.ridge.surface:null});
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hidden++});
  window.__townLiveRoute={position:()=>rows.at(-1),count:()=>rows.length,
    slice:a=>rows.slice(a),meta:()=>({hidden,dropped})};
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
  const stage=async(label,action)=>{
    const offset=await read('count');await mark?.('liveRoute/'+label);
    let err;try{await action();}catch(e){err=e;}
    const rows=await read('slice',offset);out.windows[label]={...windowStats(rows),from:rows[0]?.pose,to:rows.at(-1)?.pose};
    if(err)throw err;return rows;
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
  async function turn(label,reverse){
    await stage(label,async()=>{
      const before=await pose();
      const state=await publicState();
      if(!state.visible||!state.focused)throw Error('background browser');
      // Relative native look when locked, otherwise real pointer drag from a safe canvas region.
      // Viewport must be >=1240x680. No pointer-lock or event injection.
      if(state.locked)await page.mouse.move(reverse?160:1140,390);
      else{
        await page.mouse.move(reverse?1140:160,390);await page.mouse.down();
        try{await page.mouse.move(reverse?160:1140,390);}finally{await page.mouse.up();}
      }
      await wait(950);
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
    await turn('firstTurn',false);
    await stage('continuousNearToFar',async()=>{
      for(const [i,[name,e,n]] of path.entries()){
        const offset=await read('count');
        const z=await goto(name,e,n);
        const samples=await read('slice',offset);
        out.windows['enter/'+name]={...windowStats(samples),from:samples[0]?.pose,to:samples.at(-1)?.pose};
        if(z!==expected[i]||samples.filter(s=>zone(s.pose)===z).length<2)throw Error('typed physical traversed zone not confirmed at '+name);
        for(let n=1;n<samples.length;n++) if(Math.hypot(samples[n].pose[0]-samples[n-1].pose[0],samples[n].pose[1]-samples[n-1].pose[1])>8)throw Error('discontinuous reported foot path at '+name);
        out.typedZones.push(z);
      }
    });
    await hold(null);
    await turn('afterCrossingTurn',true);
    const jumpRows=await stage('afterCrossingMovingJump',async()=>{
      const a=await pose();
      const k=move(a.pose,a.heading,a.pose[0]+8,192)||'w';
      try{
        await hold(k);await wait(260);
        await page.keyboard.press('Space');
        await wait(1250);
      }finally{await hold(null);}
    });
    out.jump=checkJump(jumpRows);
    if(!out.jump.verified)throw Error('moving jump lacked visible ground→air→land plus sustained displacement');
    const meta=await read('meta');if(meta.hidden||meta.dropped)throw Error('visibility changed or samples dropped');
    const verdict=Object.values(out.windows).map(x=>x.status);
    out.status=verdict.includes('FAIL')?'FAIL':verdict.includes('HOLD')?'HOLD':'PASS';
  }catch(e){out.error=e.message;out.status=Object.values(out.windows).some(x=>x.status==='FAIL')?'FAIL':'HOLD';}
  finally{await hold(null);}
  return out;
}
module.exports={installLiveRoute,runLiveRoute,zone,move,windowStats,checkJump};
