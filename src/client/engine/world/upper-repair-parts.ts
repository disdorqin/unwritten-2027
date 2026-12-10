import {Entity,StandardMaterial} from 'playcanvas';
import {validZa36CableRepairState,type Za36CableRepairState} from '../../../shared/za36-cable-repair';
/** Drives the original, instantiated V only. The four weights retain the GLB's
 * own four-instance vertex buffer; no added mesh, S, transport clock or event. */
export function bindUpperRepairParts(root:Entity){
 root.enabled=false;
 const node=(s:string)=>root.findByName('night-b-line2-'+s) as Entity|null;
 const brake=node('rust-brake'),wheel=node('slack-pulley'),weights=node('repair-weights');
 const bm=brake?.render?.meshInstances[0],wm=wheel?.render?.meshInstances[0],buffer=weights?.render?.meshInstances[0]?.instancingData?.vertexBuffer;
 if(!brake||!wheel||!bm||!wm||!buffer||buffer.getNumVertices()!==4||!(bm.material instanceof StandardMaterial)||!(wm.material instanceof StandardMaterial))throw Error('upper repair original nodes or instances unavailable');
 const original=bm.material,wheelOriginal=wm.material,finish=original.clone(),mats=new Float32Array(64);
 bm.material=wm.material=finish;
 let version=-1,released=false;
 return {root,present(frame?:Record<string,unknown>){
  if(released)return;
  const s=frame as Za36CableRepairState;
  if(!validZa36CableRepairState(s,2)){root.enabled=false;if(!frame)version=-1;return;}
  if(s.version<version)return;
  if(s.version===version){root.enabled=true;return;}
  brake.setLocalEulerAngles(0,0,(-s.impacts*.12-(s.brakePulled?1.15:0))*180/Math.PI);
  wheel.setLocalPosition(-1.92,1.65+.58*s.cableHeight,1.25);
  wheel.setLocalEulerAngles(0,0,(.38*(1-s.cableHeight)+s.cableTurns*Math.PI*2/3)*180/Math.PI);
  finish.diffuse.fromString(s.brakePulled?'#b8a077':'#a56e41');finish.update();
  for(let i=0;i<4;i++){const k=i*16,h=s.weightMounted[i],carried=s.carriedWeight===i;
   mats[k]=carried?0:.48;mats[k+5]=carried?0:.42;mats[k+10]=carried?0:.49;mats[k+12]=h?2.06:2.48+i*.60;mats[k+13]=h?.55+i*.43:.30;mats[k+14]=h?-3.18:2.95;mats[k+15]=1;}
  if(!buffer.setData(mats)){root.enabled=false;return;}
  root.enabled=true;version=s.version;
 },release(){if(!released){released=true;root.enabled=false;bm.material=original;wm.material=wheelOriginal;finish.destroy();}}};
}
