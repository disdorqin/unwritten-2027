import * as THREE from 'three';
import {createGoalADomainHost} from '../voxel-tavern/town-blockout/alien-world/geometry/goal-a-domain-host.js';
import {supportAtRegion} from '../voxel-tavern/town-blockout/alien-world/geometry/goal-a-region.js';
import {isBodyBlocked} from '../voxel-tavern/town-blockout/alien-world/geometry/collision.js';

const host=createGoalADomainHost(8),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.1,1400);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(1);renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
document.body.append(renderer.domElement);
const ambient=new THREE.HemisphereLight('#c2d1d1','#342c27',1.75),key=new THREE.DirectionalLight('#ffd7aa',3.2),fill=new THREE.DirectionalLight('#81b6c8',.7);
key.position.set(-180,260,130);fill.position.set(240,120,-220);scene.add(ambient,key,fill);
const textures=new Map<string,THREE.Texture>();
const prefix='/images/goal-world/alien-world/polyhaven-ground-textures/';
async function texture(file:string){
 let t=textures.get(file);if(t)return t;
 t=await new THREE.TextureLoader().loadAsync(prefix+file);
 t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.NearestFilter;
 textures.set(file,t);return t;
}
const views={
 landingOutside:{id:'alien-red-landing',foot:[80,80],look:[80,96,6]},
 landingInside:{id:'alien-red-landing',foot:[80,92],look:[72.2,93.8,2.5]},
 landingComms:{id:'alien-red-landing',foot:[87.8,92],look:[87.8,94.8,3.0]},
 quarryOutside:{id:'alien-red-quarry',foot:[390,362],look:[390,380,6]},
 quarryPlant:{id:'alien-red-quarry',foot:[386,375],look:[382,377.8,3.1]},
 quarryTerminal:{id:'alien-red-quarry',foot:[397.8,382],look:[397.8,385.5,2.8]},
 quarryBench:{id:'alien-red-quarry',foot:[380,382.5],look:[380,384.5,2.1]},
 relayOutside:{id:'alien-signal-relay',foot:[376,360],look:[376,340,6]},
 relayConsole:{id:'alien-signal-relay',foot:[376.75,342.75],look:[378.3,342.94,1.4]},
 observatoryOutside:{id:'alien-signal-observatory',foot:[240,220],look:[240,240,4]},
 observatoryChart:{id:'alien-signal-observatory',foot:[240,236],look:[240,240,1.65]},
} as const;
async function review(name:keyof typeof views){
 const v=views[name],old=host.currentScene();
 if(old?.domain.id!==v.id){
  if(old)scene.remove(old.root);
  const prepared=host.prepare(v.id,8);if(prepared.status!=='ready')throw Error(JSON.stringify(prepared));
  const region=host.currentScene()!;
  scene.add(region.root);
  const red=region.domain.planetId==='red-gravel';
  scene.background=new THREE.Color(red?'#a37e62':'#111923');scene.fog=new THREE.FogExp2(red?'#947760':'#242b35',.00125);
  const terrain=region.root.children.find(o=>o.name.includes(':terrain:')) as THREE.Mesh;
  const road=region.root.getObjectByName('protected-walkable-route') as THREE.Mesh;
  (terrain.material as THREE.MeshStandardMaterial).map=await texture(red?'rock_ground_diff_64.png':'rocks_ground_06_diff_64.png');
  (road.material as THREE.MeshStandardMaterial).map=await texture(red?'sand_01_diff_64.png':'aerial_grass_rock_diff_64.png');
  (terrain.material as THREE.MeshStandardMaterial).needsUpdate=true;(road.material as THREE.MeshStandardMaterial).needsUpdate=true;
 }
 const region=host.currentScene()!,[e,n]=v.foot,p=supportAtRegion(region,e,n);
 if(!p||isBodyBlocked(region.colliders,e,p.height,-n))throw Error('review position unsupported or blocked: '+name);
 const [le,ln,dy]=v.look;
 const poi=region.domain.pois.find(p=>p.kind==='building')!;
 camera.position.set(e,p.height+1.67,-n);camera.lookAt(le,region.sampler.sample(poi.east,poi.north).height+dy,-ln);
 renderer.render(scene,camera);
 return {name,domain:v.id,foot:{east:e,north:n,height:p.height},calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
}
Object.assign(window,{goalAArtReview:review});
window.addEventListener('pagehide',()=>{host.dispose();textures.forEach(t=>t.dispose());renderer.dispose()},{once:true});
