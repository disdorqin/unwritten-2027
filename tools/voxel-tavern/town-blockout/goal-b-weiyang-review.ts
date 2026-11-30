import {AmbientLight, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {createDesktopLook} from './desktop-look';
import {createGoalBWeiyangScene} from './goal-b-weiyang-scene';
import {loadGoalBWeiyangWindowSky} from './goal-b-weiyang-window-sky';
import type {WeiyangDeckId, WeiyangPassengerFoot} from './goal-b-weiyang-main-ring';

// Independent first-person review of actual authored geometry. No production
// viewer, transfer authority, inventory, or server state is touched.
const texture = await loadGoalBWeiyangWindowSky();
const ship = await createGoalBWeiyangScene({windowSkyTexture:texture});
const scene=new Scene();scene.background=new Color('#15202a');scene.add(ship.group);
scene.add(new AmbientLight('#dbe6ed',1.1),new HemisphereLight('#d3e6f2','#8e7152',1.0));
const light=new DirectionalLight('#f5e0ba',1.4);light.position.set(20,60,30);scene.add(light);
const renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.domElement.tabIndex=0;document.body.append(renderer.domElement);
const camera=new PerspectiveCamera(63,1,.04,180);
const status=document.querySelector<HTMLOutputElement>('#status')!;
const destinations=ship.expeditionPort.directory.flatMap(gate=>gate.targets.map(t=>({...t,planetLabel:gate.label,gateId:gate.id})));
let deck:WeiyangDeckId='middle', foot:WeiyangPassengerFoot={east:294,north:256,height:0}, yaw=Math.PI/2,pitch=0;
const keys=new Set<string>();
const look=createDesktopLook(renderer.domElement,()=>true,(dx,dy)=>{yaw+=dx;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy));});
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();
addEventListener('blur',()=>keys.clear());
addEventListener('keydown',e=>{
  if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(e.code)){keys.add(e.code);e.preventDefault();}
  if(e.code==='KeyE'&&!e.repeat&&deck==='upper'){
    const focused=ship.navigationActivity.focus(foot);
    if(focused.accepted&&ship.navigationActivity.snapshot().state!=='active')ship.navigationActivity.start('keyboard',performance.now());
  }
  if(e.code==='KeyE'&&!e.repeat&&deck==='middle'){
    const focused=ship.diagnosticActivity.focus(foot);
    if(focused.accepted&&ship.diagnosticActivity.snapshot().state!=='active')ship.diagnosticActivity.start('keyboard',performance.now());
    else if(!focused.accepted){
      const current=destinations.findIndex(t=>t.domainId===ship.expeditionPort.getSelectedTargetDomain());
      ship.expeditionPort.selectTargetAt(foot,destinations[(current+1)%destinations.length]!.domainId);
    }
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
  if(target&&!e.repeat&&target!==deck&&ship.ring.boardPassenger(foot))ship.ring.requestElevatorDeck(target);
});
addEventListener('keyup',e=>keys.delete(e.code));
let last=performance.now(),walked=0,blocked=0,elapsed=0;
function frame(now:number){
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;elapsed+=dt;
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
  if(deck==='upper')ship.navigationActivity.focus(foot);
  if(deck==='middle')ship.diagnosticActivity.focus(foot);
  status.value=ship.decks[deck].name+' · '+foot.east.toFixed(1)+' / '+foot.north.toFixed(1)+' m'+(selected?' · '+selected.planetLabel+'／'+selected.label+'（候选，未获转场授权）':'')+(nav.state!=='idle'?' · 导航练习 '+nav.progress+'/3':'')+(diagnostic.state!=='idle'?' · 设备诊断 '+diagnostic.progress+'/3':'');
  document.dispatchEvent(new CustomEvent('goal-b-weiyang-frame',{detail:{foot,deck,yaw,walked,blocked,elapsed,elevator:ship.ring.elevatorSnapshot(),draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,navigation:nav,navigationAnchor:ship.navigationActivity.anchor,diagnostic,diagnosticAnchor:ship.diagnosticActivity.anchor,selectedTarget:ship.expeditionPort.getSelectedTargetDomain(),gateStates:ship.expeditionPort.gates.map(id=>ship.expeditionPort.getGatePresentation(id)),rooms:ship.lifeBand.rooms.map(({id,approach,center})=>({id,approach,center}))}}));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('pagehide',()=>{look.release();ship.dispose();texture.dispose();renderer.dispose();});
