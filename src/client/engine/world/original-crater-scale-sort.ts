import {Mat4,Quat,Vec3,type GraphicsDevice,type GraphNode} from 'playcanvas';
import {allocateStation,decodePinned,type DisplayLayer,type StationData,type BasePart} from './original-crater-mesh.js';
import {originalCraterStationPins} from '../../../shared/original-crater-workshop-pins';
export const crateStationPins={weighing:originalCraterStationPins.weighing,sorting:originalCraterStationPins.sorting} as const;
type P=BasePart&{matrix:number[];visible:boolean;loaded?:number[];change?:{bin:number;k:number;mat:number;visible:boolean}};
export async function mountOriginalScaleOrSorter(id:keyof typeof crateStationPins,raw:ArrayBuffer,dev:GraphicsDevice,parent:GraphNode,layer:DisplayLayer){
 const d=await decodePinned<StationData<P>>(raw,crateStationPins[id]),a=allocateStation(id,d,dev,parent,layer);
 d.parts.forEach((p,i)=>{a.pose(i,p.matrix);a.draws[i].visible=p.visible;});
 const changed=d.parts.map((p,i)=>({p,i})).filter(({p})=>p.loaded||p.change);
 const pivot=new Vec3(0,.99,-.166),tmp=new Vec3(),rot=new Quat();let closed=false,last='';
 a.mount();return {base:a.base,draws:a.draws,sourceFootprint:d.site.footprint,
 project(frame:{scale:{kg:number};sorting:{bins:{stardust:number;scrap:number;rubble:number}}}|undefined){
  if(closed||!frame)return false;const kg=frame.scale.kg,bins=[frame.sorting.bins.stardust,frame.sorting.bins.scrap,frame.sorting.bins.rubble];
  if(!Number.isFinite(kg)||kg<0||kg>18||!bins.every(n=>Number.isInteger(n)&&n>=0&&n<=6))return false;
  const stamp=id==='weighing'?String(kg):bins.join('/');if(stamp===last)return true;last=stamp;
  for(const {p,i} of changed){
   if(p.change){const on=bins[p.change.bin]>=p.change.k;a.draws[i].visible=on?p.change.visible:p.visible;a.draws[i].material=a.mats[on?p.change.mat:p.mat];}
   if(p.loaded){const t=kg/18,m=new Mat4().set(p.matrix),end=new Mat4().set(p.loaded),q=new Quat().setFromMat4(m);
    if(q.equals(new Quat().setFromMat4(end))){a.nodes[i].setLocalPosition(tmp.lerp(m.getTranslation(),end.getTranslation(),t));}
    else {rot.setFromAxisAngle(Vec3.FORWARD,2.5*t*180/Math.PI);const offset=m.getTranslation().sub(pivot);a.nodes[i].setLocalPosition(rot.transformVector(offset,tmp).add(pivot));a.nodes[i].setLocalRotation(rot.mul(q));}
   }
  }return true;
 },dispose(){if(!closed){closed=true;a.dispose();}}};
}
