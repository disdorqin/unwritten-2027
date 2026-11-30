import {Box3,Group,LOD,Mesh,Vector3} from 'three';
import {buildGardenPlantBed,type GardenArtKit} from './goal-b-garden-art-kit';
import type {buildGoalBFloatingGardenDome} from './goal-b-floating-garden-dome';

type Dome=ReturnType<typeof buildGoalBFloatingGardenDome>;
/** Mount actual source crops inside the existing bed footprints, and replace
 * polygon crown blocks with an existing botanical crown mesh. All original
 * roots, trunk collision and walking support are retained. Caller owns GLBs. */
export function mountGardenDomeArt(dome:Dome,kit:GardenArtKit,trees:readonly LOD[]){
 const group=new Group();group.name='garden-dome-ecology-art';
 group.userData={authority:false,collisionOwner:'existing bed/root structure',staticPrototype:true};
 const beds:ReturnType<typeof buildGardenPlantBed>[]=[];
 const hidden:Mesh[]=[];
 const crown=new Group();crown.name='crystal-root-existing-ez-tree-crown';
 const {greenhouse:g,crystalRootGarden:r}=dome.anchors;
 let disposed=false;
 const dispose=()=>{if(disposed)return;disposed=true;for(const b of beds)b.dispose();for(const m of hidden)m.visible=true;group.removeFromParent();group.clear();};
 try{
  for(let i=0;i<6;i++){
   const bed=buildGardenPlantBed(kit,0,0,i%2?1:-1);
   beds.push(bed);
   // Preserve the source plant shape with uniform scale; two original
   // six-metre nursery modules fit end-to-end within each 10.5m tray.
   bed.group.name='garden-dome-bed-'+i+'-north';
   bed.group.scale.setScalar(.82);bed.group.position.set(g.east-17+i*6.8,g.height+.98-.74*.82,-g.north+2-2.55);
   group.add(bed.group);
   const south=buildGardenPlantBed(kit,0,0,i%2?-1:1);beds.push(south);
   south.group.name='garden-dome-bed-'+i+'-south';south.group.scale.setScalar(.82);
   south.group.position.set(g.east-17+i*6.8,g.height+.98-.74*.82,-g.north+2+2.55);
   group.add(south.group);
   for(const b of [bed,south]){
    const bounds=new Box3().setFromObject(b.group);
    if(bounds.min.x<g.east-17+i*6.8-1.25||bounds.max.x>g.east-17+i*6.8+1.25||
       bounds.min.z<-g.north+2-5.25||bounds.max.z>-g.north+2+5.25||
       bounds.min.y<g.height+.97||bounds.max.y>g.height+2.3)throw Error('Dome art exceeded original tray');
   }
  }
  // The existing sculptural roots remain the low supporting visual. The
  // replacement is only the crown, above player head height, within pool.
  const source=trees[1]?.levels[0]?.object;
  const leaves=source?.getObjectByName('ez-tree-leaves');
  if(!(leaves as Mesh|undefined)?.isMesh)throw Error('Missing existing teal umbrella crown mesh');
  // Measure a detached clone: source LOD is parented to a different room,
  // and its world transform must never influence this room's leaf fit.
  const prototype=leaves!.clone(true);prototype.updateMatrixWorld(true);
  const b=new Box3().setFromObject(prototype),size=b.getSize(new Vector3()),center=b.getCenter(new Vector3());
  // Each existing radial limb gets a true botanical crown at its actual
  // terminal height. The central crown overlaps them rather than leaving
  // the nine visible branches naked. Shared original leaf geometry.
  function tuft(x:number,y:number,z:number,width:number,yaw:number){
   const anchor=new Group(),model=prototype.clone(true);
   model.position.sub(new Vector3(center.x,b.min.y,center.z));
   anchor.add(model);anchor.scale.setScalar(width/Math.max(size.x,size.z));anchor.rotation.y=yaw;
   anchor.position.set(x,y,z);crown.add(anchor);
  }
  tuft(r.east,r.height+5.8,-r.north,6.4,.35);
  for(let i=0;i<9;i++){
   const a=i*Math.PI*2/9+.12;
   tuft(r.east+Math.cos(a)*4.9,r.height+4.5+i%3*.65,-r.north+Math.sin(a)*4.9,3.8+(i%3)*.36,a);
  }
  crown.userData={source:'existing EZ-Tree teal umbrella leaves',visualOnly:true};group.add(crown);
  dome.group.traverse(o=>{if((o as Mesh).isMesh&&(/^(greenhouse-(specimen|bloom)-|crystal-root-(canopy|foliage)-)/.test(o.name))&&o.visible){hidden.push(o as Mesh);o.visible=false;}});
  dome.group.add(group);
  return {group,beds,crown,hiddenCount:hidden.length,dispose};
 }catch(err){dispose();throw err;}
}
