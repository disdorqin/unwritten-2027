import {Color,GraphNode,Mat4,Quat,Vec3,type GraphicsDevice} from 'playcanvas';
import {allocateStation,decodePinned,type DisplayLayer,type StationData,type BasePart} from './original-crater-mesh.js';
export const bellDialPins={
 bellows:{uri:'/models/world-v4/legacy/original-crater-workshops-r1/bellows.json',bytes:57217,sha256:'9126d0f162739312ba5657c445110713526a4da18ea9f4917d6815fcbbcdced6'},
 calibration:{uri:'/models/world-v4/legacy/original-crater-workshops-r1/calibration.json',bytes:40159,sha256:'01dc547e99778979420cf7eee549886a606c1dcd6ae914572998362e1996509f'}} as const;
type RGB=[number,number,number];
type P=BasePart&{node:number;local:number[];visible:boolean;states?:Record<string,{mat:number;rgb:RGB}>};
type N={parent:number;m:number[];poses?:Record<string,number[]>};
export type OriginalWorkshopFrame={dayIndex:number;bellows:{pressure:number;stroke:number;heldMs:number;cast:boolean;inBand:boolean};calibration:{angles:number[];locked:boolean[]};scale:{kg:number};sorting:{bins:{stardust:number;scrap:number;rubble:number}};track:{thrown:boolean}};
export async function mountOriginalBellOrDial(id:keyof typeof bellDialPins,raw:ArrayBuffer,dev:GraphicsDevice,parent:GraphNode,layer:DisplayLayer){
 const d=await decodePinned<StationData<P>&{nodes:N[]}>(raw,bellDialPins[id]),a=allocateStation(id,d,dev,parent,layer),pivots:GraphNode[]=[];
 const rot=(m:Mat4)=>new Quat().setFromMat4(m);
 const motors=d.nodes.flatMap((n,i)=>{const node=new GraphNode('source-pivot-'+i);(n.parent<0?a.base:pivots[n.parent]).addChild(node);pivots.push(node);
  const b=new Mat4().set(n.m),q=rot(b);node.setLocalPosition(b.getTranslation());node.setLocalRotation(q);node.setLocalScale(b.getScale());
  return Object.entries(n.poses??{}).map(([key,arr])=>{const end=new Mat4().set(arr),axis=new Vec3(),delta=rot(end).mul(q.clone().invert()),angle=delta.getAxisAngle(axis);
   return {key,apply(t:number){node.setLocalRotation(new Quat().setFromAxisAngle(axis,angle*t).mul(q));node.setLocalScale(new Vec3().lerp(b.getScale(),end.getScale(),t));node.setLocalPosition(new Vec3().lerp(b.getTranslation(),end.getTranslation(),t));}};});}); 
 d.parts.forEach((p,i)=>{a.nodes[i].reparent(pivots[p.node]);a.pose(i,p.local);a.draws[i].visible=p.visible;});
 const changed=d.parts.map((p,i)=>({p,i})).filter(({p})=>p.states);let closed=false,last='';
 function neutral(){for(const {p,i} of changed){if(p.states?.bellowsInBand||Object.keys(p.states??{}).some(k=>k.startsWith('calibrationLocked'))){const m=a.mats[p.mat];m.diffuse=new Color().fromString('#5d5b55');m.update();}a.draws[i].material=a.mats[p.mat];}
 d.nodes.forEach((n,i)=>{if(Object.keys(n.poses??{}).some(k=>k.startsWith('calibrationTargets')))pivots[i].enabled=false;});}
 neutral();a.mount();return {base:a.base,draws:a.draws,sourceFootprint:d.site.footprint,
 project(f:OriginalWorkshopFrame|undefined){if(closed)return false;if(!f){if(last){neutral();last='';}return false;}
 const v:Record<string,number>={};if(id==='bellows'){const b=f.bellows;if(!b||![b.pressure,b.stroke].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(b.heldMs)||b.heldMs<0||typeof b.cast!=='boolean'||typeof b.inBand!=='boolean')return false;
  Object.assign(v,{bellowsPressure:b.pressure,bellowsStroke:b.stroke,bellowsInBand:+b.inBand,bellowsCast:+b.cast});for(let k=1;k<=5;k++)v['held'+k]=+(b.heldMs>=2000*k);}
 else{const c=f.calibration;if(!Number.isSafeInteger(f.dayIndex)||!c||c.angles.length!==3||c.locked.length!==3||!c.angles.every(Number.isFinite)||!c.locked.every(x=>typeof x==='boolean'))return false;
 const seed=(f.dayIndex*2654435761)>>>0;for(let i=0;i<3;i++){v['calibrationAngles'+i]=c.angles[i];v['calibrationLocked'+i]=+c.locked[i];v['calibrationTargets'+i]=((seed>>(i*8))&255)/255*2*Math.PI;}}
 const stamp=JSON.stringify(v);if(stamp===last)return true;last=stamp;for(const m of motors)m.apply(v[m.key]);for(const n of pivots)n.enabled=true;
 for(const {p,i} of changed){const states=p.states!,key=v.bellowsCast&&states.bellowsCast?'bellowsCast':Object.keys(states).find(k=>v[k]);const pick=key?states[key]:undefined,idx=pick?.mat??p.mat,mat=a.mats[idx];mat.diffuse=new Color(...(pick?.rgb??d.materials[p.mat].rgb)).gamma();mat.update();a.draws[i].material=mat;}
 return true;},dispose(){if(!closed){closed=true;a.dispose();}}};
}
