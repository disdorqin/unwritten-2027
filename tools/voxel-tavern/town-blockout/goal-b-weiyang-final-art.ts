import {Box3,Group,Mesh,MeshStandardMaterial,Vector3,type Material,type Object3D} from 'three';
import {placeWeiyangArtModel,type WeiyangArtKit,type WeiyangArtModelName} from './goal-b-weiyang-art-kit';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';

/** Reuse the approved D-Art01 meshes/material vocabulary, without another
 * collision owner. All equipment replaces an exact pre-existing envelope.
 * Fixed wall/roof/ground modules are flush with the existing structure. */
export function mountWeiyangFinalArt(kit:WeiyangArtKit,roots:readonly Group[],lifeBand?:Group){
 const groups:Group[]=[],hidden:Object3D[]=[],finishes=new Map<Material,Material>();
 const grain=createSkyCitySurfaceGrain();grain.name='weiyang-final-aged-plate-grain';
 const restored=new Map<Mesh,Mesh['material']>(),grainVariants=new Map<Material,Material>();
 const palette:Record<string,string>={Main:'#58676d',DarkGrey:'#39474c',Accent:'#a1814d',DarkAccent:'#67543c',Black:'#182d34',Light:'#c6bc9a',Wood_Dark:'#443b30',Cushin:'#746d5b'};
 const finish=(m:Material)=>{
  if(!(m as MeshStandardMaterial).isMeshStandardMaterial)return m;
  let v=finishes.get(m);if(v)return v;
  const next=(m as MeshStandardMaterial).clone();
  next.color.set(palette[m.name]??'#64706b');next.roughness=.83;next.metalness=m.name==='Cushin'||m.name==='Wood_Dark'?.08:.38;
  if(m.name==='Black'){next.emissive.set('#2c6161');next.emissiveIntensity=.26;}else if(m.name==='Main'||m.name==='DarkGrey'){next.emissive.set('#17272d');next.emissiveIntensity=.23;}
  if(m.name==='Light'){next.emissive.set('#bda777');next.emissiveIntensity=.16;}
  if(!next.map&&m.name!=='Black'&&m.name!=='Light')next.map=grain;
  finishes.set(m,next);return next;
 };
 const rootFor=(parent:Group,name:string)=>{const g=new Group();g.name='weiyang-final-art-'+name;g.userData={visualOnly:true,collisionAuthority:false,authority:false};parent.add(g);groups.push(g);return g;};
 const put=(g:Group,name:WeiyangArtModelName,label:string,c:readonly[number,number,number],s:readonly[number,number,number],yaw=0)=>{
  const model=placeWeiyangArtModel(kit,name,g,label,c,s,yaw);
  model.traverse(o=>{const m=o as Mesh;if(m.isMesh)m.material=Array.isArray(m.material)?m.material.map(finish):finish(m.material);});
  return model;
 };
 const hide=(o:Object3D)=>{if(o.visible){o.visible=false;hidden.push(o);}};
 const find=(parent:Group,name:string)=>{const o=parent.getObjectByName(name);if(!o)throw Error('Final art missing original fixture '+name);return o;};
 // Derive room-local source envelope even when nested under a detail group.
 // This bounds the replacement to the original physical furniture.
 function replace(parent:Group,g:Group,old:Object3D,model:WeiyangArtModelName,label:string,yaw=0){
  parent.updateWorldMatrix(true,true);old.updateWorldMatrix(true,true);
  const bounds=new Box3();const temp=new Vector3();
  old.traverse(o=>{const m=o as Mesh;if(!m.isMesh)return;m.geometry.computeBoundingBox();const b=m.geometry.boundingBox!;
   for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
    temp.set(x,y,z).applyMatrix4(m.matrixWorld);parent.worldToLocal(temp);bounds.expandByPoint(temp);
   }
  });
  if(bounds.isEmpty())throw Error('Empty replacement envelope '+old.name);
  const c=bounds.getCenter(new Vector3()),s=bounds.getSize(new Vector3());
  const asset=put(g,model,label,[c.x,c.y,c.z],[s.x,s.y,s.z],yaw);asset.userData.replaces=old.name;asset.userData.originalBounds={min:bounds.min.toArray(),max:bounds.max.toArray()};hide(old);
  return asset;
 }
 // No tile overlap with the old floor plane: the visible top sits 0.012 m
 // above it, far below the existing step tolerance. Roofs remain above head.
 function shell(g:Group,w:number,d:number,h:number,centerZ:number,sideWalls:readonly number[],floor=true){
  const nx=Math.ceil(w/2),nz=Math.ceil(d/2),dx=w/nx,dz=d/nz;
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
   const x=-w/2+(i+.5)*dx,z=centerZ-d/2+(j+.5)*dz;
   if(floor)put(g,'FloorTile_Basic2',g.name+'-deck-'+i+'-'+j,[x,-.028,z],[dx-.025,.08,dz-.025]);
   // Alternate genuine overhead service strips, not a blanket of extra lights.
   if((i+j)%2===0)put(g,'RoofTile_Pipes1',g.name+'-roof-'+i+'-'+j,[x,h-.055,z],[dx-.05,.11,dz-.05]);
  }
  for(const side of sideWalls)for(let j=0;j<nz;j++){
   const z=centerZ-d/2+(j+.5)*dz;
   put(g,'Wall_3',g.name+'-wall-'+side+'-'+j,[side*(w/2-.055), h*.51,z],[.10,h*.94,dz-.03],side*-Math.PI/2);
  }
 }
 function addGrain(root:Group){
  root.traverse(o=>{const m=o as Mesh;if(!m.isMesh||Array.isArray(m.material))return;
   const mat=m.material as MeshStandardMaterial;if(!mat.isMeshStandardMaterial||mat.map)return;
   let v=grainVariants.get(mat);if(!v){const variant=mat.clone();variant.map=grain;v=variant;grainVariants.set(mat,v);}restored.set(m,mat);m.material=v;
  });
 }
 for(const room of roots){
  const id=room.name.replace('goal-b-weiyang-cabin-','');
  if(id!=='broadcast'&&id!=='captain'&&id!=='docking')continue;
  addGrain(room);
  const g=rootFor(room,id);
  if(id==='broadcast'){
   shell(g,5.2,8.8,3.45,-4.5,[-1,1]);
   // Keep the actual table and archived clues on its top; real twin
   // communications cabinets and five tall racks replace the flat fronts.
   for(let i=0;i<5;i++){
    const rack=find(room,'broadcast-rack-'+i);
    if(i===1||i===3){
     // Distinct power/cable banks retain the original cabinet and fit the
     // actual panel and exposed loom wholly against its front.
     const x=-2.02+i*1.01;
     put(g,'Wall_3','broadcast-rack-bus-panel-'+i,[x,1.42,-8.20],[.63,2.36,.095],0);
     put(g,'Details_Pipes_Long','broadcast-rack-cable-bus-'+i,[x,1.40,-8.13],[.44,1.58,.075],0);
    }else replace(room,g,rack,'Props_Computer','broadcast-real-rack-'+i,0);
   }
   for(const x of [-.53,.53])put(g,'Props_ComputerSmall','broadcast-radio-module-'+x,[x,.57,-2.15],[1.03,1.08,.61],0);
   // Old console body is replaced, but its original upper surface supports
   // the existing headset/recording/keys. Do not move interaction landmarks.
   const console=find(room,'broadcast-radio-console') as Mesh;hide(console);
   const top=new Mesh(console.geometry,console.material);top.name='broadcast-original-console-worktop';top.position.set(0,1.11,-2.15);top.scale.set(2.12,.06,.64);g.add(top);
   put(g,'Details_Pipes_Long','broadcast-waveguide-real',[0,2.98,-4.95],[2.1,.16,.65],0);
  }else if(id==='captain'){
   shell(g,9.3,9.4,2.95,-4.8,[-1,1]);
   replace(room,g,find(room,'captain-detail-command-chair'),'Chair_3','captain-real-command-seat',Math.PI);
   // Keep the six bunks, turned blanket, private item, log cradle and uniform.
   // A flat instrument sits on the existing rear locker bank, not the table.
   put(g,'Props_ComputerSmall','captain-rear-frequency-terminal',[.82,1.33,-9.25],[.48,.40,.42],0);
   put(g,'Details_Pipes_Long','captain-ceiling-service-line',[0,2.83,-4.8],[.64,.12,3.3],0);
  }else{
   shell(g,5.2,7.8,3.45,-4,[-1,1]);
   replace(room,g,find(room,'docking-cargo-locker'),'Props_Computer','docking-pressure-control-cabinet',Math.PI/2);
  }
 }
 if(lifeBand){
  const targets=['observation','engine','cold-storage','antenna-watch','dining','berth','medical','escape'];
  for(const id of targets){
   const room=find(lifeBand,'weiyang-life-room-'+id) as Group;
   const g=rootFor(room,'life-'+id);
   // One wall of full panels and half the ceiling/floor detail. Keep the
   // door wall clear and the other walls' authored plates and view ports.
   const side=Math.sign(room.position.x);
   shell(g,6.04,6.04,3.6,0,id==='observation'||id==='antenna-watch'?[]:[side]);
   const fixtures=(name:string,model:WeiyangArtModelName,yaw=0)=>{
    const matches=room.children.filter(o=>o.name==='life-'+id+'-'+name);
    if(!matches.length)throw Error('Missing life fixture '+id+'/'+name);
    matches.forEach((o,i)=>replace(room,g,o,model,'life-'+id+'-real-'+name+'-'+i,yaw));
   };
   if(id==='observation')fixtures('star-chart-console','Props_ComputerSmall',Math.PI);
   if(id==='antenna-watch')fixtures('antenna-tracking-console','Props_ComputerSmall',Math.PI);
   if(id==='engine'){
    fixtures('engine-service-console','Props_ComputerSmall',Math.PI);
    for(const o of room.children.filter(o=>/^life-engine-engine-(console-panel|console-switch|console-indicator|console-vent)$/.test(o.name)))hide(o);
    // Independent diagnostic panel on opposite wall untouched.
    put(g,'Details_Pipes_Long','life-engine-overhead-manifold',[0,3.32,.25],[2.4,.22,.72]);
   }
   if(id==='cold-storage'){
    fixtures('cryo-capsule','Props_Vessel_Tall',0);
    for(const o of room.children.filter(o=>/^life-cold-storage-cryo-(frame-upright)$/.test(o.name)))hide(o);
   }
   if(id==='dining')fixtures('mess-seat','Chair_3',Math.PI/2);
   // Preserve the actual personal locker and bunks; only improve their finish.
   if(id==='berth')addGrain(room);
   if(id==='medical'){
    // Medical supplies remain storage; replace only the monitor with a
    // real compact instrument behind the existing cabinet face.
    fixtures('medical-monitor','Props_ComputerSmall',Math.PI);
   }
   if(id==='escape'){
    // The pressure vessel silhouette failed the hatch fit review. Preserve
    // the original correctly fitted pod/hatch and reuse the actual overhead
    // service loom instead of disguising the pod as an industrial tank.
    put(g,'Details_Pipes_Long','life-escape-service-loom',[0,3.32,1.65],[1.85,.20,.60]);
   }
  }
 }
 let disposed=false;
 return {groups,dispose(){if(disposed)return;disposed=true;groups.forEach(g=>{g.removeFromParent();g.clear();});hidden.forEach(o=>o.visible=true);
  restored.forEach((m,mesh)=>{mesh.material=m;});grainVariants.forEach(m=>m.dispose());finishes.forEach(m=>m.dispose());grain.dispose();}};
}
