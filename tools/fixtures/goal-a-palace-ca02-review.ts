import {AmbientLight,Color,FogExp2,Group,PerspectiveCamera,PointLight,Scene,WebGLRenderer} from 'three';
import {createUndergroundPalaceShell} from './underground-palace-d-shell-snapshot.js';
import {r30DeepFrames,r30LayerWorld} from '../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.js';
import {mountR30PalaceCa02Props} from '../voxel-tavern/town-blockout/town-c-r30-palace-ca02-props.js';
const scene=new Scene();scene.background=new Color(0x202731);scene.fog=new FogExp2(0x202731,.008);
const root=new Group();scene.add(root,new AmbientLight(0x99a1b5,.72));
const frame=r30DeepFrames.minus190,palace=createUndergroundPalaceShell();
palace.group.position.set(frame.worldOffset.east,frame.worldOffset.height,-frame.worldOffset.north);palace.group.rotation.y=frame.yaw;root.add(palace.group);
const props=mountR30PalaceCa02Props(root,frame,(east,north,radius=.27,height=1.8)=>{
  const floor=palace.floorAt(east,north);if(floor===undefined||height>1.8||!palace.canStand(east,north,radius))return;
  return {floor,clearance:1.8};
});
if(props.kind!=='ready')throw Error(props.reason);
const camera=new PerspectiveCamera(67,innerWidth/innerHeight,.05,110),lamp=new PointLight(0xffd9b1,35,22,2);
camera.add(lamp);scene.add(camera);
const renderer=new WebGLRenderer({antialias:false,powerPreference:'low-power'});renderer.setSize(innerWidth,innerHeight);document.body.append(renderer.domElement);
let frames=0,view='';
function setView(id:string){const site=props.sites.find(x=>x.id===id);if(!site)return false;
 const eye=r30LayerWorld(frame,{east:site.east+1.7,north:site.north-2.15,height:site.floor+1.58});
 const target=r30LayerWorld(frame,{east:site.east,north:site.north,height:site.floor+.65});
 camera.position.set(eye.east,eye.height,-eye.north);camera.lookAt(target.east,target.height,-target.north);view=id;return true;}
function tick(){renderer.render(scene,camera);frames++;requestAnimationFrame(tick)}requestAnimationFrame(tick);
Object.assign(window,{palaceCa02Review:{setView,inspect:()=>({view,frames,sites:props.sites.length,prototypes:props.group.userData.assetDescriptor.prototypes.length,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles})}});
window.addEventListener('beforeunload',()=>{props.dispose();palace.dispose()});
