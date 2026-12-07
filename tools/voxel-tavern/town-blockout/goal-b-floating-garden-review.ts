import {AmbientLight,Color,DirectionalLight,Fog,Group,HemisphereLight,Mesh,MeshLambertMaterial,PerspectiveCamera,PlaneGeometry,Scene,WebGLRenderer} from 'three';
import {createDesktopLook} from './desktop-look';
import {buildGoalBFloatingGardenDome} from './goal-b-floating-garden-dome';
import {buildGoalBFloatingGardenScene} from './goal-b-floating-garden-scene';
import {buildGoalBFloatingGardenTerrain} from './goal-b-floating-garden-terrain';
import {createGoalBFloatingGardenFlight,type GoalBFloatingGardenFlightPoint} from './goal-b-floating-garden-flight';
import {GARDEN_GLIDE_APPROACH_DISTANCE,GARDEN_GLIDE_LANDING_RADIUS} from './goal-b-floating-garden-pois';
import {buildGardenGroundGroves} from './goal-b-garden-ground-groves';
import {mountGardenDomeArt} from './goal-b-garden-dome-art';
import {buildGardenWetland} from './goal-b-garden-wetland';
import {loadGardenArtKit} from './goal-b-garden-art-kit';
import {loadFloatingGardenTreeAssets} from './alien-world/geometry/floating-garden-isles';
import {buildGoalBFloatingGardenSky} from './goal-b-floating-garden-sky';
import {createGardenObservation,createLocalFlightPractice,buildLocalActivityMarkers,gardenObservationStations,gardenGlideGates} from './goal-b-local-exploration';

// Independent review fixture ONLY: no terrain generator, registry, live
// transfer, inventory or server authority. Production must inject GA21.
const islesMode=new URL(location.href).searchParams.get('room')==='isles';
const canonicalMode=new URL(location.href).searchParams.get('terrain')==='ga21';
const appearance=new URL(location.href).searchParams.get('ground')==='before'?'legacy':'garden';
const terrain=canonicalMode?buildGoalBFloatingGardenTerrain(islesMode?'alien-garden-isles':'alien-garden-dome',[],appearance):undefined;
const startHeight=terrain?.supportAt(64,64);
if(canonicalMode&&startHeight===undefined)throw new Error('GA21 canonical ground has no support at the review spawn.');
const height=startHeight??(islesMode?45:18);
const contains=({east,north}:GoalBFloatingGardenFlightPoint)=>east>=.3&&east<=511.7&&north>=.3&&north<=511.7;
const supportAt=(e:number,n:number)=>terrain
 ? terrain.supportAt(e,n)
 : e>=0&&e<=512&&n>=0&&n<=512?height:undefined;
const groundBlocked=(e:number,n:number,y:number,r:number,h:number)=>terrain
 ? terrain.blocked(e,n,y,r,h)
 : supportAt(e,n)===undefined||y<height-.18;
const dome=islesMode?undefined:buildGoalBFloatingGardenDome({supportAt,blocked:groundBlocked});
const isles=islesMode?await buildGoalBFloatingGardenScene({supportAt,blocked:groundBlocked}):undefined;
const world=dome??isles!;
const wetlandEnabled=canonicalMode&&new URL(location.href).searchParams.get('wetland')!=='before';
const domeArtEnabled=canonicalMode&&dome&&new URL(location.href).searchParams.get('plants')!=='before';
const domeArtKit=(wetlandEnabled||domeArtEnabled)?await loadGardenArtKit():undefined;
// Reuse the existing grove prototype owner, not a second source tree load.
const domeTreeOwner=new Group();
const domeTrees=domeArtEnabled?await loadFloatingGardenTreeAssets(domeTreeOwner):undefined;
const domeArt=domeArtKit&&dome&&domeTrees?mountGardenDomeArt(dome,domeArtKit,domeTrees):undefined;
const groves=canonicalMode&&new URL(location.href).searchParams.get('groves')!=='before'
 ?await buildGardenGroundGroves({room:islesMode?'isles':'dome',supportAt,blocked:world.blocked,route:dome?.route,sources:isles?.trees??domeTrees}):undefined;
const preBlocked=(e:number,n:number,y:number,r:number,h:number)=>world.blocked(e,n,y,r,h)||(groves?.blocked(e,n,y,r,h)??false);
const wetland=wetlandEnabled&&domeArtKit?buildGardenWetland({room:islesMode?'isles':'dome',kit:domeArtKit,supportAt,blocked:preBlocked,route:dome?.route}):undefined;
const worldBlocked=(e:number,n:number,y:number,r:number,h:number)=>preBlocked(e,n,y,r,h)||(wetland?.blocked(e,n,y,r,h)??false);
if(dome)Object.assign(window,{goalBGardenCanonicalRoute:dome.route,goalBGardenAnchors:dome.anchors});
const scene=new Scene();scene.background=new Color('#acd3cb');scene.fog=new Fog('#acd3cb',210,620);scene.add(world.group);if(terrain)scene.add(terrain.group);if(groves)scene.add(groves.group);if(wetland)scene.add(wetland.group);
const domeSky=canonicalMode&&dome?buildGoalBFloatingGardenSky(true):undefined;if(domeSky)scene.add(domeSky.group);
const sky=domeSky??isles?.sky;
const floor=canonicalMode?undefined:new Mesh(new PlaneGeometry(512,512),new MeshLambertMaterial({color:'#899c75'}));
if(floor){floor.rotation.x=-Math.PI/2;floor.position.set(256,height,-256);floor.name='explicit-review-flat-fixture';scene.add(floor);}
document.querySelector<HTMLElement>('#terrain-label')!.textContent=canonicalMode?'GA21真实三角支撑（seed 20270102，512m域，非平地）':'平地测试样例（不代表正式地形）';
scene.add(new AmbientLight('#e0f2df',1.1),new HemisphereLight('#d6e7e2','#74734a',1.0));
const sunlight=new DirectionalLight('#ffebbd',2.0);sunlight.position.set(-90,180,60);scene.add(sunlight);
const renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.domElement.tabIndex=0;document.body.append(renderer.domElement);
const camera=new PerspectiveCamera(66,1,.06,850);const status=document.querySelector<HTMLOutputElement>('#status')!;
let foot:GoalBFloatingGardenFlightPoint={east:64,north:64,height},yaw=Math.PI/4,pitch=0,airborne=false;
// Review-only localized launch approach, never a production spawn/transfer.
const launchInspect=isles&&canonicalMode&&new URL(location.href).searchParams.get('inspect')==='glide';
if(launchInspect&&isles){
 const p=isles.islands.launch,e=p.east-Math.sin(p.heading)*3,n=p.north-Math.cos(p.heading)*3;
 const s=isles.surfaceAt(e,n,p.height);
 if(!s||isles.blocked(e,n,s.height,.28,1.8))throw new Error('No physical glide inspection approach');
 foot={east:e,north:n,height:s.height};yaw=p.heading;
}
const inspect=new URL(location.href).searchParams.get('inspect');
if(canonicalMode&&dome&&(inspect==='greenhouse'||inspect==='roots')){
 const p=inspect==='greenhouse'?{east:207.74608115884536,north:192.38385462009697}:{east:341.7552632556784,north:339.7172245218885};
 const y=supportAt(p.east,p.north);
 if(y===undefined||worldBlocked(p.east,p.north,y,.28,1.8))throw Error('Art pose is not supported');
 foot={...p,height:y};yaw=inspect==='greenhouse'?Math.PI/2:Math.PI/2;
}
if(canonicalMode&&inspect==='wetland'){
 const p=islesMode?{east:338,north:451}:{east:390,north:247};
 const y=supportAt(p.east,p.north);
 if(y===undefined||worldBlocked(p.east,p.north,y,.28,1.8))throw Error('Wetland view lacks real support');
 foot={...p,height:y};yaw=0;
}
let walked=0,rejected=0,last=performance.now();
const keys=new Set<string>();const look=createDesktopLook(renderer.domElement,()=>!airborne,(dx,dy)=>{yaw+=dx;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy));});
const sweep=(a:GoalBFloatingGardenFlightPoint,b:GoalBFloatingGardenFlightPoint,r:number,h:number)=>{
 const samples=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)/.07));
 for(let i=1;i<=samples;i++){const t=i/samples;if(worldBlocked(a.east+(b.east-a.east)*t,a.north+(b.north-a.north)*t,a.height+(b.height-a.height)*t,r,h))return 'fixture-scene-collision';}
};
const observation=canonicalMode&&dome?createGardenObservation(gardenObservationStations(dome.route,dome.anchors)):undefined;
const practice=canonicalMode&&isles?createLocalFlightPractice(gardenGlideGates(isles.islands.launch),true):undefined;
const markers=buildLocalActivityMarkers(observation?.stations??[],practice?.gates??[]);scene.add(markers.group);
const flight=isles?createGoalBFloatingGardenFlight({supportHeightAt:isles.supportHeightAt,landingHeightAt:isles.landingHeightAt,
 blocked:worldBlocked,contains,sweep,recoveryAt:()=>({east:80,north:64,height:supportAt(80,64)??height})}):undefined;
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}resize();addEventListener('resize',resize);
addEventListener('blur',()=>keys.clear());
function action(code:string){
 if(code==='KeyR'&&!airborne){observation?.reset();practice?.reset();return;}
 if(code==='KeyE'&&!airborne&&dome){observation?.observe(foot);return;}
 if(code==='KeyE'&&!airborne&&isles&&flight){
  const launch=isles.islands.launch;
  if(Math.hypot(foot.east-launch.east,foot.north-launch.north)>.23||Math.abs(foot.height-launch.height)>.08)return;
  const next={east:foot.east+Math.sin(launch.heading)*.7,north:foot.north+Math.cos(launch.heading)*.7,height:foot.height};
  const drop=foot.height-(isles.landingHeightAt(next.east,next.north)??Infinity);
  if(flight.launch({...foot,heading:launch.heading,claimed:true,speed:15,drop,pathClear:!sweep(foot,next,.28,1.8)})){
    airborne=true;yaw=launch.heading;pitch=-.1;practice?.start(foot);
  }
 }
}
addEventListener('keydown',event=>{
 if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight'].includes(event.code)){keys.add(event.code);event.preventDefault();}
 if(!event.repeat)action(event.code);
});
addEventListener('keyup',event=>keys.delete(event.code));
document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(button=>{
 const code=button.dataset.hold!;button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);keys.add(code);});
 const release=()=>keys.delete(code);button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
});
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button=>button.addEventListener('click',()=>action(button.dataset.action!)));
function walk(east:number,north:number){
 const from=foot,steps=Math.max(1,Math.ceil(Math.hypot(east-from.east,north-from.north)/.07));let y=from.height;
 for(let i=1;i<=steps;i++){
  const e=from.east+(east-from.east)*i/steps,n=from.north+(north-from.north)*i/steps;
  const surface=world.surfaceAt(e,n,y);
  if(!surface||Math.abs(surface.height-y)>.42||worldBlocked(e,n,surface.height,.28,1.8)||!contains({east:e,north:n,height:surface.height})){rejected++;return;}
  y=surface.height;
 }
 walked+=Math.hypot(east-from.east,north-from.north);foot={east,north,height:y};
}
let disposed=false,raf=0;
function frame(now:number){
 const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
 if(!airborne)yaw+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*dt*1.8;
 if(airborne&&flight){
  const state=flight.advance(dt,{pitch:keys.has('KeyS')?-.45:keys.has('KeyW')?.35:0,turn:Number(keys.has('KeyD'))-Number(keys.has('KeyA'))});
  if(state){foot={east:state.east,north:state.north,height:state.height};yaw=state.heading;airborne=state.phase!=='landed';practice?.update(foot,dt,airborne,state.recovered,state.phase==='landed'&&state.touchdown==='soft'&&Math.hypot(foot.east-380,foot.north-360)<=GARDEN_GLIDE_LANDING_RADIUS);}
 }else{
  const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),s=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
  if(f||s){const d=dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?10:4.2)/Math.hypot(f,s);
    walk(foot.east+d*(f*Math.sin(yaw)+s*Math.cos(yaw)),foot.north+d*(f*Math.cos(yaw)-s*Math.sin(yaw)));
  }
 }
 camera.position.set(foot.east,foot.height+1.65,-foot.north);
 camera.lookAt(foot.east+Math.sin(yaw)*Math.cos(pitch),foot.height+1.65+Math.sin(pitch),-foot.north-Math.cos(yaw)*Math.cos(pitch));
 sky?.fitCamera(camera);
 renderer.render(scene,camera);status.value=(islesMode?'浮岛区':'生态温室区')+' · '+foot.east.toFixed(1)+' / '+foot.north.toFixed(1)+' / '+foot.height.toFixed(1);
 const guide=document.querySelector<HTMLElement>('#glide-guide')!;
 const target=isles?.pois.anchors.glideRing,remaining=target?Math.hypot(foot.east-target.east,foot.north-target.north):undefined;
 const fs=flight?.snapshot();
 if(airborne&&remaining!==undefined){
   guide.hidden=false;
   guide.textContent='距落环 '+remaining.toFixed(1)+' m · '+(remaining<=GARDEN_GLIDE_APPROACH_DISTANCE?'现在按住 S 浅俯冲':'保持平飞，接近11米时按 S');
 }else if(fs?.phase==='landed'&&remaining!==undefined){
   guide.hidden=false;guide.textContent=fs.recovered?'已安全回收，未命中落环':remaining<=GARDEN_GLIDE_LANDING_RADIUS?'已落入原3.5m目标圆盘':'落地，距环 '+remaining.toFixed(1)+' m';
 }else{guide.hidden=true;}
 const activity=document.querySelector<HTMLElement>('#activity')!;
 const observationState=observation?.snapshot(),practiceState=practice?.snapshot();
 activity.textContent=observationState?'生态观察 '+observationState.count+'/3 · '+(observation?.near(foot)?.label??'前往金色观察标记')+' · E 观察 / R 重置':practiceState?'滑翔练习 '+practiceState.count+'/3 · '+(practiceState.complete?'成功着陆':practiceState.active?'穿过青色环':'可重试'):'';
 document.dispatchEvent(new CustomEvent('goal-b-garden-frame',{detail:{foot,yaw,airborne,walked,rejected,observation:observationState,observationStations:observation?.stations,practice:practiceState,flight:flight?.snapshot(),stair:isles?.islands.stair,landing:isles?.islands.landing,launch:isles?.islands.launch,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,fixture:!canonicalMode,launchInspect:!!launchInspect,appearance,groveCount:groves?.placements.length??0,plantModules:domeArt?.beds.length??0,wetland:wetland?{reeds:wetland.reeds,pillars:wetland.pillars,groundCover:wetland.groundCover,level:wetland.level,maxDepth:wetland.maxDepth}:undefined,terrainRevision:terrain?.sampler.revision,terrainSeed:terrain?.sampler.seed}}));
 if(!disposed)raf=requestAnimationFrame(frame);
}
raf=requestAnimationFrame(frame);

// B-R05: loopback-only read-only capture hook for the two legacy garden landing domains.
// Review behavior is unchanged unless ?bCapture=1 is passed on localhost.
if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).has('bCapture')){
  void import('./legacy-capture-adapter').then(({installLegacyCapture})=>installLegacyCapture({
    scene,camera,renderer,
    grid:{heightAt:(east,north)=>terrain?.supportAt(east,north)??NaN},
    presence:{},
    supportAt:()=>null,
    canEnter:()=>false,
    scenery:{blocked:()=>false},districts:{blocked:()=>false},forest:{blocked:()=>false},streetscape:{blocked:()=>false},
    foot:()=>({east:foot.east,north:foot.north,height:foot.height,yaw}),
    worldDomains:()=>[],
    domainSupport:(east,north)=>({height:terrain?.supportAt(east,north),revision:terrain?.sampler.revision,seed:terrain?.sampler.seed}),
    diagnostics:()=>({room:islesMode?'alien-garden-isles':'alien-garden-dome',canonical:canonicalMode,appearance}),
  }));
}

addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
addEventListener('pagehide',()=>{if(disposed)return;disposed=true;cancelAnimationFrame(raf);keys.clear();look.release();observation?.dispose();practice?.dispose();markers.dispose();flight?.dispose();wetland?.dispose();groves?.dispose();domeArt?.dispose();domeArtKit?.dispose();
 const gs=new Set<import('three').BufferGeometry>(),ms=new Set<import('three').Material>();
 domeTreeOwner.traverse(o=>{const m=o as Mesh;if(m.isMesh){gs.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])ms.add(mat);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());domeTreeOwner.clear();
 domeSky?.dispose();world.dispose();terrain?.dispose();floor?.geometry.dispose();floor?.material.dispose();renderer.dispose();});
