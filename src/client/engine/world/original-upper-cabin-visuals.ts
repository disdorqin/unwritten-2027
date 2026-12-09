import {Entity,StandardMaterial,type RenderComponent} from 'playcanvas';
import {summitCableSpec} from '../../../../tools/voxel-tavern/town-blockout/main-summit-cable';
import type {LoadKey} from '../assets/registry';
import receipt from './original-upper-cabin-visual-pins.json';

export type UpperCabinPose={cabin:0|1,east:number,north:number,height:number,heading:number,doorOpen:boolean};
export function originalUpperCabinKey(cabin:0|1):LoadKey{
  const p=receipt.cabins.find(row=>row.cabin===cabin)!;
  return {assetId:p.id,uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[{uri:p.uri,sha256:p.sha256,bytes:p.bytes,kind:'V'}]};
}
/** Bind a freshly instantiated candidate visual under the identity world root.
 * Its sole clock, boarding rights and floor ENH are external. No rider => hidden.
 * Host owns registry lease and instance disposal; release this binding first. */
export function bindOriginalUpperCabin(entity:Entity,cabin:0|1){
  entity.enabled=false;
  const p=receipt.cabins.find(row=>row.cabin===cabin)!;
  const door=entity.findByName(p.doorNode);
  if(!door)throw Error('missing original cabin door');
  const finishes=new Map<StandardMaterial,{copy:StandardMaterial,slot:typeof p.materials[number]}>();
  const meshes=(entity.findComponents('render') as RenderComponent[]).flatMap(r=>r.meshInstances);
  for(const m of meshes){
    const material=m.material;if(!(material instanceof StandardMaterial)||!p.materials.some(s=>s.name===material.name))throw Error('unknown cabin finish');
  }
  for(const mesh of meshes){
    const original=mesh.material as StandardMaterial;
    if(!finishes.has(original))finishes.set(original,{copy:original.clone(),slot:p.materials.find(s=>s.name===original.name)!});
    mesh.material=finishes.get(original)!.copy;
  }
  let lastNight:boolean|undefined,released=false;
  return {present(pose:UpperCabinPose|undefined,night=false){
    if(released)return;
    if(!pose||pose.cabin!==cabin||![pose.east,pose.north,pose.height,pose.heading].every(Number.isFinite)||typeof pose.doorOpen!=='boolean'){entity.enabled=false;return;}
    if(lastNight!==night){for(const {copy,slot} of finishes.values()){
      const [r,g,b]=night?slot.night:slot.day;
      (slot.unlit?copy.emissive:copy.diffuse).set(r,g,b).gamma();copy.update();
    }lastNight=night;}
    entity.setPosition(pose.east,pose.height+summitCableSpec.cabinFloorBelowRope,-pose.north);
    entity.setEulerAngles(0,-pose.heading*180/Math.PI,0);door.setLocalPosition(0,0,pose.doorOpen?1.05:0);entity.enabled=true;
  },release(){if(released)return;released=true;entity.enabled=false;
    const originals=new Map([...finishes].map(([orig,{copy}])=>[copy,orig]));
    for(const m of meshes)m.material=originals.get(m.material as StandardMaterial)!;
    for(const copy of originals.keys())copy.destroy();
  }};
}
