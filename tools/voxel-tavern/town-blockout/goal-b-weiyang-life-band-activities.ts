import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';
import type { GoalBWeiyangLifeBandAnchor, GoalBWeiyangLifeBandRoomId } from './goal-b-weiyang-life-band.js';

export type WeiyangActivityId='weiyang.hydroponics-flow'|'weiyang.cargo-stowage';
export type WeiyangActivityState='idle'|'focused'|'active'|'success'|'cancel';
export type WeiyangActivityInput='keyboard'|'touch';
export type WeiyangActivityFoot=GoalBWeiyangLifeBandAnchor;
export type WeiyangLifeBandActivityWorld=Readonly<{
  group:Group;rooms:readonly Readonly<{id:GoalBWeiyangLifeBandRoomId;center:GoalBWeiyangLifeBandAnchor}>[];
  floorHeightAt:(east:number,north:number)=>number|undefined;
  isWalkable:(east:number,north:number,radius?:number)=>boolean;
  blockedAt:(east:number,north:number,feet?:number,radius?:number,bodyHeight?:number)=>boolean;
}>;
export type WeiyangActivityResult=Readonly<{
  accepted:boolean;activityId:WeiyangActivityId;domainId:'weiyang-orbital-station';partId:string;
  state:WeiyangActivityState;progress:number;total:number;input?:WeiyangActivityInput;
  reason?:'unknown-activity'|'out-of-reach'|'occluded'|'not-focused'|'not-active'|'invalid-input'|'expired';localOnly:true;
}>;

const VALVE_TARGETS=Object.freeze([1,3,2] as const);
const CARGO_TARGETS=Object.freeze(['field-kit','nutrient-pack','spare-filter'] as const);
const CHAMBERS:Record<'hydroponics'|'cargo',GoalBWeiyangLifeBandRoomId>={hydroponics:'hydroponics',cargo:'cargo'};

/** Local, repeatable microgames mounted inside the real two canonical rooms. */
export function createGoalBWeiyangLifeBandActivities(world:WeiyangLifeBandActivityWorld){
  const hydro=world.rooms.find(room=>room.id===CHAMBERS.hydroponics),cargo=world.rooms.find(room=>room.id===CHAMBERS.cargo);
  const hydroGroup=world.group.getObjectByName('weiyang-life-room-hydroponics'),cargoGroup=world.group.getObjectByName('weiyang-life-room-cargo');
  if(!hydro||!cargo||!hydroGroup||!cargoGroup)throw new Error('Hydroponics and cargo activity rooms must exist in the canonical life band.');
  const valveGeometry=new TorusGeometry(.16,.035,6,16),indicatorGeometry=new CylinderGeometry(.035,.035,.07,8),binGeometry=new BoxGeometry(.34,.11,.34);
  const panelMaterial=new MeshStandardMaterial({color:'#283640',roughness:.82,metalness:.24});
  const brass=new MeshStandardMaterial({color:'#b39a72',roughness:.64,metalness:.34});
  const cyan=new MeshStandardMaterial({color:'#70bdc5',emissive:'#153c43',emissiveIntensity:.3});
  const crateMats=['#779e58','#b8a36b','#78858b'].map(color=>new MeshStandardMaterial({color,roughness:.88}));
  const hydroPanel=new Group();hydroPanel.name='weiyang-hydroponics-adjustment-panel';
  hydroPanel.userData={activityId:'weiyang.hydroponics-flow',domainId:'weiyang-orbital-station',partId:'hydroponics-three-valve-panel',authority:false,collision:false};
  const panel=new Mesh(new BoxGeometry(1.55,.62,.10),panelMaterial);panel.position.set(0,1.62,2.64);hydroPanel.add(panel);
  for(let i=0;i<3;i++){
    const valve=new Mesh(valveGeometry,brass);valve.name=`hydroponics-flow-valve-${i}`;valve.position.set(-.48+i*.48,1.65,2.55);valve.userData={partId:`valve-${i}`,interactive:true,authority:false};hydroPanel.add(valve);
    const lamp=new Mesh(indicatorGeometry,cyan);lamp.name=`hydroponics-flow-indicator-${i}`;lamp.position.set(-.48+i*.48,1.30,2.57);hydroPanel.add(lamp);
  }
  hydroGroup.add(hydroPanel);
  const cargoPanel=new Group();cargoPanel.name='weiyang-cargo-stowage-console';
  cargoPanel.userData={activityId:'weiyang.cargo-stowage',domainId:'weiyang-orbital-station',partId:'cargo-three-slot-console',authority:false,collision:false};
  for(let i=0;i<3;i++){
    const bin=new Mesh(binGeometry,crateMats[i]!);bin.name=`cargo-stowage-slot-${i}`;bin.position.set(-.48+i*.48,1.20,2.63);bin.userData={partId:`slot-${i}`,interactive:true,authority:false};cargoPanel.add(bin);
  }
  cargoGroup.add(cargoPanel);

  type RecordState={state:WeiyangActivityState;startedAt:number;valves:number[];cargo:(string|undefined)[];lastInput?:WeiyangActivityInput};
  const records=new Map<WeiyangActivityId,RecordState>([
    ['weiyang.hydroponics-flow',{state:'idle',startedAt:0,valves:[0,0,0],cargo:[]}],
    ['weiyang.cargo-stowage',{state:'idle',startedAt:0,valves:[],cargo:Array(3).fill(undefined)}],
  ]);
  const resolve=(value:string)=>records.has(value as WeiyangActivityId)?value as WeiyangActivityId:undefined;
  const room=(id:WeiyangActivityId)=>id==='weiyang.hydroponics-flow'?hydro:cargo;
  const partId=(id:WeiyangActivityId)=>id==='weiyang.hydroponics-flow'?'hydroponics-three-valve-panel':'cargo-three-slot-console';
  const progress=(id:WeiyangActivityId,r:RecordState)=>id==='weiyang.hydroponics-flow'
    ?r.valves.filter((value,index)=>value===VALVE_TARGETS[index]).length
    :r.cargo.filter((value,index)=>value===CARGO_TARGETS[index]).length;
  const result=(id:WeiyangActivityId,accepted:boolean,reason?:WeiyangActivityResult['reason']):WeiyangActivityResult=>{
    const r=records.get(id)!;return Object.freeze({accepted,activityId:id,domainId:'weiyang-orbital-station',partId:partId(id),state:r.state,progress:progress(id,r),total:3,input:r.lastInput,reason,localOnly:true});
  };
  function reset(id:WeiyangActivityId,outcome:'cancel'|'success'){
    const r=records.get(id)!;r.state=r.state==='success'?'success':outcome;
    const event=result(id,true);r.state='idle';r.startedAt=0;r.lastInput=undefined;
    r.valves=[0,0,0];r.cargo=Array(3).fill(undefined);return event;
  }
  function focus(idValue:string,foot:WeiyangActivityFoot,visible=true){
    const id=resolve(idValue);if(!id)return {accepted:false as const,reason:'unknown-activity' as const};
    const target=room(id).center;
    if(![foot?.east,foot?.north,foot?.height].every(Number.isFinite)||Math.hypot(foot.east-target.east,foot.north-target.north)>2.8||Math.abs(foot.height-target.height)>.08){reset(id,'cancel');return result(id,false,'out-of-reach');}
    if(!visible){reset(id,'cancel');return result(id,false,'occluded');}
    const floor=world.floorHeightAt(foot.east,foot.north);
    if(floor===undefined||Math.abs(floor-foot.height)>.08||!world.isWalkable(foot.east,foot.north,.28)||world.blockedAt(foot.east,foot.north,foot.height,.28,1.8)){
      reset(id,'cancel');return result(id,false,'out-of-reach');
    }
    const r=records.get(id)!;if(r.state==='idle'||r.state==='success'||r.state==='cancel')r.state='focused';return result(id,true);
  }
  function start(idValue:string,input:WeiyangActivityInput,nowMs:number){
    const id=resolve(idValue);if(!id)return {accepted:false as const,reason:'unknown-activity' as const};
    const r=records.get(id)!;if(input!=='keyboard'&&input!=='touch'||!Number.isFinite(nowMs))return result(id,false,'invalid-input');
    if(r.state!=='focused')return result(id,false,'not-focused');
    r.state='active';r.startedAt=nowMs;r.lastInput=input;r.valves=[0,0,0];r.cargo=Array(3).fill(undefined);return result(id,true);
  }
  function ready(id:WeiyangActivityId,input:WeiyangActivityInput,nowMs:number){
    const r=records.get(id)!;if(r.state!=='active')return result(id,false,'not-active');
    if(input!=='keyboard'&&input!=='touch'||!Number.isFinite(nowMs))return result(id,false,'invalid-input');
    if(nowMs-r.startedAt>120_000){reset(id,'cancel');return result(id,false,'expired');}
    r.lastInput=input;return undefined;
  }
  function turnValve(valve:number,delta:number,input:WeiyangActivityInput,nowMs:number){
    const id='weiyang.hydroponics-flow',r=records.get(id)!,failed=ready(id,input,nowMs);if(failed)return failed;
    if(!Number.isInteger(valve)||valve<0||valve>=3||!Number.isInteger(delta)||Math.abs(delta)!==1)return result(id,false,'invalid-input');
    r.valves[valve]=(r.valves[valve]+delta+4)%4;if(r.valves.every((value,index)=>value===VALVE_TARGETS[index]))r.state='success';return result(id,true);
  }
  function stow(item:string,slot:number,input:WeiyangActivityInput,nowMs:number){
    const id='weiyang.cargo-stowage',r=records.get(id)!,failed=ready(id,input,nowMs);if(failed)return failed;
    if(!Number.isInteger(slot)||slot<0||slot>=3||!['field-kit','nutrient-pack','spare-filter'].includes(item))return result(id,false,'invalid-input');
    r.cargo[slot]=item;if(r.cargo.every((value,index)=>value===CARGO_TARGETS[index]))r.state='success';return result(id,true);
  }
  function release(idValue:string){const id=resolve(idValue);if(!id)return;return reset(id,'cancel');}
  function snapshot(){return Object.freeze(Object.fromEntries([...records].map(([id,r])=>[id,Object.freeze({state:r.state,progress:progress(id,r),total:3})])));}
  let disposed=false;
  return Object.freeze({
    focus,start,turnValve,stow,release,snapshot,
    dispose(){if(disposed)return;disposed=true;release('weiyang.hydroponics-flow');release('weiyang.cargo-stowage');hydroPanel.removeFromParent();cargoPanel.removeFromParent();valveGeometry.dispose();indicatorGeometry.dispose();binGeometry.dispose();panelMaterial.dispose();brass.dispose();cyan.dispose();crateMats.forEach(m=>m.dispose());},
  });
}
