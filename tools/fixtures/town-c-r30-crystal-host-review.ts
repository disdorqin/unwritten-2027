import {AmbientLight,Color,FogExp2,Group,PerspectiveCamera,PointLight,Scene,Vector3,WebGLRenderer} from 'three';
import {mountWestCraterRoad} from '../voxel-tavern/town-blockout/town-za22-crater-road.js';
import {mountUndergroundDomainHost} from '../voxel-tavern/town-blockout/underground-domain-host.js';
import {crystalCavernPlan,crystalCavernTrailEast,crystalCavernTrailHeight,crystalCavernToWorld} from '../voxel-tavern/town-blockout/underground-crystal-cavern.js';
import {crystalLocal,r30CrystalDomain,crystalSideTrailNorth} from '../voxel-tavern/town-blockout/town-c-r30-crystal-support.js';
import {createUndergroundMineGate} from '../../src/presence/underground-mine-gate.js';
const scene=new Scene();scene.background=new Color(0x17232a);scene.fog=new FogExp2(0x17232a,.009);
const root=new Group();scene.add(root,new AmbientLight(0xa2cbdc,.88));
const road=mountWestCraterRoad(260,()=>10.7773);
let gate:ReturnType<typeof createUndergroundMineGate>|undefined,now=0,reviewStoneAtOrigin=true;
let foot:{playerId:string;domainId:string;east:number;north:number;height:number}|undefined;
let camera:PerspectiveCamera|undefined,lastObservation='idle',selectedCluster='15';
const hostResult=mountUndergroundDomainHost({parent:root,road,readAcceptedDomainFoot:()=>foot,
 crystalBridge:{acceptsFrame:()=>true,readGateStage:()=>gate?.state(),readLightBudget:()=>3,
  interaction:{readPlayerId:()=> 'review',isAimingAt(point){if(!camera)return false;const target=new Vector3(point.east,point.height,-point.north).sub(camera.position).normalize();return camera.getWorldDirection(new Vector3()).dot(target)>.999;},dispatch:()=>{}},
  // Review-only presentation receipt. Not a production star-stone authority.
  monkeySeat:{acceptsSite:()=>true,read:()=>({atOrigin:reviewStoneAtOrigin,resonant:true}),readPlayerId:()=> 'review',isAimingAt:()=>true,dispatch:()=>{}}}});
if(hostResult.kind!=='ready')throw Error(hostResult.reason);
const h=hostResult;
const ch=h.crystalHost!,c=ch.contract!;
h.mounted.sync();if(!ch.mounted)throw Error('crystal mount failed');
gate=createUndergroundMineGate({winch:c.winch,crystalSwitch:c.returnSwitch,readAcceptedFoot:()=>foot,
 passage:{mine:c.mine,crystal:c.crystal,isAtThreshold:c.isAtThreshold,supportsLanding:c.supportsLanding},
 encounter:{isSectionCleared:()=>true},now:()=>now,revealMs:1000});
foot={...c.winch,playerId:'review'};if(gate.openFromMine('review')!=='ajar')throw Error('gate failed');
now=1001;h.mounted.sync();foot={...c.mine,playerId:'review'};
const receipt=gate.resolveTraversal('review');if(!receipt)throw Error('gate receipt missing');
foot={...receipt.landing,playerId:'review'};h.mounted.sync();
camera=new PerspectiveCamera(70,innerWidth/innerHeight,.05,120);
const torch=new PointLight(0xc0f4ee,62,26,2);camera.add(torch);scene.add(camera);
const renderer=new WebGLRenderer({antialias:false,powerPreference:'low-power'});renderer.setSize(innerWidth,innerHeight);document.body.append(renderer.domElement);
const views:Record<string,{n:number;e?:number;lookN:number;lookE?:number;lookH?:number}>={
 entry:{n:-9.6,lookN:17},vestibule:{n:-6.2,lookN:9,lookH:1.6},grove:{n:4.8,lookN:12.5,lookH:.65},returnlever:{n:-7.8,lookN:-7.8,lookE:1.45,lookH:1.08},forest:{n:22,lookN:42,lookE:-8,lookH:4},
 overlook:{n:55,lookN:73,lookE:26,lookH:5},quay:{e:24.5,n:76,lookN:87,lookE:50,lookH:1.7},
 far:{n:91,lookN:105,lookE:22,lookH:5},
 'monkey-seat':{e:2.05,n:9.25,lookE:3.15,lookN:9.25,lookH:.46},
 'monkey-empty':{e:2.05,n:9.25,lookE:3.15,lookN:9.25,lookH:.46},
 'west-join':{e:8.8,n:56,lookE:-17,lookN:56,lookH:1.4},
 'west-approach':{e:-11,n:56,lookE:-25,lookN:crystalSideTrailNorth(-25)!,lookH:1.4},
 'west-bend':{e:-29.4,n:crystalSideTrailNorth(-29.4)!,lookE:-40,lookN:crystalSideTrailNorth(-40)!,lookH:1.4},
 'west-end':{e:-49.9,n:crystalSideTrailNorth(-49.9)!,lookE:-53.4,lookN:56,lookH:1.6},
 'quay-edge':{e:32.6,n:76,lookE:36,lookN:76,lookH:.7},
 'rear-stop':{e:8.7,n:97.5,lookE:8.7,lookN:108,lookH:2},
};
let frames=0,walked=0,rejected=0,trustedW=0,view='entry',stamp=performance.now();
const observationHud=document.createElement('div');observationHud.id='crystal-observation-review-hud';observationHud.style.cssText='position:fixed;left:20px;bottom:20px;max-width:600px;padding:12px 16px;background:#14221fe8;border:1px solid #83c8b4;color:#eaf7ef;font:16px/1.45 system-ui,sans-serif;white-space:pre-line;display:none';document.body.append(observationHud);
const touchRow=document.createElement('div');touchRow.id='crystal-observation-touch-controls';touchRow.style.cssText='display:flex;gap:8px;margin-top:8px;touch-action:manipulation';
for(const [label,action] of [['15','1'],['16','2'],['17','3'],['记录','e'],['重玩','r'],['退出','escape']] as const){const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.action=action;button.style.cssText='min-width:48px;min-height:44px;border:1px solid #83c8b4;background:#253a37;color:#f3fff8;font:600 15px system-ui';button.addEventListener('click',()=>handleObservationInput(action));touchRow.append(button)}
observationHud.append(touchRow);
function handleObservationInput(key:string){
 if(!view.startsWith('observation-'))return;
 if(key==='1'||key==='2'||key==='3'){selectedCluster=String(14+Number(key));lastObservation='已选择目标';}
 else if(key==='e'){lastObservation=ch.observeCrystal(selectedCluster);}
 else if(key==='r'){ch.observation?.reset();lastObservation='本地记录已复位';}
 else if(key==='escape'){lastObservation='观察已退出';setView('entry');return}
 updateObservationHud();
}
function updateObservationHud(){
 if(!view.startsWith('observation-')){observationHud.style.display='none';return}
 observationHud.style.display='block';const seen=ch.observation?.observed()??[];
 observationHud.replaceChildren(document.createTextNode(`晶簇观察台：${seen.length}/3 已记录（${seen.join('、')||'暂无'}）\n当前目标：${selectedCluster}\n1/2/3选择晶簇15/16/17；E瞄准记录；R复位\n反馈：${lastObservation}`),touchRow);
}
const keys=new Set<string>(),direction=new Vector3();
const world=(e:number,n:number,height=crystalCavernTrailHeight(n))=>crystalCavernToWorld(c.frame,[e,height,n]);
const v=(p:{east:number;north:number;height:number})=>new Vector3(p.east,p.height,-p.north);
function setView(name:string){
 observationHud.style.display='none';
 if(name.startsWith('observation-')){
  const match=/^observation-(15|16|17|off-target)$/.exec(name);if(!match||!camera)return false;
  const id=match[1]==='off-target'?'17':match[1]!,target=ch.observation?.targets.get(id);if(!target)return false;
  const center=crystalCavernPlan.overlook,local={east:center.east+1.8,north:center.north,height:center.height};
  const p=crystalCavernToWorld(c.frame,[local.east,local.height,local.north]),pass=ch.passageAt(r30CrystalDomain,p.east,p.north);if(!pass)return false;
  foot={...p,height:pass.floor,domainId:r30CrystalDomain,playerId:'review'};
  h.mounted.sync();
  camera.position.copy(v(foot)).add(new Vector3(0,1.67,0));
  const offset=name==='observation-off-target'?new Vector3(1.5,0,0):new Vector3();
  camera.lookAt(v(target).add(offset));selectedCluster=id;lastObservation='尚未操作';view=name;updateObservationHud();return true;
 }
 const q=views[name];if(!q)return false;
 reviewStoneAtOrigin=name!=='monkey-empty';
 const e=q.e??crystalCavernTrailEast(q.n),p=world(e,q.n),pass=ch.passageAt(r30CrystalDomain,p.east,p.north);
 if(!pass)return false;
 foot={...p,height:pass.floor,domainId:r30CrystalDomain,playerId:'review'};
 camera.position.copy(v(foot)).add(new Vector3(0,1.67,0));
 camera.lookAt(v(world(q.lookE??crystalCavernTrailEast(q.lookN),q.lookN,crystalCavernTrailHeight(q.lookN)+(q.lookH??1.4))));
 view=name;return true;
}
function step(seconds:number){
 if(!keys.has('w')||seconds<=0||seconds>2)return false;
 camera.getWorldDirection(direction);direction.y=0;direction.normalize();
 const distance=seconds*2.7,count=Math.ceil(distance/.05);
 for(let i=0;i<count;i++){
  const next=camera.position.clone().addScaledVector(direction,distance/count),p=ch.passageAt(r30CrystalDomain,next.x,-next.z);
  if(!p){rejected++;return false}
  foot={playerId:'review',domainId:r30CrystalDomain,east:next.x,north:-next.z,height:p.floor};
  camera.position.set(next.x,p.floor+1.67,next.z);walked+=distance/count;
 }
 return true;
}
addEventListener('keydown',e=>{
 const key=e.key.toLowerCase();
 if(key==='w'){keys.add('w');if(e.isTrusted)trustedW++;e.preventDefault();return}
 if(!view.startsWith('observation-'))return;
 if(['1','2','3','e','r','escape'].includes(key)){handleObservationInput(key);e.preventDefault();}
});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
if(!setView('entry'))throw Error('entry blocked');
function frame(){h.mounted.sync();renderer.render(scene,camera);frames++;requestAnimationFrame(frame)}requestAnimationFrame(frame);
Object.assign(window,{campR30:{setView,step,reset:()=>{frames=0;stamp=performance.now()},inspect:()=>({view,frames,walked,rejected,trustedW,calls:renderer.info.render.calls,tris:renderer.info.render.triangles,fps:frames*1000/Math.max(1,performance.now()-stamp),crystalPieces:ch.mounted?.architecture.cuboids,observed:ch.observation?.observed()??[],observation:lastObservation,gate:ch.stage()})}});
