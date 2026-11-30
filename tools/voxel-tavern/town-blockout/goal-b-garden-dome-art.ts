import {Box3,Group,LOD,Mesh,MeshStandardMaterial,Vector3,type Material} from 'three';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';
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
 const restored:Array<{mesh:Mesh;material:Material|Material[]}>= [];
 const finishes=new Map<string,MeshStandardMaterial>();
 const grain=createSkyCitySurfaceGrain();grain.repeat.set(2,2);
 const rocks=new Group();rocks.name='crystal-root-cc0-moss-bank';
 const crown=new Group();crown.name='crystal-root-existing-ez-tree-crown';
 const {greenhouse:g,crystalRootGarden:r}=dome.anchors;
 let disposed=false;
 const dispose=()=>{if(disposed)return;disposed=true;for(const b of beds)b.dispose();for(const m of hidden)m.visible=true;for(const p of restored)p.mesh.material=p.material;finishes.forEach(m=>m.dispose());grain.dispose();group.removeFromParent();group.clear();};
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
  // Material variants are local to the actual dome meshes. Use the original
  // project pixel grain and distinguish wood, weathered metal, soil and stone.
  // No new lamp, draw call or geometry for these finishes.
  const finishRoles:readonly [RegExp,string,string,number][]=[
   [/^greenhouse-(soil-cell)-/,'soil','#554335',.98],
   [/^greenhouse-(bed-leg|bed-rim|sample-workbench-leg|sample-workbench-lower-shelf|sample-workbench-drawer)-/,'timber','#805b3d',.94],
   [/^greenhouse-(raised-bed|plinth)-/,'stone','#8c9588',.96],
   [/^greenhouse-(terrain-pier|frame-pylon|ridge-beam|eave-beam|roof-rafter|wall-mullion|side-mullion|truss-tie|king-post)-/,'frame','#807253',.82],
   [/^crystal-root-(main-limb|outer-limb|fine-limb|pool-root|branch)-/,'bark','#766e56',.90],
  ];
  const rock=kit.models.get('Rock_Moss_4');
  if(!rock)throw Error('Missing existing CC0 moss bank stone');
  dome.group.traverse(o=>{
   const m=o as Mesh;if(!m.isMesh)return;
   const role=finishRoles.find(([pattern])=>pattern.test(m.name));
   if(role&&!Array.isArray(m.material)&&(m.material as MeshStandardMaterial).isMeshStandardMaterial){
    const source=m.material as MeshStandardMaterial;
    // Preserve luminous crystal limbs; only apply the bark variant to wood.
    if(role[1]==='bark'&&source.emissive.getHex()!==0)return;
    let material=finishes.get(role[1]);
    if(!material){material=source.clone();material.color.set(role[2]);material.map=grain;material.roughness=role[3];finishes.set(role[1],material);}
    restored.push({mesh:m,material:m.material});m.material=material;
   }
   if(/^crystal-root-pool-edge-stone-/.test(m.name)){
    const old=new Box3().setFromObject(m),size=old.getSize(new Vector3()),center=old.getCenter(new Vector3());
    const anchor=new Group(),model=rock.clone(true);anchor.add(model);anchor.updateMatrixWorld(true);
    const b=new Box3().setFromObject(anchor),s=b.getSize(new Vector3()),c=b.getCenter(new Vector3());
    model.position.sub(new Vector3(c.x,b.min.y,c.z));
    anchor.scale.setScalar(Math.min(size.x/s.x,size.y/s.y,size.z/s.z));
    anchor.position.set(center.x,old.min.y,center.z);anchor.name='moss-bank-'+m.name;
    anchor.userData={source:'Quaternius CC0 Rock_Moss_4',visualOnly:true};rocks.add(anchor);hidden.push(m);m.visible=false;
   }
  });
  group.add(rocks);dome.group.add(group);
  return {group,beds,crown,rocks,hiddenCount:hidden.length,dispose};
 }catch(err){dispose();throw err;}
}
