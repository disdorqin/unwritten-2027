/** 3.6 viewer.ts stampSites/stampMarkers: visual only; no new stamp interaction. */
import {Entity,Mesh,MeshInstance,StandardMaterial,type Application} from 'playcanvas';
import {trailMeshData} from './original-town-light-trail';

export const stampSites=[
  ['plaza',223,184],['tavern',159,221],['post',263.5,190],['museum',343,255],
  ['station',526,315.5],['bath',526,159],['castle',462,71],
] as const;
type Site=typeof stampSites[number];
type RGB=readonly [number,number,number];
export type PostCamera={x:number;y:number;z:number};
const localKey='unwritten:2027-town-passport';

export function readOriginalStamps(storage?:Pick<Storage,'getItem'>):ReadonlySet<string>{
  try{
    const value:unknown=JSON.parse(storage?.getItem(localKey)??'[]');
    if(Array.isArray(value))return new Set(stampSites.map(([id])=>id).filter(id=>value.includes(id)));
  }catch{/* 3.6 also permits transient play with unavailable storage. */}
  return new Set();
}
export function nearOriginalStamp(camera:PostCamera,site:Site,ground:number):boolean{
  return Math.abs(camera.x-site[1])<34&&Math.abs(camera.z+site[2])<34&&Math.abs(camera.y-ground)<18;
}
const linear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const rgb=(hex:number):RGB=>[linear((hex>>16&255)/255),linear((hex>>8&255)/255),linear((hex&255)/255)];
export function originalStampPieces(site:Site,signGround:number,stamped:boolean){
  const [,east,north]=site,z=-north;
  return [
    {center:[east+.64,signGround+.44,z] as const,size:[.19,.9,.2] as const,color:rgb(0x725045)},
    {center:[east+.64,signGround+.91,z] as const,size:[.42,.31,.19] as const,color:rgb(stamped?0x728eaa:0xefba67)},
  ];
}
export function createOriginalTownStampMarkers(app:Application,heightAt:(e:number,n:number)=>number,storage?:Pick<Storage,'getItem'>){
  const root=new Entity('original-town-stamp-markers'),mesh=new Mesh(app.graphicsDevice),material=new StandardMaterial();
  const original=stampSites.map(site=>({site,ground:heightAt(site[1],site[2]),sign:heightAt(site[1]+.64,site[2])}))
    .filter(s=>Number.isFinite(s.ground)&&Number.isFinite(s.sign));
  const collected=readOriginalStamps(storage);
  try{
    const data=trailMeshData(original.flatMap(s=>originalStampPieces(s.site,s.sign,collected.has(s.site[0]))));
    mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors(data.colors);mesh.setIndices(data.indices);mesh.update();
    material.name='original stamp marker lambert';
    material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.vertexColorGamma=false;
    material.specular.set(0,0,0);material.useSkybox=false;material.useMetalness=false;material.gloss=0;material.update();
    root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],castShadows:false,receiveShadows:false});
    root.enabled=false;
    app.root.addChild(root);
  }catch(err){root.destroy();mesh.destroy();material.destroy();throw err;}
  let disposed=false;
  return {
    update(camera:PostCamera,active:boolean){
      if(!disposed)root.enabled=active&&original.some(s=>nearOriginalStamp(camera,s.site,s.ground));
    },
    destroy(){if(disposed)return;disposed=true;root.destroy();mesh.destroy();material.destroy();},
  };
}
