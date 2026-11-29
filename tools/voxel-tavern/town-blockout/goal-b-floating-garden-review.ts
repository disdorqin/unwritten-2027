import {AmbientLight,Color,DirectionalLight,Fog,Group,HemisphereLight,Mesh,MeshLambertMaterial,PerspectiveCamera,PlaneGeometry,Scene,WebGLRenderer} from 'three';
import {createDesktopLook} from './desktop-look';
import {buildGoalBFloatingGardenDome} from './goal-b-floating-garden-dome';
import {buildGoalBFloatingGardenScene} from './goal-b-floating-garden-scene';
import {createGoalBFloatingGardenFlight,type GoalBFloatingGardenFlightPoint} from './goal-b-floating-garden-flight';

// Independent review fixture ONLY: no terrain generator, registry, live
// transfer, inventory or server authority. Production must inject GA21.
const islesMode=new URL(location.href).searchParams.get('room')==='isles';
const height=islesMode?45:18;
const contains=({east,north}:GoalBFloatingGardenFlightPoint)=>east>=.3&&east<=511.7&&north>=.3&&north<=511.7;
const supportAt=(e:number,n:number)=>e>=0&&e<=512&&n>=0&&n<=512?height:undefined;
const groundBlocked=(e:number,n:number,y:number)=>supportAt(e,n)===undefined||y<height-.18;
const dome=islesMode?undefined:buildGoalBFloatingGardenDome({supportAt,blocked:groundBlocked});
const isles=islesMode?await buildGoalBFloatingGardenScene({supportAt,blocked:groundBlocked}):undefined;
const world=dome??isles!;
const scene=new Scene();scene.background=new Color('#acd3cb');scene.fog=new Fog('#acd3cb',210,620);scene.add(world.group);
const floor=new Mesh(new PlaneGeometry(512,512),new MeshLambertMaterial({color:'#899c75'}));floor.rotation.x=-Math.PI/2;floor.position.set(256,height,-256);floor.name='explicit-review-flat-fixture';scene.add(floor);
scene.add(new AmbientLight('#e0f2df',1.1),new HemisphereLight('#d6e7e2','#74734a',1.0));
const sunlight=new DirectionalLight('#ffebbd',2.0);sunlight.position.set(-90,180,60);scene.add(sunlight);
const renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.domElement.tabIndex=0;document.body.append(renderer.domElement);
const camera=new PerspectiveCamera(66,1,.06,850);const status=document.querySelector<HTMLOutputElement>('#status')!;
let foot:GoalBFloatingGardenFlightPoint={east:64,north:64,height},yaw=Math.PI/4,pitch=0,airborne=false;
let walked=0,rejected=0,last=performance.now();
const keys=new Set<string>();const look=createDesktopLook(renderer.domElement,()=>!airborne,(dx,dy)=>{yaw+=dx;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy));});
const sweep=(a:GoalBFloatingGardenFlightPoint,b:GoalBFloatingGardenFlightPoint,r:number,h:number)=>{
 const samples=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)/.07));
 for(let i=1;i<=samples;i++){const t=i/samples;if(world.blocked(a.east+(b.east-a.east)*t,a.north+(b.north-a.north)*t,a.height+(b.height-a.height)*t,r,h))return 'fixture-scene-collision';}
};
const flight=isles?createGoalBFloatingGardenFlight({supportHeightAt:isles.supportHeightAt,landingHeightAt:isles.landingHeightAt,
 blocked:isles.blocked,contains,sweep,recoveryAt:()=>({east:80,north:64,height})}):undefined;
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}resize();addEventListener('resize',resize);
addEventListener('blur',()=>keys.clear());
addEventListener('keydown',event=>{
 if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(event.code)){keys.add(event.code);event.preventDefault();}
 if(event.code==='KeyE'&&!event.repeat&&!airborne&&isles&&flight){
  const launch=isles.islands.launch;
  if(Math.hypot(foot.east-launch.east,foot.north-launch.north)>.23||Math.abs(foot.height-launch.height)>.08)return;
  const next={east:foot.east+Math.sin(launch.heading)*.7,north:foot.north+Math.cos(launch.heading)*.7,height:foot.height};
  const drop=foot.height-(isles.landingHeightAt(next.east,next.north)??Infinity);
  if(flight.launch({...foot,heading:launch.heading,claimed:true,speed:15,drop,pathClear:!sweep(foot,next,.28,1.8)})){
    airborne=true;yaw=launch.heading;pitch=-.1;
  }
 }
});
addEventListener('keyup',event=>keys.delete(event.code));
function walk(east:number,north:number){
 const from=foot,steps=Math.max(1,Math.ceil(Math.hypot(east-from.east,north-from.north)/.07));let y=from.height;
 for(let i=1;i<=steps;i++){
  const e=from.east+(east-from.east)*i/steps,n=from.north+(north-from.north)*i/steps;
  const surface=world.surfaceAt(e,n,y);
  if(!surface||Math.abs(surface.height-y)>.42||world.blocked(e,n,surface.height,.28,1.8)||!contains({east:e,north:n,height:surface.height})){rejected++;return;}
  y=surface.height;
 }
 walked+=Math.hypot(east-from.east,north-from.north);foot={east,north,height:y};
}
function frame(now:number){
 const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
 if(airborne&&flight){
  const state=flight.advance(dt,{pitch:keys.has('KeyS')?-.45:keys.has('KeyW')?.35:0,turn:Number(keys.has('KeyD'))-Number(keys.has('KeyA'))});
  if(state){foot={east:state.east,north:state.north,height:state.height};yaw=state.heading;airborne=state.phase!=='landed';}
 }else{
  const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),s=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
  if(f||s){const d=dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?10:4.2)/Math.hypot(f,s);
    walk(foot.east+d*(f*Math.sin(yaw)+s*Math.cos(yaw)),foot.north+d*(f*Math.cos(yaw)-s*Math.sin(yaw)));
  }
 }
 camera.position.set(foot.east,foot.height+1.65,-foot.north);
 camera.lookAt(foot.east+Math.sin(yaw)*Math.cos(pitch),foot.height+1.65+Math.sin(pitch),-foot.north-Math.cos(yaw)*Math.cos(pitch));
 renderer.render(scene,camera);status.value=(islesMode?'浮岛区':'生态温室区')+' · '+foot.east.toFixed(1)+' / '+foot.north.toFixed(1)+' / '+foot.height.toFixed(1);
 document.dispatchEvent(new CustomEvent('goal-b-garden-frame',{detail:{foot,yaw,airborne,walked,rejected,flight:flight?.snapshot(),stair:isles?.islands.stair,landing:isles?.islands.landing,launch:isles?.islands.launch,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,fixture:true}}));
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('pagehide',()=>{look.release();flight?.dispose();world.dispose();floor.geometry.dispose();floor.material.dispose();renderer.dispose();});
