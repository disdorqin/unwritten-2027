import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Object3D } from 'three';
import { makeCampGrain } from './town-c-r30-camp-art.js';
import { r30LayerLocal, type R30LayerFrame } from './town-c-r30-deep-layer-contract.js';

type Family='wood'|'rock'|'iron';
type Detail=Readonly<{family:Family;e:number;n:number;y:number;w:number;h:number;d:number}>;
type Site=Readonly<{id:string;prototypeId:string;east:number;north:number;floor:number;spaceId:string;footprint:readonly [number,number,number];details:readonly Detail[]}>;
type Box=Readonly<{min:readonly [number,number,number];max:readonly [number,number,number]}>;
type PalacePassage=Readonly<{floor:number;clearance:number}>;
const d=(family:Family,e:number,n:number,y:number,w:number,h:number,z:number):Detail=>Object.freeze({family,e,n,y,w,h,d:z});
const specifications:readonly Omit<Site,'floor'>[]=Object.freeze([
  {id:'ca02-palace-barrel-west',prototypeId:'ca02/hooped-storage-barrel',east:-3,north:34,spaceId:'palace/entry-side-west',footprint:[.68,.82,.68],details:[
    d('wood',0,0,.41,.56,.82,.56),d('iron',0,-.29,.16,.64,.12,.62),d('iron',0,-.29,.66,.64,.12,.62),d('wood',-.2,-.29,.41,.065,.72,.58),d('wood',.2,-.29,.41,.065,.72,.58)]},
  {id:'ca02-palace-barrel-east',prototypeId:'ca02/hooped-storage-barrel',east:3,north:34,spaceId:'palace/entry-side-east',footprint:[.68,.82,.68],details:[
    d('wood',0,0,.41,.56,.82,.56),d('iron',0,-.29,.16,.64,.12,.62),d('iron',0,-.29,.66,.64,.12,.62),d('wood',-.2,-.29,.41,.065,.72,.58),d('wood',.2,-.29,.41,.065,.72,.58)]},
  {id:'ca02-palace-crate-west',prototypeId:'ca02/braced-supply-crate',east:-3,north:38,spaceId:'palace/entry-side-west',footprint:[.78,.68,.68],details:[
    d('wood',0,0,.34,.72,.68,.62),d('iron',-.31,-.31,.34,.08,.72,.08),d('iron',.31,-.31,.34,.08,.72,.08),d('iron',0,-.31,.34,.64,.075,.08),d('iron',0,-.31,.64,.7,.075,.08)]},
  {id:'ca02-palace-crate-east',prototypeId:'ca02/braced-supply-crate',east:3,north:38,spaceId:'palace/entry-side-east',footprint:[.78,.68,.68],details:[
    d('wood',0,0,.34,.72,.68,.62),d('iron',-.31,-.31,.34,.08,.72,.08),d('iron',.31,-.31,.34,.08,.72,.08),d('iron',0,-.31,.34,.64,.075,.08),d('iron',0,-.31,.64,.7,.075,.08)]},
  {id:'ca02-palace-column-west',prototypeId:'ca02/chipped-column-remnant',east:-3.5,north:46,spaceId:'palace/outer-alcove-west',footprint:[.90,1.60,.90],details:[
    d('rock',0,0,.13,.82,.26,.82),d('iron',0,0,.30,.66,.10,.66),d('rock',0,0,.78,.60,.86,.60),d('iron',0,0,1.31,.75,.12,.75),d('rock',0,0,1.47,.84,.20,.84)]},
  {id:'ca02-palace-bracket-east',prototypeId:'ca02/wall-tool-bracket',east:3.5,north:46,spaceId:'palace/outer-alcove-east',footprint:[.82,1.10,.42],details:[
    d('wood',0,0,.77,.66,.14,.38),d('iron',-.24,0,.58,.10,.44,.12),d('iron',.24,0,.58,.10,.44,.12),d('iron',0,-.16,.48,.58,.10,.18),d('rock',0,-.16,1.02,.52,.12,.12)]},
  {id:'ca02-palace-shelf-west',prototypeId:'ca02/side-alcove-supply-rack',east:-2.8,north:48,spaceId:'palace/outer-alcove-west',footprint:[.94,1.42,.48],details:[
    d('wood',-.40,0,.71,.12,1.42,.12),d('wood',.40,0,.71,.12,1.42,.12),
    ...[.20,.70,1.20].flatMap(y=>[d('wood',0,0,y,.88,.10,.44),d('iron',0,-.19,y+.06,.88,.04,.04)])]},
  {id:'ca02-palace-torch-east',prototypeId:'ca02/stone-mounted-torch',east:2.8,north:48,spaceId:'palace/outer-alcove-east',footprint:[.42,1.68,.42],details:[
    d('iron',0,0,.66,.13,1.32,.13),d('wood',0,0,.52,.25,.28,.25),d('iron',0,0,.86,.38,.11,.38),d('wood',0,0,1.49,.25,.36,.25)]},
]);

/** Goal-A sibling dressing only. C2's palace shell, doors, route and authority stay untouched. */
export function mountR30PalaceCa02Props(parent:Group,frame:R30LayerFrame,
  passageAt:(east:number,north:number,radius?:number,height?:number)=>PalacePassage|undefined){
  const sites=specifications.map(site=>{
    const passage=passageAt(site.east,site.north,Math.hypot(site.footprint[0]/2,site.footprint[2]/2),1.8);
    return passage&&Number.isFinite(passage.floor)&&Number.isFinite(passage.clearance)&&passage.clearance>=1.8
      ?Object.freeze({...site,floor:passage.floor}):undefined;
  }).filter((site):site is Site=>!!site);
  if(!sites.length)return {kind:'blocked' as const,reason:'palace has no supported non-route CA02 alcoves'};
  const root=new Group();root.name='goal-a/underground/palace/ca02-static-dressing';
  root.position.set(frame.worldOffset.east,frame.worldOffset.height,-frame.worldOffset.north);root.rotation.y=frame.yaw;
  const descriptor=Object.freeze({assetId:'goal-a/underground/palace/ca02-static-dressing',owner:'goal-a',domainId:'underground/palace',spaceId:'palace/side-alcoves',spaces:Object.freeze([...new Set(sites.map(s=>s.spaceId))]),
    geometryRev:'ca02-palace-pixel-props-r1',materialRev:'r30-camp-art-grain-v1',transformRev:'r30-minus190-frame-r1',coordinateFrame:'palace-local-E-Y-N;render-z=-north',renderClass:'S0-static',
    supportOwner:'C2-palace-passageLocal',collisionOwner:'goal-a-ca02-palace-props',resourceOwner:'goal-a-ca02-palace-props',sourceResource:'project-authored-native-voxel-geometry',sourceLicense:'project MIT',
    prototypes:Object.freeze([...new Set(sites.map(s=>s.prototypeId))]),components:Object.freeze(sites.map(s=>Object.freeze({assetId:`goal-a/underground/palace/${s.id}`,prototypeId:s.prototypeId,spaceId:s.spaceId,state:'S0',renderClass:'S1',localBounds:{min:[-s.footprint[0]/2,s.floor,-s.north-s.footprint[2]/2],max:[s.footprint[0]/2,s.floor+s.footprint[1],-s.north+s.footprint[2]/2]},supportOwner:'C2-palace-passageLocal',collisionOwner:'goal-a-ca02-palace-props',resourceOwner:'goal-a-ca02-palace-props'})))});
  root.userData.assetDescriptor=descriptor;
  const tint:Record<Family,number>={wood:0x634b35,rock:0x77786f,iron:0x59636a};
  const geometry=new BoxGeometry(),materials:Record<Family,MeshLambertMaterial>=Object.fromEntries((['wood','rock','iron'] as const).map(family=>[family,new MeshLambertMaterial({color:tint[family],map:makeCampGrain(family),flatShading:true})])) as Record<Family,MeshLambertMaterial>;
  const maps=Object.values(materials).map(m=>m.map!).filter(Boolean),poses=new Object3D(),rows=new Map<Family,Matrix4[]>();
  for(const site of sites)for(const detail of site.details){const list=rows.get(detail.family)??[];poses.position.set(site.east+detail.e,site.floor+detail.y,-site.north-detail.n);poses.scale.set(detail.w,detail.h,detail.d);poses.updateMatrix();list.push(poses.matrix.clone());rows.set(detail.family,list);}
  const meshes=[] as InstancedMesh[];
  for(const [family,matrices] of rows){const mesh=new InstancedMesh(geometry,materials[family],matrices.length);mesh.name=`ca02-palace/${family}`;matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.userData={owner:'goal-a',assetId:descriptor.assetId,domainId:'underground/palace',spaceId:'palace/side-alcoves',renderClass:'S1',resourceOwner:'goal-a-ca02-palace-props'};root.add(mesh);meshes.push(mesh);}
  const colliders:Box[]=sites.map(s=>Object.freeze({min:Object.freeze([s.east-s.footprint[0]/2,s.floor,-s.north-s.footprint[2]/2] as [number,number,number]),max:Object.freeze([s.east+s.footprint[0]/2,s.floor+s.footprint[1],-s.north+s.footprint[2]/2] as [number,number,number])}));
  parent.add(root);let disposed=false;
  function blocks(east:number,north:number,y:number,radius:number,height:number){
    if(![east,north,y,radius,height].every(Number.isFinite)||radius<=0||height<=0)return true;
    const local=r30LayerLocal(frame,{east,north,height:y});
    for(const box of colliders)if(box.max[1]>local.height+.025&&box.min[1]<local.height+height&&Math.hypot(Math.max(0,box.min[0]-local.east,local.east-box.max[0]),Math.max(0,box.min[2]+local.north,-local.north-box.max[2]))<radius)return true;
    return false;
  }
  return Object.freeze({kind:'ready' as const,group:root,sites:Object.freeze(sites),colliders,blocks,
    dispose(){if(disposed)return;disposed=true;root.removeFromParent();for(const mesh of meshes)mesh.dispose();geometry.dispose();for(const material of Object.values(materials))material.dispose();for(const map of maps)map.dispose();root.clear();}});
}
