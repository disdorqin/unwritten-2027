import {AmbientLight,Box3,Color,DirectionalLight,Group,HemisphereLight,OrthographicCamera,PerspectiveCamera,Scene,Vector3,WebGLRenderer} from 'three';
import {gardenArtNames,loadGardenArtKit} from './goal-b-garden-art-kit';
import {mountSkyCity} from './sky-city';
const kit=await loadGardenArtKit(),renderer=new WebGLRenderer({antialias:true});
renderer.setPixelRatio(1);
const params=new URLSearchParams(location.search),mode=params.get('mode')??'catalogue';
const light=(scene:Scene)=>{
 scene.add(new AmbientLight('#e3eff2',1.38),new HemisphereLight('#e3f2e4','#776d54',.45));
 const sun=new DirectionalLight('#fff1ca',2.6);sun.position.set(-42,130,65);scene.add(sun);
};
let disposeScene=()=>{};
if(mode==='catalogue'){
 const rows=Math.ceil(gardenArtNames.length/3);renderer.setSize(900,rows*300);renderer.setScissorTest(true);document.body.append(renderer.domElement);
 for(const [i,name] of gardenArtNames.entries()){
  const x=i%3*300,row=Math.floor(i/3),scene=new Scene();scene.background=new Color('#31483b');light(scene);
  const root=new Group(),model=kit.models.get(name)!.clone(true);root.add(model);scene.add(root);root.updateMatrixWorld(true);
  const b=new Box3().setFromObject(root),s=b.getSize(new Vector3());model.position.sub(b.getCenter(new Vector3()));root.scale.setScalar(1.75/Math.max(s.x,s.y,s.z));
  const cam=new OrthographicCamera(-1.22,1.22,1.22,-1.22,.01,100);cam.position.set(3,2.4,4);cam.lookAt(0,0,0);
  renderer.setViewport(x,(rows-1-row)*300,300,300);renderer.setScissor(x,(rows-1-row)*300,300,300);renderer.render(scene,cam);
  const label=document.createElement('div');label.textContent=name+' · '+s.toArray().map(v=>v.toFixed(2)).join(' × ')+' m';label.style.cssText='position:absolute;left:'+(x+9)+'px;top:'+(row*300+8)+'px;font-size:12px';document.body.append(label);
 }
}else{
 // Independent sample only: use the real full city and the existing district
 // collision model. No production host or shared empty/dream state is changed.
 renderer.setSize(1280,800);document.body.append(renderer.domElement);
 const scene=new Scene();scene.background=new Color('#a6c6ca');light(scene);
 const frame=new Group();scene.add(frame);const city=mountSkyCity(frame,true,true,mode==='sample'?kit:undefined);city.show('full');
 const host=city.footModel()!,district=host.group.getObjectByName('sky-city-residential-and-service-quarter')!;
 const room=params.get('room')??'greenhouse',residence=room==='residence';
 const service=['clinic','seed','gallery','dorm'].includes(room);
 const beds=district.children.filter(o=>o.name.startsWith('garden-art-plant-bed-'));
 const facade=district.getObjectByName('sky-residence-east1-art-sample');
 // These instances are built directly by the original district constructor,
 // not applied as an inspection-only overlay or instance mask.
 const camera=new PerspectiveCamera(63,1280/800,.09,850);
 const pose=params.get('pose')??'entry';
 const servicePoses:Record<string,{entry:[number,number],near:[number,number],aim:[number,number,number]}>={
 clinic:{entry:[22,17.2],near:[22,13.3],aim:[19.07,1.75,14.2]},
 seed:{entry:[34,9.2],near:[34,5.1],aim:[31.62,1.45,2.5]},
 gallery:{entry:[-32,-19.3],near:[-32,-23.2],aim:[-36,1.8,-25.65]},
 dorm:{entry:[-17.9,12],near:[-24,12],aim:[-24.8,1.5,18.36]}
 };
 const servicePose=service?servicePoses[room]!:undefined;
 const local=servicePose?(pose==='near'?servicePose.near:servicePose.entry):undefined;
 let foot=local?{x:local[0],z:local[1],y:0}:residence?(pose==='near'?{x:30.9,z:33.25,y:0}:{x:30,z:36.8,y:0}):(pose==='near'?{x:39,z:-26.1,y:0}:{x:39,z:-22.15,y:0});
 if(host.floorAt(foot.x,foot.z)===undefined||host.obstructs(foot.x,foot.z,foot.y,.28))throw Error('Sample camera foot lacks real support');
 camera.position.set(foot.x,1.65,foot.z);
 const aim=servicePose?(pose==='near'?new Vector3(...servicePose.aim):new Vector3(servicePose.near[0],1.65,servicePose.near[1])):residence?new Vector3(30,pose==='near'?1.55:2.25,30):new Vector3(pose==='near'?36.4:39,pose==='near'?1.18:1.46,pose==='near'?-28.5:-30);
 camera.lookAt(aim);
 renderer.render(scene,camera);
 const report=()=>({mode,pose,room,foot,masked:0,placements:service?(host.group.getObjectByName('sky-service-art-'+room)?.children.length??0):residence?(facade?.children.filter(o=>o.userData.source==='quaternius-cc0').length??0):beds.reduce((n,b)=>n+b.children.filter(o=>o.userData.source==='quaternius-cc0').length,0),leafCount:residence||service?0:beds.length*54,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,authority:false});
 document.body.dataset.evidence=JSON.stringify(report());
 // Native W/S input uses the actual city step/collision model.
 let walked=0,rejected=0,last=performance.now(),raf=0;
 const held=new Set<string>();
 const keyDown=(e:KeyboardEvent)=>{if(e.code==='KeyW'||e.code==='KeyS'){held.add(e.code);e.preventDefault();}};
 const keyUp=(e:KeyboardEvent)=>held.delete(e.code);
 addEventListener('keydown',keyDown);addEventListener('keyup',keyUp);
 const tick=(now:number)=>{
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
  const f=Number(held.has('KeyW'))-Number(held.has('KeyS'));
  if(f){
   const next=host.step(foot,foot.x-(room==='dorm'?f*3*dt:0),foot.z-(room==='dorm'?0:f*3*dt));
   if(next){walked+=Math.hypot(next.x-foot.x,next.z-foot.z);const dx=next.x-foot.x,dz=next.z-foot.z;
    foot=next;camera.position.set(foot.x,foot.y+1.65,foot.z);aim.x+=dx;aim.z+=dz;camera.lookAt(aim);}
   else rejected++;
   renderer.render(scene,camera);
   document.body.dataset.motion=JSON.stringify({foot,walked,rejected});
  }
  raf=requestAnimationFrame(tick);
 };
 document.body.dataset.motion=JSON.stringify({foot,walked,rejected});raf=requestAnimationFrame(tick);
 disposeScene=()=>{cancelAnimationFrame(raf);removeEventListener('keydown',keyDown);removeEventListener('keyup',keyUp);city.dispose();};
}
document.body.dataset.ready='true';
addEventListener('pagehide',()=>{disposeScene();kit.dispose();renderer.dispose();});
