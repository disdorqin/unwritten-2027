import {AmbientLight,Box3,Color,DirectionalLight,Group,HemisphereLight,InstancedMesh,Matrix4,OrthographicCamera,PerspectiveCamera,Scene,Vector3,WebGLRenderer} from 'three';
import {gardenArtNames,loadGardenArtKit,buildGardenPlantBed} from './goal-b-garden-art-kit';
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
 renderer.setSize(900,900);renderer.setScissorTest(true);document.body.append(renderer.domElement);
 for(const [i,name] of gardenArtNames.entries()){
  const x=i%3*300,row=Math.floor(i/3),scene=new Scene();scene.background=new Color('#31483b');light(scene);
  const root=new Group(),model=kit.models.get(name)!.clone(true);root.add(model);scene.add(root);root.updateMatrixWorld(true);
  const b=new Box3().setFromObject(root),s=b.getSize(new Vector3());model.position.sub(b.getCenter(new Vector3()));root.scale.setScalar(1.75/Math.max(s.x,s.y,s.z));
  const cam=new OrthographicCamera(-1.22,1.22,1.22,-1.22,.01,100);cam.position.set(3,2.4,4);cam.lookAt(0,0,0);
  renderer.setViewport(x,(2-row)*300,300,300);renderer.setScissor(x,(2-row)*300,300,300);renderer.render(scene,cam);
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
 // Explicit exact old crop instance transforms. Do not affect other garden,
 // residence, dream or potting-bench instances sharing these batches.
 if(mode==='sample'){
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
 const camera=new PerspectiveCamera(63,1280/800,.09,850);
 const pose=params.get('pose')??'entry';
 const foot=pose==='near'?{x:39,z:-26.1,y:0}:{x:39,z:-22.15,y:0};
 if(host.floorAt(foot.x,foot.z)===undefined||host.obstructs(foot.x,foot.z,foot.y,.28))throw Error('Sample camera foot lacks real support');
 camera.position.set(foot.x,1.65,foot.z);
 camera.lookAt(pose==='near'?36.4:39,pose==='near'?1.18:1.46,pose==='near'?-28.5:-30);
 renderer.render(scene,camera);
 document.body.dataset.evidence=JSON.stringify({mode,pose,foot,masked:oldMatrices.length,placements:beds.reduce((n,b)=>n+b.roots.length,0),draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,authority:false});
 disposeScene=()=>{beds.forEach(b=>b.dispose());for(const p of oldMatrices){p.mesh.setMatrixAt(p.index,p.matrix);p.mesh.instanceMatrix.needsUpdate=true;}city.dispose();};
}
document.body.dataset.ready='true';
addEventListener('pagehide',()=>{disposeScene();kit.dispose();renderer.dispose();});
