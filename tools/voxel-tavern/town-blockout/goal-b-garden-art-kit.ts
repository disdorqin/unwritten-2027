import {Box3,BufferGeometry,Group,Mesh,Vector3,type Material,type Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildGardenLeafCanopy} from './goal-b-garden-leaf-canopy';

export const gardenArtNames=['Plant_2','Plant_3','Plant_5','Flower_4','BushBerries_4','Mushroom_3','Lettuce_4','Tomato_4','Carrot_4','Houseplant_3','Houseplant_6','Houseplant_8','Door_Round','Window_4','Rock_Moss_4'] as const;
export type GardenArtName=typeof gardenArtNames[number];
export type GardenArtKit={models:ReadonlyMap<GardenArtName,Group>;dispose():void};

export async function loadGardenArtKit(base='/models/goal-world/B/garden/quaternius/',readEncoded=async(url:string)=>{const response=await fetch(url);if(!response.ok)throw Error('Cannot load '+url);return response.text();}):Promise<GardenArtKit>{
 const loader=new GLTFLoader(),models=new Map<GardenArtName,Group>();
 const dispose=()=>{
  const geometries=new Set<BufferGeometry>(),materials=new Set<Material>(),textures=new Set<Texture>();
  models.forEach(root=>root.traverse(o=>{
   const m=o as Mesh;if(!m.isMesh)return;
   geometries.add(m.geometry);
   for(const mat of Array.isArray(m.material)?m.material:[m.material]){
    materials.add(mat);
    for(const value of Object.values(mat))if(value&&typeof value==='object'&&'isTexture' in value&&value.isTexture)textures.add(value as Texture);
   }
  }));
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());models.clear();
 };
 try{
  for(const name of gardenArtNames){
   const raw=atob((await readEncoded(base+name+'.glb.b64')).replace(/\s/g,''));
   if(raw.slice(0,4)!=='glTF')throw Error('Invalid GLB '+name);
   const model=(await loader.parseAsync(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer,'')).scene;
   models.set(name,model);
   if(new Box3().setFromObject(model).isEmpty())throw Error('Empty asset '+name);
  }
  return {models,dispose};
 }catch(e){dispose();throw e;}
}

/** Independent, visual-only nursery components, sized against the existing
 * 1.5 m wide raised bed. Uniform scaling preserves source shape and material.
 * All cloned geometry and materials remain owned by the caller's art kit. */
export function buildGardenPlantBed(kit:GardenArtKit,centerX:number,centerZ:number,side:-1|1){
 const group=new Group();group.name='garden-art-plant-bed-'+side;
 group.userData={visualOnly:true,authority:false,collisionOwner:'existing raised bed'};
 const roots:Group[]=[];
 const put=(name:GardenArtName,x:number,z:number,yaw:number,maxW:number,maxH:number,maxD:number)=>{
  const source=kit.models.get(name);if(!source)throw Error('Missing garden model '+name);
  const pivot=new Group(),rotated=new Group(),model=source.clone(true);rotated.rotation.y=yaw;
  // The existing soil bed replaces the planter. Remove only the separately
  // named pot and soil meshes from the clone, not the original plant.
  if(name==='Houseplant_6'||name==='Houseplant_3'){
   const pot=model.getObjectByName(name+'_1'),soil=model.getObjectByName(name+'_2');
   if(!pot||!soil)throw Error('Missing separated planter parts '+name);
   pot.removeFromParent();soil.removeFromParent();
  }
  rotated.add(model);rotated.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(rotated),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3());
  const scale=Math.min(maxW/Math.max(size.x,.0001),maxH/Math.max(size.y,.0001),maxD/Math.max(size.z,.0001));
  rotated.position.set(-center.x,-bounds.min.y,-center.z);
  const fitted=new Group();fitted.scale.setScalar(scale);fitted.add(rotated);
  pivot.add(fitted);pivot.position.set(x,.74,z);pivot.name='garden-art-'+name;
  pivot.userData={source:'quaternius-cc0',model:name,visualOnly:true};
  group.add(pivot);roots.push(pivot);
 };
 // Mature crops replace the rejected bare Plant_2 silhouette. Broad leaves,
 // tall fruiting stems and low foliage provide three real canopy heights.
 const primary:GardenArtName[]=['Houseplant_6','Tomato_4','Houseplant_6','Plant_5','Tomato_4','Houseplant_3'];
 for(let i=0;i<6;i++){
  const z=centerZ-2.45+i*.83,x=centerX+side*((i%3-1)*.08);
  const main=primary[(i+(side===1?2:0))%6]!;
  put(main,x+side*.07,z,.24+i*1.79+side*.4,.94,main==='Tomato_4'?1.55:1.25,.81);
  // Interleave a low, broad leaf layer and restrained blossoms or fungi
  // inside the original 1.5m bed footprint.
  const companion:GardenArtName=i%3===0?'Lettuce_4':i%3===1?'Flower_4':'Mushroom_3';
  put(companion,x-side*.38,z+.14,1.9+i*.91,.48,companion==='Flower_4'?.74:.42,.43);
  put(i%2?'Plant_3':'Flower_4',x+side*.40,z-.23,2.4+i*.5,.39,.62,.40);
 }
 const canopy=buildGardenLeafCanopy(centerX,centerZ,side);group.add(canopy.group);
 return {group,roots,canopy,dispose(){canopy.dispose();group.removeFromParent();group.clear();}};
}
