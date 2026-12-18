import {Color,createBox,Entity,Mesh,MeshInstance,Quat,StandardMaterial,Vec3,type Application} from 'playcanvas';
import {frontRepairDynamicParts,frontRepairSites,frontRepairStaticParts,type FrontRepairPart,type FrontRepairPresentation} from '../../../shared/original-front-repair-parts';
import type {SupportIndex} from '../physics/support';

type Site=typeof frontRepairSites[number];
type Foot={east:number;north:number;height:number};
/** The original fixture volume, not a visual bounding box, mirrors the
 * server's repair-prop body gate. Never contributes a new walkable floor. */
export function originalFrontRepairBlocker(s:Site){
 const id='original-front-repair-prop:'+s.key;
 return {id,canonicalId:id,domainId:'town',walkable:false,bottomH:s.height-s.foundationDepth,topH:s.height+s.top,
  footprint:{west:s.east-s.halfWidth,east:s.east+s.halfWidth,south:s.north-s.halfDepth,north:s.north+s.halfDepth}};
}
function decode(r:Record<string,unknown>|undefined):FrontRepairPresentation|undefined{
 if(!r||r.line!==1||!Number.isSafeInteger(r.version)||!Number.isSafeInteger(r.impacts)||
  typeof r.brakePulled!=='boolean'||typeof r.cableAligned!=='boolean'||typeof r.cableHeight!=='number'||!Number.isFinite(r.cableHeight)||
  !Number.isSafeInteger(r.cableTurns)||!Array.isArray(r.weightMounted)||r.weightMounted.length!==4||r.weightMounted.some(x=>typeof x!=='boolean')||
  (r.carriedWeight!==null&&(!Number.isInteger(r.carriedWeight)||Number(r.carriedWeight)<0||Number(r.carriedWeight)>3)))return;
 return r as unknown as FrontRepairPresentation;
}
export function createOriginalFrontRepairArt(app:Application,support:SupportIndex){
 const live=new Map<Site['key'],{root:Entity;mesh:Mesh;version:number}>();
 let material:StandardMaterial|undefined,source:{vertices:number[];normals:number[];triangles:number[]}|undefined;
 let current:FrontRepairPresentation|undefined,disposed=false;
 const rotation=new Quat(),p=new Vec3(),n=new Vec3(),tint=new Color(),degrees=180/Math.PI;
 function cube(){
  if(source)return source;
  const m=createBox(app.graphicsDevice,{halfExtents:new Vec3(.5,.5,.5)});
  const vertices:number[]=[],normals:number[]=[],triangles:number[]=[];
  m.getPositions(vertices);m.getNormals(normals);m.getIndices(triangles);m.destroy();
  return source={vertices,normals,triangles};
 }
 function paint(mesh:Mesh,parts:FrontRepairPart[]){
  const src=cube(),positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
  for(const item of parts){
   const offset=positions.length/3;
   rotation.setFromEulerAngles((item.pitch??0)*degrees,(item.yaw??0)*degrees,0);
   tint.fromString(item.color).linear();
   for(let i=0;i<src.vertices.length;i+=3){
    p.set(src.vertices[i]!*item.w,src.vertices[i+1]!*item.h,src.vertices[i+2]!*item.d);rotation.transformVector(p,p);
    n.set(src.normals[i]!,src.normals[i+1]!,src.normals[i+2]!);rotation.transformVector(n,n);
    positions.push(p.x+item.x,p.y+item.y,p.z+item.z);normals.push(n.x,n.y,n.z);colors.push(tint.r,tint.g,tint.b,1);
   }
   for(const index of src.triangles)indices.push(offset+index);
  }
  mesh.setPositions(positions);mesh.setNormals(normals);mesh.setColors(colors);mesh.setIndices(indices);mesh.update();
 }
 function remove(site:Site){
  const entry=live.get(site.key);if(!entry)return;
  live.delete(site.key);support.remove(originalFrontRepairBlocker(site).id);entry.root.destroy();entry.mesh.destroy();
 }
 function sync(active:boolean,foot:Foot){
  if(disposed)return;
  for(const site of frontRepairSites){
   const entry=live.get(site.key),distance=Math.hypot(site.east-foot.east,site.north-foot.north);
   if(!active||distance>(entry?88:72)||Math.abs(site.height-foot.height)>30){remove(site);continue;}
   const version=current?.version??-1;
   if(entry?.version===version)continue;
   const mesh=entry?.mesh??new Mesh(app.graphicsDevice);
   paint(mesh,[...frontRepairStaticParts(site.key,site.foundationDepth),...frontRepairDynamicParts(site.key,current)]);
   if(entry){entry.version=version;continue;}
   if(!material){
    material=new StandardMaterial();material.name='original front cable repair tools';
    material.useSkybox=false;material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.vertexColorGamma=false;
    material.useMetalness=false;material.specular.set(0,0,0);material.update();
   }
   const root=new Entity('original-front-repair-'+site.key);
   root.setPosition(site.east,site.height,-site.north);
   root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],castShadows:false});
   app.root.addChild(root);support.insert(originalFrontRepairBlocker(site));live.set(site.key,{root,mesh,version});
  }
 }
 return {sync,present(record:Record<string,unknown>|undefined){const v=decode(record);if(v)current=v;},
  destroy(){disposed=true;for(const site of frontRepairSites)remove(site);material?.destroy();}};
}
