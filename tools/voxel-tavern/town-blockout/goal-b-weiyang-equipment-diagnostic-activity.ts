import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { GoalBWeiyangLifeBandAnchor, GoalBWeiyangLifeBandRoomId } from './goal-b-weiyang-life-band.js';

export type WeiyangDiagnosticInput='keyboard'|'touch';
export type WeiyangDiagnosticState='idle'|'focused'|'active'|'success'|'cancel';
export type WeiyangDiagnosticResult=Readonly<{
  accepted:boolean;activityId:'weiyang.equipment-diagnostic';domainId:'weiyang-orbital-station';partId:'engine-three-channel-panel';
  state:WeiyangDiagnosticState;progress:number;total:3;levels:readonly number[];input?:WeiyangDiagnosticInput;
  reason?:'out-of-reach'|'occluded'|'not-focused'|'not-active'|'invalid-input'|'expired';localOnly:true;
}>;
export type WeiyangDiagnosticWorld=Readonly<{
  group:Group;rooms:readonly Readonly<{id:GoalBWeiyangLifeBandRoomId;center:GoalBWeiyangLifeBandAnchor}>[];
  floorHeightAt:(east:number,north:number)=>number|undefined;
  isWalkable:(east:number,north:number,radius?:number)=>boolean;
  blockedAt:(east:number,north:number,feet?:number,radius?:number,bodyHeight?:number)=>boolean;
}>;

const TARGETS=Object.freeze([2,1,3] as const);

/** Optional engine-room diagnostic puzzle; its transient dial values never reach vessel authority. */
export function createGoalBWeiyangEquipmentDiagnosticActivity(world:WeiyangDiagnosticWorld){
  const room=world.rooms.find(item=>item.id==='engine');
  const roomGroup=world.group.getObjectByName('weiyang-life-room-engine');
  if(!room||!roomGroup)throw new Error('The canonical Weiyang engine room is required for diagnostics.');
  const anchor=room.center;
  const group=new Group();group.name='weiyang-equipment-diagnostic-panel';
  group.position.set(0,0,-2.48);
  group.userData={activityId:'weiyang.equipment-diagnostic',domainId:'weiyang-orbital-station',partId:'engine-three-channel-panel',authority:false,collision:false};
  const geometries=[new BoxGeometry(1.62,.66,.1),new CylinderGeometry(.13,.16,.08,8),new BoxGeometry(.08,.025,.035)];
  const housingMaterial=new MeshStandardMaterial({color:'#293842',roughness:.82,metalness:.24});
  const brass=new MeshStandardMaterial({color:'#b39a72',roughness:.66,metalness:.34});
  const cyan=new MeshStandardMaterial({color:'#66bbc4',emissive:'#1b444b',emissiveIntensity:.4});
  const alert=new MeshStandardMaterial({color:'#cb8b5d',emissive:'#522712',emissiveIntensity:.18});
  const housing=new Mesh(geometries[0]!,housingMaterial);housing.name='engine-diagnostic-panel-housing';housing.position.set(0,1.56,0);group.add(housing);
  const knobs:Group[]=[],lamps:Mesh[]=[];
  for(let i=0;i<3;i++){
    const knob=new Group();knob.name=`engine-diagnostic-channel-${i}`;knob.position.set(-.48+i*.48,1.56,.02);group.add(knob);
    const dial=new Mesh(geometries[1]!,brass);dial.position.y=.12;knob.add(dial);knobs.push(knob);
    const lamp=new Mesh(geometries[2]!,alert);lamp.name=`engine-diagnostic-channel-${i}-lamp`;lamp.position.set(-.48+i*.48,1.14,.08);group.add(lamp);lamps.push(lamp);
  }
  roomGroup.add(group);
  let state:WeiyangDiagnosticState='idle',startedAt=0,input:WeiyangDiagnosticInput|undefined,disposed=false,levels=[0,0,0];
  const progress=()=>state==='active'||state==='success'?levels.filter((value,index)=>value===TARGETS[index]).length:0;
  const result=(accepted:boolean,reason?:WeiyangDiagnosticResult['reason']):WeiyangDiagnosticResult=>Object.freeze({
    accepted,activityId:'weiyang.equipment-diagnostic',domainId:'weiyang-orbital-station',partId:'engine-three-channel-panel',
    state,progress:progress(),total:3,levels:Object.freeze([...levels]),input,reason,localOnly:true,
  });
  const alive=()=>{if(disposed)throw new Error('Weiyang equipment diagnostic is disposed.');};
  function render(){knobs.forEach((knob,index)=>{knob.rotation.z=levels[index]!*Math.PI/2;lamps[index]!.material=levels[index]===TARGETS[index]?cyan:alert;});}
  function focus(foot:GoalBWeiyangLifeBandAnchor,visible=true){
    alive();const floor=world.floorHeightAt(foot.east,foot.north);
    if(![foot?.east,foot?.north,foot?.height].every(Number.isFinite)||Math.hypot(foot.east-anchor.east,foot.north-anchor.north)>2.4||
      floor===undefined||Math.abs(floor-foot.height)>.08||!world.isWalkable(foot.east,foot.north,.28)||world.blockedAt(foot.east,foot.north,foot.height,.28,1.8)){
      release();return result(false,'out-of-reach');
    }
    if(!visible){release();return result(false,'occluded');}
    if(state==='idle'||state==='cancel')state='focused';return result(true);
  }
  function start(nextInput:WeiyangDiagnosticInput,nowMs:number){
    alive();if((nextInput!=='keyboard'&&nextInput!=='touch')||!Number.isFinite(nowMs))return result(false,'invalid-input');
    if(state!=='focused'&&state!=='success')return result(false,'not-focused');state='active';startedAt=nowMs;input=nextInput;levels=[0,0,0];render();return result(true);
  }
  function adjust(channel:number,delta:number,nextInput:WeiyangDiagnosticInput,nowMs:number){
    alive();if(state!=='active')return result(false,'not-active');
    if((nextInput!=='keyboard'&&nextInput!=='touch')||!Number.isFinite(nowMs)||!Number.isInteger(channel)||channel<0||channel>2||!Number.isInteger(delta)||Math.abs(delta)!==1)return result(false,'invalid-input');
    if(nowMs-startedAt>120_000){release();return result(false,'expired');}
    levels[channel]=(levels[channel]!+delta+4)%4;input=nextInput;render();if(progress()===3)state='success';return result(true);
  }
  function release(){if(disposed)return;const done=state==='success';state=done?'success':'cancel';const event=result(true);state='idle';startedAt=0;input=undefined;levels=[0,0,0];render();return event;}
  function snapshot(){alive();return result(true);}
  return Object.freeze({anchor,group,focus,start,adjust,release,snapshot,dispose(){if(disposed)return;release();disposed=true;group.removeFromParent();for(const geometry of geometries)geometry.dispose();housingMaterial.dispose();brass.dispose();cyan.dispose();alert.dispose();group.clear();}});
}
