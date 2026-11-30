import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';

export type WeiyangNavigationInput='keyboard'|'touch';
export type WeiyangNavigationState='idle'|'focused'|'active'|'success'|'cancel';
export type WeiyangNavigationResult=Readonly<{
  accepted:boolean;activityId:'weiyang.navigation-simulation';domainId:'weiyang-orbital-station';partId:'bridge-chart-console';
  state:WeiyangNavigationState;progress:number;total:3;bearings:readonly number[];input?:WeiyangNavigationInput;
  reason?:'out-of-reach'|'occluded'|'not-focused'|'not-active'|'invalid-input'|'expired';localOnly:true;
}>;
export type WeiyangNavigationCabins=Readonly<{
  cabins:readonly Readonly<{id:string;port:Readonly<{east:number;north:number;height:number;yaw:number}>;room:Group}>[];
  floorHeightAt:(east:number,north:number,id:'bridge')=>number|undefined;
  isWalkable:(east:number,north:number,id:'bridge',radius?:number)=>boolean;
}>;

const TARGETS=Object.freeze([2,0,3] as const);
const bearing=(value:number)=>((value%4)+4)%4;

/** Optional local chart exercise mounted beside the existing bridge star chart; it cannot set a real route. */
export function createGoalBWeiyangNavigationActivity(cabins:WeiyangNavigationCabins){
  const bridge=cabins.cabins.find(item=>item.id==='bridge');
  if(!bridge)throw new Error('The canonical Weiyang bridge cabin is required for navigation simulation.');
  const theta=bridge.port.yaw+Math.PI,localEast=-3.55,localConsoleNorth=3.4,localApproachNorth=1.8;
  const anchor=Object.freeze({
    east:bridge.port.east+Math.cos(theta)*localEast-Math.sin(theta)*localApproachNorth,
    north:bridge.port.north-Math.sin(theta)*localEast+Math.cos(theta)*localApproachNorth,
    height:cabins.floorHeightAt(bridge.port.east+Math.cos(theta)*localEast-Math.sin(theta)*localApproachNorth,
      bridge.port.north-Math.sin(theta)*localEast+Math.cos(theta)*localApproachNorth,'bridge')??Number.NaN,
  });
  const floor=cabins.floorHeightAt(anchor.east,anchor.north,'bridge');
  if(floor===undefined||Math.abs(floor-anchor.height)>.001||!cabins.isWalkable(anchor.east,anchor.north,'bridge',.28))
    throw new Error('The bridge chart console must sit on a real walkable cabin floor.');

  const group=new Group();group.name='weiyang-navigation-simulation-console';
  // Keep the prop on the existing star-chart table, but focus from its clear
  // approach side. The table itself is a real blocker and must not be stood on.
  group.position.set(localEast,0,-localConsoleNorth);
  group.userData={activityId:'weiyang.navigation-simulation',domainId:'weiyang-orbital-station',partId:'bridge-chart-console',authority:false,collision:false};
  const bodyGeometry=new BoxGeometry(1.72,.11,.64),pointerGeometry=new BoxGeometry(.025,.025,.14),indicatorGeometry=new BoxGeometry(.1,.025,.06);
  const body=new Mesh(bodyGeometry,new MeshStandardMaterial({color:'#26353e',roughness:.83,metalness:.28}));
  body.name='navigation-simulation-console-body';body.position.set(0,1.24,0);group.add(body);
  const ringGeo=new TorusGeometry(.18,.028,6,16),dialGeo=new CylinderGeometry(.075,.09,.11,8);
  const brass=new MeshStandardMaterial({color:'#b89966',roughness:.62,metalness:.38});
  const cool=new MeshStandardMaterial({color:'#68c5c5',emissive:'#19464a',emissiveIntensity:.48});
  const indicators:Mesh[]=[];
  const dials=TARGETS.map((_,index)=>{
    const pivot=new Group();pivot.name=`navigation-bearing-dial-${index}`;pivot.position.set(-.5+index*.5,1.32,-.025);group.add(pivot);
    const rim=new Mesh(ringGeo,brass);rim.rotation.x=Math.PI/2;pivot.add(rim);
    const knob=new Mesh(dialGeo,brass);knob.position.y=.065;pivot.add(knob);
    const pointer=new Mesh(pointerGeometry,cool);pointer.position.set(0,.145,-.035);pointer.name=`navigation-bearing-pointer-${index}`;pivot.add(pointer);
    const lamp=new Mesh(indicatorGeometry,cool);lamp.position.set(-.5+index*.5,1.16,.25);lamp.name=`navigation-bearing-indicator-${index}`;group.add(lamp);indicators.push(lamp);
    return pivot;
  });
  bridge.room.add(group);
  let state:WeiyangNavigationState='idle',startedAt=0,input:WeiyangNavigationInput|undefined,disposed=false;
  let bearings=[0,0,0];
  const progress=()=>state==='active'||state==='success'?bearings.filter((value,index)=>value===TARGETS[index]).length:0;
  const result=(accepted:boolean,reason?:WeiyangNavigationResult['reason']):WeiyangNavigationResult=>Object.freeze({
    accepted,activityId:'weiyang.navigation-simulation',domainId:'weiyang-orbital-station',partId:'bridge-chart-console',
    state,progress:progress(),total:3,bearings:Object.freeze([...bearings]),input,reason,localOnly:true,
  });
  const alive=()=>{if(disposed)throw new Error('Weiyang navigation activity is disposed.');};
  const render=()=>{dials.forEach((dial,index)=>{dial.rotation.y=bearings[index]!*Math.PI/2;indicators[index]!.material=bearings[index]===TARGETS[index]?cool:brass;});};
  function focus(foot:{east:number;north:number;height:number},visible=true){
    alive();const onFloor=cabins.floorHeightAt(foot.east,foot.north,'bridge');
    if(![foot?.east,foot?.north,foot?.height].every(Number.isFinite)||Math.hypot(foot.east-anchor.east,foot.north-anchor.north)>2.2||
      onFloor===undefined||Math.abs(onFloor-foot.height)>.08||!cabins.isWalkable(foot.east,foot.north,'bridge',.28)){
      release();return result(false,'out-of-reach');
    }
    if(!visible){release();return result(false,'occluded');}
    if(state==='idle'||state==='cancel')state='focused';return result(true);
  }
  function start(nextInput:WeiyangNavigationInput,nowMs:number){
    alive();if((nextInput!=='keyboard'&&nextInput!=='touch')||!Number.isFinite(nowMs))return result(false,'invalid-input');
    if(state!=='focused'&&state!=='success')return result(false,'not-focused');state='active';startedAt=nowMs;input=nextInput;bearings=[0,0,0];render();return result(true);
  }
  function rotateDial(index:number,delta:number,nextInput:WeiyangNavigationInput,nowMs:number){
    alive();if(state!=='active')return result(false,'not-active');
    if((nextInput!=='keyboard'&&nextInput!=='touch')||!Number.isFinite(nowMs)||!Number.isInteger(index)||index<0||index>2||!Number.isInteger(delta)||Math.abs(delta)!==1)return result(false,'invalid-input');
    if(nowMs-startedAt>120_000){release();return result(false,'expired');}
    bearings[index]=bearing(bearings[index]!+delta);input=nextInput;render();if(progress()===3)state='success';return result(true);
  }
  function release(){if(disposed)return;const completed=state==='success';state=completed?'success':'cancel';const event=result(true);state='idle';startedAt=0;input=undefined;bearings=[0,0,0];render();return event;}
  function snapshot(){alive();return result(true);}
  return Object.freeze({anchor,group,focus,start,rotateDial,release,snapshot,dispose(){if(disposed)return;release();disposed=true;group.removeFromParent();for(const mesh of [...group.children])mesh.removeFromParent();bodyGeometry.dispose();pointerGeometry.dispose();indicatorGeometry.dispose();ringGeo.dispose();dialGeo.dispose();(body.material as MeshStandardMaterial).dispose();brass.dispose();cool.dispose();}});
}
