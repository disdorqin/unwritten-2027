import {StandardMaterial,type Entity} from 'playcanvas';

// These exact legacy sky ground/bridge exports contain vertex colors and no
// material. The glTF fallback is metallic=1, unlike their original Lambert
// surface; without an environment map the ground loses its diffuse color.
export function createSkyTerrainMaterialPort(key:{uri:string;contentHash?:string}){
 const [path,query]=key.uri.split('?',2),version=new URLSearchParams(query).get('v');
 const eligible=/^\/models\/world-v4\/sky\/(?:main-island-r2\/main-terrain-[\d-]+-lod[012]|residential-island-main-link-v2\/terrain-[01]-[01]|functional-islands-v1\/(?:(?:craft|ecology)-terrain-[01]-[01]-lod[01]|bridge-lod[01])|core-link-r3\/east-overpass-lod0)\.glb$/.test(path!)&&
  /^[a-f0-9]{64}$/.test(key.contentHash??'')&&(!version||version===key.contentHash);
 const copies=new Map<StandardMaterial,StandardMaterial>();
 return {
  apply(root:Entity){
   if(!eligible)return;
   for(const c of root.findComponents('render'))for(const mi of c.meshInstances??[]){
    const m=mi.material;
    if(!(m instanceof StandardMaterial)||!mi.mesh?.vertexBuffer?.format.hasColor||
     !/^defaultGlbMaterial(?:-flatShaded)?$/.test(m.name)||!m.useLighting||!m.useMetalness||m.metalness!==1)continue;
    let diffuse=copies.get(m);
    if(!diffuse){diffuse=m.clone();diffuse.name='original-sky-terrain-diffuse';diffuse.useMetalness=false;diffuse.metalness=0;
     diffuse.diffuseVertexColor=true;diffuse.specularVertexColor=false;diffuse.specular.set(0,0,0);diffuse.update();copies.set(m,diffuse);}
    mi.material=diffuse;
   }
  },
  destroy(){for(const m of copies.values())m.destroy();copies.clear();},
 };
}
