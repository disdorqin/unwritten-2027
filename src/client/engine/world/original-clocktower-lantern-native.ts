import {Entity,Mesh,MeshInstance,StandardMaterial,type GraphicsDevice} from 'playcanvas';
import baked from './original-clocktower-east-lanterns-native.json';
import pin from '../../../shared/original-clocktower-east-lanterns-pin.json';

const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
export function buildOriginalClocktowerLanternNative(device:GraphicsDevice){
 if(baked.sourceSha256!==pin.sha256||baked.parts.length!==2)throw Error('clocktower lantern source pin differs');
 const root=new Entity('original-clocktower-east-lanterns');
 const meshes:Mesh[]=[],materials:StandardMaterial[]=[];
 const dispose=()=>{root.destroy();for(const mesh of meshes)mesh.destroy();for(const mat of materials)mat.destroy();};
 try {
  for(const p of baked.parts){
   const material=new StandardMaterial();materials.push(material);
   material.useSkybox=false;material.useMetalness=false;material.gloss=0;material.specular.set(0,0,0);
   if(p.unlit){
    material.useLighting=false;material.diffuse.set(0,0,0);material.emissive.set(1,1,1);
    material.emissiveVertexColor=true;material.vertexColorGamma=false;
   }else{
    material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.vertexColorGamma=false;
   }
   material.update();
   const mesh=new Mesh(device);meshes.push(mesh);
   mesh.setPositions(new Float32Array(bytes(p.position)));
   mesh.setNormals(new Float32Array(bytes(p.normal)));
   mesh.setColors(new Float32Array(bytes(p.linearRgb)),3);
   mesh.setIndices(new Uint16Array(bytes(p.indices)));
   mesh.update();
   const draw=new Entity(p.unlit?'original east lanterns light':'original east lanterns opaque');
   draw.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,draw)],castShadows:false,receiveShadows:!p.unlit});
   root.addChild(draw);
  }
  if(root.findComponents('render').length!==2)throw Error('clocktower lantern render components missing');
  return {root,dispose};
 }catch(e){dispose();throw e;}
}
