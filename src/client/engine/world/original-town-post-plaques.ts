/** Restores the two real Canvas plaques omitted by the Node-only
 * landmark-post export. Source: dbd2c6e01 landmark-post.ts:249-273,301,386.
 * Attach to the actual post-office node so compiler localization and future
 * spatial chunk splits do not change their original building-relative pose. */
import {Entity,Mesh,MeshInstance,StandardMaterial,Texture,PIXELFORMAT_SRGBA8,FILTER_NEAREST,ADDRESS_CLAMP_TO_EDGE,type Application} from 'playcanvas';
export const originalPostPlaques=[
 {id:'exterior',text:'新年邮局',x:0,y:3.56,z:7.57,width:1.42},
 {id:'stamp',text:'纪念戳台',x:.46,y:.3+1.265+.244,z:-1.243,width:1.02},
] as const;
export function paintOriginalPostPlaque(canvas:HTMLCanvasElement,text:string){
 canvas.width=320;canvas.height=128;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('original post plaque Canvas2D unavailable');
 ctx.fillStyle='#522c29';ctx.fillRect(0,0,320,128);
 ctx.strokeStyle='#dfa86d';ctx.lineWidth=5;ctx.strokeRect(8,8,304,112);
 ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='700 55px "Microsoft YaHei", sans-serif';ctx.fillStyle='#ffe4b6';ctx.fillText(text,160,66);
 return canvas;
}
export function originalPostPlaqueGeometry(p:typeof originalPostPlaques[number]){
 const w=p.width/2,h=p.width*.4/2;
 return {positions:new Float32Array([-w,-h,0,w,-h,0,w,h,0,-w,h,0]),normals:new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),uvs:new Float32Array([0,1,1,1,1,0,0,0]),indices:new Uint16Array([0,1,2,0,2,3])};
}
export function createOriginalPostPlaques(app:Application){
 let parent:Entity|undefined,root:Entity|undefined;
 let resources:{mesh:Mesh;material:StandardMaterial;texture:Texture}[]=[];
 let disposed=false;
 function clear(){
  root?.destroy();root=undefined;parent=undefined;
  for(const r of resources){r.mesh.destroy();r.material.destroy();r.texture.destroy();}
  resources=[];
 }
 function attach(next:Entity|undefined){
  if(disposed||next===parent)return;
  clear();if(!next)return;
  const candidate=new Entity('original-post-plaque-companion');
  try{
   for(const p of originalPostPlaques){
    const canvas=paintOriginalPostPlaque(document.createElement('canvas'),p.text);
    const texture=new Texture(app.graphicsDevice,{name:'original-post-plaque:'+p.id,width:320,height:128,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,addressU:ADDRESS_CLAMP_TO_EDGE,addressV:ADDRESS_CLAMP_TO_EDGE});
    const material=new StandardMaterial(),mesh=new Mesh(app.graphicsDevice);resources.push({mesh,material,texture});
    texture.setSource(canvas);
    material.name='original post unlit:'+p.id;material.useLighting=false;material.useSkybox=false;material.diffuse.set(0,0,0);material.emissive.set(1,1,1);material.emissiveMap=texture;material.update();
    const d=originalPostPlaqueGeometry(p);
    mesh.setPositions(d.positions);mesh.setNormals(d.normals);mesh.setUvs(0,d.uvs);mesh.setIndices(d.indices);mesh.update();
    const entity=new Entity('original-post-plaque:'+p.id);entity.setLocalPosition(p.x,p.y,p.z);
    entity.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,entity)],castShadows:false,receiveShadows:false});
    candidate.addChild(entity);
   }
   next.addChild(candidate);parent=next;root=candidate;
  }catch(e){candidate.destroy();clear();throw e;}
 }
 return {attach,destroy(){if(disposed)return;disposed=true;clear();},mounted:()=>parent!==undefined};
}
