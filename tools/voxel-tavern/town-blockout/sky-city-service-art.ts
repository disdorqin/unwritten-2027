import {Box3,Group,Vector3} from 'three';
import type {GardenArtKit,GardenArtName} from './goal-b-garden-art-kit';
type Spec=readonly [GardenArtName,number,number,number,number,number,number,number];
/** Existing supported furniture surfaces, no new solids or story objects. */
export function buildSkyServiceArt(kit:GardenArtKit,room:'clinic'|'seed'|'gallery'|'dorm'){
 const group=new Group();group.name='sky-service-art-'+room;group.userData={visualOnly:true,authority:false};
 const specs:Record<typeof room,readonly Spec[]>={
  clinic:[['Houseplant_3',18.93,2.10,13.75,.42,.58,.46,.5],['Flower_4',18.93,2.10,14.55,.42,.49,.46,1.2],['Houseplant_8',25.30,1.06,13.28,.30,.38,.30,.9]],
  seed:[['Houseplant_6',31.62,.98,2.97,.34,.52,.30,.8],['Tomato_4',31.62,.98,2.20,.34,.51,.30,1.6],['Houseplant_3',37,2.30,4.10,.48,.65,.52,.2],['Flower_4',37,2.30,5.65,.42,.55,.48,1.1]],
  gallery:[['Rock_Moss_4',-36,2.30,-25.65,.51,.36,.48,.4],['Rock_Moss_4',-28,2.30,-23.25,.51,.42,.48,2.0]],
  dorm:[['Houseplant_3',-35.46,1.10,18.63,.40,.58,.38,.9],['Houseplant_6',-28.84,1.10,18.63,.40,.62,.38,2.2],['Flower_4',-25.66,1.10,18.63,.39,.51,.38,.4]]
 };
 for(const [name,x,y,z,w,h,d,yaw] of specs[room]){
  const source=kit.models.get(name);if(!source)throw Error('Missing service prop '+name);
  const pivot=new Group(),turned=new Group(),fit=new Group();turned.rotation.y=yaw;turned.add(source.clone(true));
  turned.updateMatrixWorld(true);const b=new Box3().setFromObject(turned),size=b.getSize(new Vector3()),center=b.getCenter(new Vector3());
  turned.position.set(-center.x,-b.min.y,-center.z);
  fit.scale.setScalar(Math.min(w/size.x,h/size.y,d/size.z));fit.add(turned);pivot.add(fit);
  pivot.position.set(x,y,z);pivot.name='sky-service-'+room+'-'+group.children.length;pivot.userData={source:'quaternius-cc0',model:name,visualOnly:true};group.add(pivot);
 }
 return {group,dispose(){group.removeFromParent();group.clear();}};
}
