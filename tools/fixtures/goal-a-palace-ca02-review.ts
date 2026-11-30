import {AmbientLight,Color,FogExp2,Group,PerspectiveCamera,PointLight,Scene,Vector3,WebGLRenderer} from 'three';
import {createUndergroundPalaceShell} from './underground-palace-d-shell-snapshot.js';
import {r30DeepFrames,r30LayerWorld} from '../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.js';
import {mountR30PalaceCa02Props} from '../voxel-tavern/town-blockout/town-c-r30-palace-ca02-props.js';
import {mountR30PalacePatternPractice} from '../voxel-tavern/town-blockout/town-c-r30-palace-pattern-practice.js';
const scene=new Scene();scene.background=new Color(0x202731);scene.fog=new FogExp2(0x202731,.008);
const root=new Group();scene.add(root,new AmbientLight(0x99a1b5,.72));
const frame=r30DeepFrames.minus190,palace=createUndergroundPalaceShell();
palace.group.position.set(frame.worldOffset.east,frame.worldOffset.height,-frame.worldOffset.north);palace.group.rotation.y=frame.yaw;root.add(palace.group);
const props=mountR30PalaceCa02Props(root,frame,(east,north,radius=.27,height=1.8)=>{
  const floor=palace.floorAt(east,north);if(floor===undefined||height>1.8||!palace.canStand(east,north,radius))return;
  return {floor,clearance:1.8};
});
if(props.kind!=='ready')throw Error(props.reason);
const practice=mountR30PalacePatternPractice(root,frame,(east,north,radius=.27,height=1.8)=>{
  const floor=palace.floorAt(east,north);if(floor===undefined||height>1.8||!palace.canStand(east,north,radius))return;
  return {floor,clearance:1.8};
});
if(practice.kind!=='ready')throw Error(practice.reason);
const camera=new PerspectiveCamera(67,innerWidth/innerHeight,.05,110),lamp=new PointLight(0xffd9b1,35,22,2);
camera.add(lamp);scene.add(camera);
const renderer=new WebGLRenderer({antialias:false,powerPreference:'low-power'});renderer.setSize(innerWidth,innerHeight);document.body.append(renderer.domElement);
const hud=document.createElement('div');hud.id='palace-pattern-review-hud';hud.style.cssText='position:fixed;left:20px;bottom:20px;max-width:600px;padding:12px 16px;background:#1b201ee8;border:1px solid #baa976;color:#f3f0e7;font:16px/1.45 system-ui,sans-serif;white-space:pre-line;pointer-events:none;display:none';document.body.append(hud);
let frames=0,view='',lastResult='尚未操作',lastKey='',lastViewAtKey='';
function updateHud(){if(view!=='pattern-practice'&&view!=='pattern-off-axis'){hud.style.display='none';return}hud.style.display='block';const state=practice.getState();hud.textContent=`${state.message}\nE开始/确认；A/D旋转纹样；R重玩；Esc取消\n反馈：${lastResult}`;}
function setPatternView(offAxis=false){
 const point=practice.local,eye=r30LayerWorld(frame,{east:point.east+1.55,north:point.north-1.65,height:point.height+1.62});
 const target=r30LayerWorld(frame,{east:point.east,north:point.north,height:point.height+.95+(offAxis?1.6:0)});
 camera.position.set(eye.east,eye.height,-eye.north);camera.lookAt(target.east,target.height,-target.north);view=offAxis?'pattern-off-axis':'pattern-practice';updateHud();return true;
}
function setView(id:string){hud.style.display='none';if(id==='pattern-practice')return setPatternView();if(id==='pattern-off-axis')return setPatternView(true);const site=props.sites.find(x=>x.id===id);if(!site)return false;
 const eye=r30LayerWorld(frame,{east:site.east+1.7,north:site.north-2.15,height:site.floor+1.58});
 const target=r30LayerWorld(frame,{east:site.east,north:site.north,height:site.floor+.65});
 camera.position.set(eye.east,eye.height,-eye.north);camera.lookAt(target.east,target.height,-target.north);view=id;return true;}
function press(action:'start'|'left'|'right'|'confirm'|'reset'|'cancel'){
 camera.updateMatrixWorld(true);const p=practice.world,aim=new Vector3(p.east,p.height+.95,-p.north).sub(camera.position).normalize(),facing=camera.getWorldDirection(new Vector3()).dot(aim)>.999;
 const state=practice.press(action,{...practice.world,domainId:'underground/palace'},facing);lastResult=state?state.message:'未满足同域脚点、范围或瞄准条件';updateHud();return state;
}
addEventListener('keydown',e=>{lastKey=e.key;lastViewAtKey=view;if(view!=='pattern-practice'&&view!=='pattern-off-axis')return;const k=e.key.toLowerCase();if(k==='e')press(practice.getState().status==='idle'?'start':'confirm');else if(k==='a')press('left');else if(k==='d')press('right');else if(k==='r')press('reset');else if(k==='escape')press('cancel');else return;e.preventDefault()});
function tick(){renderer.render(scene,camera);frames++;requestAnimationFrame(tick)}requestAnimationFrame(tick);
Object.assign(window,{palaceCa02Review:{setView,press,inspect:()=>({view,frames,sites:props.sites.length,prototypes:props.group.userData.assetDescriptor.prototypes.length,pattern:practice.getState(),patternFeedback:lastResult,lastKey,lastViewAtKey,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles})}});
window.addEventListener('beforeunload',()=>{practice.dispose();props.dispose();palace.dispose()});
