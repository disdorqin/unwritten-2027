import {AmbientLight, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {createDesktopLook} from './desktop-look';
import {createGoalBWeiyangScene} from './goal-b-weiyang-scene';
import {loadGoalBWeiyangWindowSky} from './goal-b-weiyang-window-sky';
import {loadWeiyangArtKit} from './goal-b-weiyang-art-kit';
import type {WeiyangDeckId, WeiyangPassengerFoot} from './goal-b-weiyang-main-ring';

// Independent first-person review of actual authored geometry. No production
// viewer, transfer authority, inventory, or server state is touched.
const texture = await loadGoalBWeiyangWindowSky();
const params=new URLSearchParams(location.search);
const artKit=params.get('art')==='before'?undefined:await loadWeiyangArtKit();
const ship = await createGoalBWeiyangScene({windowSkyTexture:texture,artKit});
const scene=new Scene();scene.background=new Color('#15202a');scene.add(ship.group);
scene.add(new AmbientLight('#dbe6ed',1.1),new HemisphereLight('#d3e6f2','#8e7152',1.0));
const light=new DirectionalLight('#f5e0ba',1.4);light.position.set(20,60,30);scene.add(light);
const renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.domElement.tabIndex=0;document.body.append(renderer.domElement);
const camera=new PerspectiveCamera(63,1,.04,180);
const status=document.querySelector<HTMLOutputElement>('#status')!;
const activityPanel=document.querySelector<HTMLElement>('#activity-panel')!;
const activityStatus=document.querySelector<HTMLElement>('#activity-status')!;
const activityActions=document.querySelector<HTMLElement>('#activity-actions')!;
const interactButton=document.querySelector<HTMLButtonElement>('#interact')!;
const destinations=ship.expeditionPort.directory.flatMap(gate=>gate.targets.map(t=>({...t,planetLabel:gate.label,gateId:gate.id})));
let deck:WeiyangDeckId='middle', foot:WeiyangPassengerFoot={east:294,north:256,height:0}, yaw=Math.PI/2,pitch=0;
// Explicit isolated art-review start poses. These are not gameplay spawns,
// teleport authority or proof of a long route. The normal review is unchanged.
const artInspect=params.get('art-inspect'),pose=params.get('pose')??'entry';
if(artInspect==='broadcast'||artInspect==='captain'||artInspect==='docking'){
 const port=ship.ports.find(c=>c.id===artInspect)!.port;
 const theta=port.yaw+Math.PI;
 const coords=artInspect==='broadcast'?(pose==='entry'?[0,-.8]:[1.65,3.8]):artInspect==='captain'?(pose==='entry'?[0,-.8]:[1.65,4.3]):(pose==='entry'?[0,-.8]:[0,3.4]);
 const [x,n]=coords,aim=artInspect==='broadcast'&&pose!=='entry'?Math.atan2(-x,8.5-n):artInspect==='captain'&&pose!=='entry'?Math.atan2(-x,5.95-n):0;
 const east=port.east+Math.cos(theta)*x!-Math.sin(theta)*n!,north=port.north+Math.sin(theta)*x!+Math.cos(theta)*n!;
 if(!ship.walkableAt(east,north,port.deck,.28))throw Error('Unwalkable art pose '+artInspect+'/'+pose);
 deck=port.deck;foot={east,north,height:port.height};yaw=aim-theta;
}else if(artInspect?.startsWith('life-')){
 const id=artInspect.slice(5),room=ship.lifeBand.rooms.find(r=>r.id===id);if(!room)throw Error('Unknown life room');
 const start=room.approach,dir={east:room.center.east-start.east,north:room.center.north-start.north},len=Math.hypot(dir.east,dir.north);
 const t=pose==='entry'?.30:.64;
 const east=start.east+dir.east*t,north=start.north+dir.north*t;
 if(!ship.walkableAt(east,north,'middle',.28))throw Error('Unwalkable life art pose '+id+'/'+pose);
 foot={east,north,height:room.center.height};yaw=Math.atan2(dir.east,dir.north);
 if(pose!=='entry'&&id!=='cold-storage'&&id!=='berth'&&id!=='escape')yaw=Math.PI/2;
}else if(artInspect==='bridge'||artInspect==='reactor'){
 const port=ship.ports.find(c=>c.id===artInspect)!.port;
 const points=artInspect==='bridge'
  ?{entry:[0,-.8,0],main:[0,3.15,0],detail:[0,4.70,0],chart:[-3.55,1.8,.0]}
  :{entry:[0,-.8,Math.PI],main:[0,3.2,Math.PI],detail:[0,4.65,Math.PI],side:[2,6.72,Math.PI/2]};
 const selected=points[pose as keyof typeof points]??points.entry;
 const [x,n,heading]=selected!,theta=port.yaw+Math.PI;
 const east=port.east+Math.cos(theta)*x-Math.sin(theta)*n;
 const north=port.north+Math.sin(theta)*x+Math.cos(theta)*n;
 if(!ship.walkableAt(east,north,port.deck,.28))throw new Error('Art review pose is not walkable: '+artInspect+'/'+pose);
 deck=port.deck;foot={east,north,height:port.height};yaw=heading!;
}
const keys=new Set<string>();
const lifeActivities=ship.lifeBandActivities!;
type LifeActivityId='weiyang.hydroponics-flow'|'weiyang.cargo-stowage';
let activeLifeActivity:LifeActivityId|undefined,selectedValve=0,selectedSlot=0,activityPanelKey='';
const look=createDesktopLook(renderer.domElement,()=>true,(dx,dy)=>{yaw+=dx;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy));});
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();
addEventListener('blur',()=>keys.clear());
function roomForActivity(id:LifeActivityId){return ship.lifeBand.rooms.find(room=>room.id===(id==='weiyang.hydroponics-flow'?'hydroponics':'cargo'))!;}
function nearbyLifeActivity():LifeActivityId|undefined{
  if(deck!=='middle')return;
  const choices:LifeActivityId[]=['weiyang.hydroponics-flow','weiyang.cargo-stowage'];
  const found=choices.map(id=>({id,room:roomForActivity(id)})).map(item=>({...item,distance:Math.hypot(foot.east-item.room.center.east,foot.north-item.room.center.north)})).sort((a,b)=>a.distance-b.distance)[0];
  return found&&found.distance<=2.8?found.id:undefined;
}
function startLifeActivity(id:LifeActivityId,input:'keyboard'|'touch'){
  if(deck!=='middle')return false;
  const focused=lifeActivities.focus(id,foot,true);if(!focused.accepted)return false;
  const state=lifeActivities.snapshot()[id]?.state;
  if(state!=='active'&&!lifeActivities.start(id,input,performance.now()).accepted)return false;
  activeLifeActivity=id;activityPanelKey='';return true;
}
function startNavigation(input:'keyboard'|'touch'){
  if(deck!=='upper')return false;
  const focused=ship.navigationActivity.focus(foot);if(!focused.accepted)return false;
  if(ship.navigationActivity.snapshot().state!=='active')ship.navigationActivity.start(input,performance.now());
  activityPanelKey='';return true;
}
function startDiagnostic(input:'keyboard'|'touch'){
  if(deck!=='middle')return false;
  const focused=ship.diagnosticActivity.focus(foot);if(!focused.accepted)return false;
  if(ship.diagnosticActivity.snapshot().state!=='active')ship.diagnosticActivity.start(input,performance.now());
  activityPanelKey='';return true;
}
function interact(input:'keyboard'|'touch'){
  if(deck==='upper'&&startNavigation(input))return true;
  const nearby=nearbyLifeActivity();if(nearby&&startLifeActivity(nearby,input))return true;
  if(deck==='middle'&&startDiagnostic(input))return true;
  if(input==='keyboard'&&deck==='middle'){
    const current=destinations.findIndex(t=>t.domainId===ship.expeditionPort.getSelectedTargetDomain());
    ship.expeditionPort.selectTargetAt(foot,destinations[(current+1)%destinations.length]!.domainId);
  }
  return false;
}
function chooseDeck(target:WeiyangDeckId){if(target!==deck&&ship.ring.boardPassenger(foot))ship.ring.requestElevatorDeck(target);}
function performLifeAction(kind:string,value:string){
  if(!activeLifeActivity)return;const now=performance.now();
  if(activeLifeActivity==='weiyang.hydroponics-flow'){
    const delta=kind==='plus'?1:-1;lifeActivities.turnValve(selectedValve,delta,'touch',now);
  }else if(kind==='slot')selectedSlot=Number(value);
  else if(kind==='item')lifeActivities.stow(({z:'field-kit',x:'nutrient-pack',c:'spare-filter'} as Record<string,string>)[value]!,selectedSlot,'touch',now);
  activityPanelKey='';
}
function renderActivityPanel(){
  const nearest=nearbyLifeActivity();
  const id=activeLifeActivity??nearest;
  const navNear=deck==='upper'&&Math.hypot(foot.east-ship.navigationActivity.anchor.east,foot.north-ship.navigationActivity.anchor.north)<=2.6;
  const diagNear=deck==='middle'&&Math.hypot(foot.east-ship.diagnosticActivity.anchor.east,foot.north-ship.diagnosticActivity.anchor.north)<=2.6;
  if(!id&&!navNear&&!diagNear){activityPanel.hidden=true;activityPanelKey='';return;}
  activityPanel.hidden=false;
  if(id){
    const snapshot=lifeActivities.snapshot()[id]!,title=id==='weiyang.hydroponics-flow'?'水培流量调节':'货舱物品归位';
    const actions=id==='weiyang.hydroponics-flow'
      ?`<button data-life="valve" data-value="0">阀门1</button><button data-life="valve" data-value="1">阀门2</button><button data-life="valve" data-value="2">阀门3</button><button data-life="minus">− 调一格</button><button data-life="plus">＋ 调一格</button>`
      :`<button data-life="slot" data-value="0">槽1</button><button data-life="slot" data-value="1">槽2</button><button data-life="slot" data-value="2">槽3</button><button data-life="item" data-value="z">工具包</button><button data-life="item" data-value="x">营养包</button><button data-life="item" data-value="c">滤芯</button>`;
    const key=`${id}:${snapshot.state}:${snapshot.progress}:${selectedValve}:${selectedSlot}`;
    if(key!==activityPanelKey){activityPanelKey=key;const stateLabel=snapshot.state==='active'?'练习进行中':snapshot.state==='success'?'已完成 · 可重玩':'走近后按 E 或触屏开始';activityStatus.textContent=`${title} ${snapshot.progress}/3 · ${stateLabel}`;activityActions.innerHTML=`<button data-start-life="${id}">开始/重玩</button>${actions}`;}
    return;
  }
  if(navNear){
    const snap=ship.navigationActivity.snapshot(),key=`nav:${snap.state}:${snap.progress}`;
    if(key!==activityPanelKey){activityPanelKey=key;const stateLabel=snap.state==='active'?'转动三只星盘':snap.state==='success'?'已完成 · 可重玩':'走近后按 E 或触屏开始';activityStatus.textContent=`舰桥模拟导航 ${snap.progress}/3 · ${stateLabel}`;activityActions.innerHTML='<button data-start="navigation">开始/重玩</button><button data-nav="0">星盘1 +1</button><button data-nav="1">星盘2 +1</button><button data-nav="2">星盘3 +1</button>';}
    return;
  }
  const snap=ship.diagnosticActivity.snapshot(),key=`diagnostic:${snap.state}:${snap.progress}`;
  if(key!==activityPanelKey){activityPanelKey=key;const stateLabel=snap.state==='active'?'校准三条通道':snap.state==='success'?'已完成 · 可重玩':'走近后按 E 或触屏开始';activityStatus.textContent=`机舱设备诊断 ${snap.progress}/3 · ${stateLabel}`;activityActions.innerHTML='<button data-start="diagnostic">开始/重玩</button><button data-diagnostic="0">通道1 +1</button><button data-diagnostic="1">通道2 +1</button><button data-diagnostic="2">通道3 +1</button>';}
}
activityActions.addEventListener('click',event=>{
  const target=(event.target as HTMLElement).closest<HTMLButtonElement>('button');if(!target)return;
  if(target.dataset.startLife){startLifeActivity(target.dataset.startLife as LifeActivityId,'touch');return;}
  if(target.dataset.life){const kind=target.dataset.life,value=target.dataset.value??'';
    if(kind==='valve'){selectedValve=Number(value);activityPanelKey='';}
    else if(kind==='slot'){selectedSlot=Number(value);activityPanelKey='';}
    else performLifeAction(kind,value);
    if(kind==='valve'){lifeActivities.turnValve(selectedValve,1,'touch',performance.now());activityPanelKey='';}
    renderActivityPanel();return;
  }
  if(target.dataset.start==='navigation')startNavigation('touch');
  if(target.dataset.start==='diagnostic')startDiagnostic('touch');
  if(target.dataset.nav!==undefined)ship.navigationActivity.rotateDial(Number(target.dataset.nav),1,'touch',performance.now());
  if(target.dataset.diagnostic!==undefined)ship.diagnosticActivity.adjust(Number(target.dataset.diagnostic),1,'touch',performance.now());
  activityPanelKey='';renderActivityPanel();
});
interactButton.onclick=()=>{interact('touch');renderActivityPanel();};
document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(button=>{
  const code=button.dataset.hold!;
  button.addEventListener('pointerdown',event=>{event.preventDefault();button.setPointerCapture(event.pointerId);keys.add(code);});
  const release=(event:PointerEvent)=>{event.preventDefault();keys.delete(code);};
  button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',()=>keys.delete(code));
});
document.querySelectorAll<HTMLButtonElement>('[data-look]').forEach(button=>{
  const code=button.dataset.look==='left'?'ArrowLeft':'ArrowRight';
  button.addEventListener('pointerdown',event=>{event.preventDefault();button.setPointerCapture(event.pointerId);keys.add(code);});
  const release=(event:PointerEvent)=>{event.preventDefault();keys.delete(code);};button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',()=>keys.delete(code));
});
document.querySelectorAll<HTMLButtonElement>('[data-deck]').forEach(button=>button.onclick=()=>chooseDeck(button.dataset.deck as WeiyangDeckId));
addEventListener('keydown',e=>{
  if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight'].includes(e.code)){keys.add(e.code);e.preventDefault();}
  if(e.code==='KeyE'&&!e.repeat){interact('keyboard');renderActivityPanel();}
  if(activeLifeActivity&&lifeActivities.snapshot()[activeLifeActivity]?.state==='active'){
    if(activeLifeActivity==='weiyang.hydroponics-flow'){
      const valve=({Digit1:0,Digit2:1,Digit3:2} as Record<string,number>)[e.code];if(valve!==undefined){selectedValve=valve;e.preventDefault();}
      if(e.code==='ArrowUp'||e.code==='ArrowDown'){lifeActivities.turnValve(selectedValve,e.code==='ArrowUp'?1:-1,'keyboard',performance.now());e.preventDefault();}
    }else{
      const slot=({Digit1:0,Digit2:1,Digit3:2} as Record<string,number>)[e.code];if(slot!==undefined){selectedSlot=slot;e.preventDefault();}
      const item=({KeyZ:'field-kit',KeyX:'nutrient-pack',KeyC:'spare-filter'} as Record<string,string>)[e.code];if(item)lifeActivities.stow(item,selectedSlot,'keyboard',performance.now());
    }
    activityPanelKey='';renderActivityPanel();
  }
  const diagnosticChannel=({Digit1:0,Digit2:1,Digit3:2} as Record<string,number>)[e.code];
  if(diagnosticChannel!==undefined&&deck==='middle'&&ship.diagnosticActivity.snapshot().state==='active'){
    ship.diagnosticActivity.adjust(diagnosticChannel,1,'keyboard',performance.now());e.preventDefault();return;
  }
  const dial=({Digit1:0,Digit2:1,Digit3:2} as Record<string,number>)[e.code];
  if(dial!==undefined&&deck==='upper'&&ship.navigationActivity.snapshot().state==='active'){
    ship.navigationActivity.rotateDial(dial,1,'keyboard',performance.now());e.preventDefault();return;
  }
  const target=({Digit1:'lower',Digit2:'middle',Digit3:'upper'} as Record<string,WeiyangDeckId>)[e.code];
  if(target&&!e.repeat&&target!==deck)chooseDeck(target);
});
addEventListener('keyup',e=>keys.delete(e.code));
let last=performance.now(),walked=0,blocked=0,elapsed=0;
let disposed=false,raf=0;
function frame(now:number){
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;elapsed+=dt;
  // Cap per-frame keyboard turn increments so low-FPS first-person review
  // stays aimable and narrow cabin approaches do not accumulate lateral drift.
  yaw+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*Math.min(dt,.025)*1.8;
  const ride=ship.ring.advanceElevator(dt);
  if(ride.passengerFoot){
    foot=ride.passengerFoot;
    if(ride.snapshot.phase==='open'&&ride.snapshot.deck){deck=ride.snapshot.deck;ship.ring.exitPassenger(foot);}
  }else{
    const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),s=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
    if(f||s){const d=(keys.has('ShiftLeft')||keys.has('ShiftRight')?6:3.5)*dt/Math.hypot(f,s);
      const next=ship.step(foot,foot.east+d*(f*Math.sin(yaw)+s*Math.cos(yaw)),foot.north+d*(f*Math.cos(yaw)-s*Math.sin(yaw)),deck);
      if(next){walked+=Math.hypot(next.east-foot.east,next.north-foot.north);foot=next;}else blocked++;
    }
  }
  camera.position.set(foot.east,foot.height+1.65,-foot.north);
  camera.lookAt(foot.east+Math.sin(yaw)*Math.cos(pitch),foot.height+1.65+Math.sin(pitch),-foot.north-Math.cos(yaw)*Math.cos(pitch));
  renderer.render(scene,camera);
  const selected=destinations.find(t=>t.domainId===ship.expeditionPort.getSelectedTargetDomain());
  const nav=ship.navigationActivity.snapshot(),diagnostic=ship.diagnosticActivity.snapshot();
  if(deck==='upper'&&nav.state==='active'){const focus=ship.navigationActivity.focus(foot);if(!focus.accepted){activityPanelKey='';}}
  if(deck==='middle'&&diagnostic.state==='active'){const focus=ship.diagnosticActivity.focus(foot);if(!focus.accepted)activityPanelKey='';}
  if(activeLifeActivity&&lifeActivities.snapshot()[activeLifeActivity]?.state==='active'){
    const focus=lifeActivities.focus(activeLifeActivity,foot,true);if(!focus.accepted){activeLifeActivity=undefined;activityPanelKey='';}
  }
  renderActivityPanel();
  status.value=ship.decks[deck].name+' · '+foot.east.toFixed(1)+' / '+foot.north.toFixed(1)+' m'+(selected?' · '+selected.planetLabel+'／'+selected.label+'（候选，未获转场授权）':'')+(nav.state!=='idle'?' · 导航练习 '+nav.progress+'/3':'')+(diagnostic.state!=='idle'?' · 设备诊断 '+diagnostic.progress+'/3':'');
  document.dispatchEvent(new CustomEvent('goal-b-weiyang-frame',{detail:{foot,deck,yaw,pitch,art:artKit?'sample':'before',artInspect,pose,walked,blocked,elapsed,elevator:ship.ring.elevatorSnapshot(),draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,navigation:nav,navigationAnchor:ship.navigationActivity.anchor,diagnostic,diagnosticAnchor:ship.diagnosticActivity.anchor,lifeActivities:lifeActivities.snapshot(),selectedTarget:ship.expeditionPort.getSelectedTargetDomain(),gateStates:ship.expeditionPort.gates.map(id=>ship.expeditionPort.getGatePresentation(id)),rooms:ship.lifeBand.rooms.map(({id,approach,center})=>({id,approach,center}))}}));
  if(!disposed)raf=requestAnimationFrame(frame);
}
raf=requestAnimationFrame(frame);

// B-R05: loopback-only read-only capture hook for the legacy Weiyang ship.
// Review behavior is unchanged unless ?bCapture=1 is passed on localhost.
if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).has('bCapture')){
  void import('./legacy-capture-adapter').then(({installLegacyCapture})=>installLegacyCapture({
    scene,camera,renderer,
    grid:{heightAt:()=>foot.height},
    presence:{},
    supportAt:()=>null,
    canEnter:()=>false,
    scenery:{blocked:()=>false},districts:{blocked:()=>false},forest:{blocked:()=>false},streetscape:{blocked:()=>false},
    foot:()=>({east:foot.east,north:foot.north,height:foot.height,yaw}),
    worldDomains:()=>[],
    domainSupport:()=>({height:foot.height}),
    diagnostics:()=>({deck,foot,yaw,rooms:ship.lifeBand.rooms.map(({id})=>id)}),
  }));
}

addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
addEventListener('pagehide',()=>{if(disposed)return;disposed=true;cancelAnimationFrame(raf);keys.clear();look.release();ship.dispose();artKit?.dispose();texture.dispose();renderer.dispose();});
