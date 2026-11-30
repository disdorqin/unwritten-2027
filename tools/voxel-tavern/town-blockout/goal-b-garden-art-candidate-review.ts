import {AmbientLight,Box3,Color,DirectionalLight,Group,HemisphereLight,InstancedMesh,Matrix4,OrthographicCamera,PerspectiveCamera,Scene,Vector3,WebGLRenderer} from 'three';
import {gardenArtNames,loadGardenArtKit,buildGardenPlantBed} from './goal-b-garden-art-kit';
import {mountSkyCity} from './sky-city';
import {buildSkyResidenceArt} from './goal-b-sky-residence-art';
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
 const frame=new Group();scene.add(frame);const city=mountSkyCity(frame);city.show('full');
 const host=city.footModel()!,district=host.group.getObjectByName('sky-city-residential-and-service-quarter')!;
 const oldMatrices:{mesh:InstancedMesh;index:number;matrix:Matrix4}[]=[];
 const beds:ReturnType<typeof buildGardenPlantBed>[]=[];
 const residence=params.get('room')==='residence';
 let facade:ReturnType<typeof buildSkyResidenceArt>|undefined;
 // Explicit exact old crop instance transforms. Do not affect other garden,
 // residence, dream or potting-bench instances sharing these batches.
 if(mode==='sample'&&!residence){
  const matrix=new Matrix4(),names=['ConeGeometry','OctahedronGeometry','SphereGeometry'];
  for(const side of [-1,1] as const)for(let i=0;i<6;i++){
   const x=39+side*2.7,z=-27-4+1.4+i*.83,h=[.58,1.02,.72,1.18,.64,.90][i]!;
   const points=[{type:names[i%3],x,y:.91+h/2,z},...Array.from({length:3},(_,j)=>({type:names[(i+j)%3],x:x+(j-1)*.19+((i+j)%2)*.045,y:.91+h*.68+j*.035,z:z+.12}))];
   for(const p of points){
    const batch=district.getObjectByName('sky-district-opaque-'+p.type) as InstancedMesh;
    let index=-1;
    for(let k=0;k<batch.count;k++){batch.getMatrixAt(k,matrix);const a=matrix.elements;
     if(Math.abs(a[12]!-p.x)<1e-4&&Math.abs(a[13]!-p.y)<1e-4&&Math.abs(a[14]!-p.z)<1e-4){index=k;break;}
    }
    if(index<0)throw Error('Existing crop sample no longer matches the exact frozen instance');
    batch.getMatrixAt(index,matrix);oldMatrices.push({mesh:batch,index,matrix:matrix.clone()});batch.setMatrixAt(index,new Matrix4().makeScale(0,0,0));batch.instanceMatrix.needsUpdate=true;
   }
  }
  for(const side of [-1,1] as const){
   const bed=buildGardenPlantBed(kit,39+side*2.7,-27,side);
   district.add(bed.group);beds.push(bed);
  }
 }
 if(mode==='sample'&&residence){
  facade=buildSkyResidenceArt(kit);district.add(facade.group);
  const batch=district.getObjectByName('sky-district-opaque-BoxGeometry') as InstancedMesh;
  const m=new Matrix4(),scale=new Vector3();
  for(let k=0;k<batch.count;k++){
   batch.getMatrixAt(k,m);const p=m.elements;scale.setFromMatrixScale(m);
   const isDoor=(Math.abs(p[14]!-30.14)<1e-4&&Math.abs(p[13]!-1.36)<1e-4&&Math.abs(p[12]!-30)<1e-4&&Math.abs(scale.x-2.02)<1e-4)
    ||(Math.abs(p[14]!-30.14)<1e-4&&Math.abs(p[13]!-1.35)<1e-4&&Math.abs(p[12]!-30)<1.0&&Math.abs(scale.x-.23)<1e-4)
    ||(Math.abs(p[14]!-30.18)<1e-4&&Math.abs(p[12]!-30)<1e-4&&Math.abs(scale.x-1.96)<1e-4)
    ||(Math.abs(p[14]!-30.20)<1e-4&&Math.abs(p[12]!-30.61)<1e-4&&Math.abs(scale.x-.15)<1e-4);
   if(isDoor){oldMatrices.push({mesh:batch,index:k,matrix:m.clone()});batch.setMatrixAt(k,new Matrix4().makeScale(0,0,0));}
  }
  batch.instanceMatrix.needsUpdate=true;
  if(oldMatrices.length!==12)throw Error('Closed door visual mask drift: '+oldMatrices.length);
 }
 const camera=new PerspectiveCamera(63,1280/800,.09,850);
 const pose=params.get('pose')??'entry';
 let foot=residence?(pose==='near'?{x:30.9,z:33.25,y:0}:{x:30,z:36.8,y:0}):(pose==='near'?{x:39,z:-26.1,y:0}:{x:39,z:-22.15,y:0});
 if(host.floorAt(foot.x,foot.z)===undefined||host.obstructs(foot.x,foot.z,foot.y,.28))throw Error('Sample camera foot lacks real support');
 camera.position.set(foot.x,1.65,foot.z);
 const aim=residence?new Vector3(30,pose==='near'?1.55:2.25,30):new Vector3(pose==='near'?36.4:39,pose==='near'?1.18:1.46,pose==='near'?-28.5:-30);
 camera.lookAt(aim);
 renderer.render(scene,camera);
 const report=()=>({mode,pose,room:residence?'residence':'greenhouse',foot,masked:oldMatrices.length,placements:beds.reduce((n,b)=>n+b.roots.length,0)+(facade?.roots.length??0),leafCount:beds.reduce((n,b)=>n+b.canopy.leafCount,0),draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,authority:false});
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
   const next=host.step(foot,foot.x,foot.z-f*3*dt);
   if(next){walked+=Math.hypot(next.x-foot.x,next.z-foot.z);const dx=next.x-foot.x,dz=next.z-foot.z;
    foot=next;camera.position.set(foot.x,foot.y+1.65,foot.z);aim.x+=dx;aim.z+=dz;camera.lookAt(aim);}
   else rejected++;
   renderer.render(scene,camera);
   document.body.dataset.motion=JSON.stringify({foot,walked,rejected});
  }
  raf=requestAnimationFrame(tick);
 };
 document.body.dataset.motion=JSON.stringify({foot,walked,rejected});raf=requestAnimationFrame(tick);
 disposeScene=()=>{cancelAnimationFrame(raf);removeEventListener('keydown',keyDown);removeEventListener('keyup',keyUp);facade?.dispose();beds.forEach(b=>b.dispose());for(const p of oldMatrices){p.mesh.setMatrixAt(p.index,p.matrix);p.mesh.instanceMatrix.needsUpdate=true;}city.dispose();};
}
document.body.dataset.ready='true';
addEventListener('pagehide',()=>{disposeScene();kit.dispose();renderer.dispose();});
