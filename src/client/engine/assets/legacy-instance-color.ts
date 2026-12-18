/** Preserve Three GLTFExporter EXT_mesh_gpu_instancing._COLOR_0.
 * PC 2.24.3 decodes TRS but does not consume this extension attribute.
 * A normal per-instance COLOR semantic uses PC's native standard shader:
 * no per-instance entities, no geometry changes, no backend-specific shader.
 */
import {StandardMaterial,VertexBuffer,VertexFormat,SEMANTIC_COLOR,SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,TYPE_FLOAT32,type Entity,type GraphicsDevice,type GraphNode} from 'playcanvas';
type View={byteStride?:number};
type Accessor={bufferView?:number;byteOffset?:number;componentType:number;count:number;type:string;normalized?:boolean;sparse?:unknown};
type GltfNode={extensions?:{EXT_mesh_gpu_instancing?:{attributes?:Record<string,number>}}};
type Gltf={nodes?:GltfNode[];accessors?:Accessor[];bufferViews?:View[]};
const prefix='uw-legacy-instance-color:';
export function readInstanceRgb(a:Accessor,bytes:Uint8Array,stride=12){
 if(a.type!=='VEC3'||a.componentType!==5126||a.normalized||a.sparse||!Number.isSafeInteger(a.count)||a.count<1||a.count>250000)throw Error('unsupported legacy instance color accessor');
 const start=a.byteOffset??0;
 if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(stride)||stride<12||start+(a.count-1)*stride+12>bytes.byteLength)throw Error('legacy instance color range');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Float32Array(a.count*3);
 for(let i=0;i<a.count;i++)for(let j=0;j<3;j++){const v=view.getFloat32(start+i*stride+j*4,true);if(!Number.isFinite(v)||v<0)throw Error('invalid legacy instance color');out[i*3+j]=v;}
 return out;
}
export function interleaveInstanceRgb(matrices:Float32Array,rgb:Float32Array){
 const count=rgb.length/3;if(!Number.isInteger(count)||matrices.length!==count*16)throw Error('legacy instance color count mismatch');
 const out=new Float32Array(count*20);
 for(let i=0;i<count;i++){const dst=i*20;out.set(matrices.subarray(i*16,i*16+16),dst);out.set(rgb.subarray(i*3,i*3+3),dst+16);out[dst+19]=1;}
 return out;
}
/** A constant instance tint can compose with mesh COLOR through native
 * linear material diffuse. Leave the two independent vertex streams alone. */
export function foldUniformLegacyTint(original:StandardMaterial,rgb:Float32Array){
 if(!original.useLighting||rgb.length<3||rgb.length%3!==0)return;
 const [r,g,b]=rgb;
 if(![r,g,b].every(v=>Number.isFinite(v)&&v>=0))return;
 for(let i=3;i<rgb.length;i+=3)if(rgb[i]!==r||rgb[i+1]!==g||rgb[i+2]!==b)return;
 const m=original.clone();
 const color=m.diffuse.linear();
 color.r*=r;color.g*=g;color.b*=b;color.gamma();
 m.name=original.name+' [legacy uniform RGB]';
 m.update();return m;
}
export function createLegacyInstanceColorPort(device:GraphicsDevice){
 const views=new Map<View,Uint8Array>(),colors=new Map<string,Float32Array>();
 const copies=new Map<StandardMaterial,StandardMaterial>();
 const uniformCopies=new Map<StandardMaterial,Map<string,StandardMaterial>>();
 let format:VertexFormat|undefined,decoded=0;
 const stats={groups:0,instances:0,bytes:0};
 function postprocess(g:Gltf,result:{nodes:GraphNode[]}){
  try{
   for(const [i,node] of (g.nodes??[]).entries()){
    const attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes,ci=attrs?._COLOR_0;
    if(ci===undefined)continue;
    const a=g.accessors?.[ci],v=a?.bufferView===undefined?undefined:g.bufferViews?.[a.bufferView],b=v&&views.get(v);
    if(!a||!v||!b||!result.nodes[i])throw Error('missing legacy instance color data');
    // Three GLTFExporter writes TRS for mesh.count, but serializes the
    // entire preallocated instanceColor BufferAttribute. Only the active
    // prefix is paired with TRS; verify all present TRS counts agree.
    const counts=['TRANSLATION','ROTATION','SCALE'].filter(k=>attrs?.[k]!==undefined).map(k=>g.accessors?.[attrs![k]]?.count);
    const active=counts[0];
    if(active===undefined||!Number.isSafeInteger(active)||active<1||counts.some(n=>n!==active)||a.count<active)throw Error('legacy color/TRS source count mismatch');
    const source=readInstanceRgb(a,b,v.byteStride);
    const rgb=source.length===active*3?source:source.slice(0,active*3);decoded+=rgb.byteLength;
    if(decoded>16*1024*1024)throw Error('legacy color decoded budget');
    const tag=prefix+i;colors.set(tag,rgb);result.nodes[i].tags.add(tag);
   }
  }finally{views.clear();}
 }
 function colorMaterial(original:StandardMaterial){
  let m=copies.get(original);if(m)return m;
  m=original.clone();m.name=original.name+' [legacy instance RGB]';m.vertexColorGamma=false;
  const emissive=!m.useLighting,previous=m.onUpdateShader;
  if(emissive){m.emissiveVertexColor=true;m.emissiveVertexColorChannel='rgb';}
  else{m.diffuseVertexColor=true;m.diffuseVertexColorChannel='rgb';}
  // Engine options-builder only detects mesh-vertex COLOR, not instance
  // COLOR. Explicitly admit this one verified native attribute.
  m.onUpdateShader=options=>{
   const o=previous?previous(options):options;
   o.litOptions.vertexColors=true;
   // The pinned runtime's dynamic texture-slot options are absent from
   // the generated StandardMaterialOptions declaration.
   const slots=o as typeof o&{emissiveVertexColor:boolean;emissiveVertexColorChannel:string;diffuseVertexColor:boolean;diffuseVertexColorChannel:string};
   if(emissive){slots.emissiveVertexColor=true;slots.emissiveVertexColorChannel='rgb';}
   else{slots.diffuseVertexColor=true;slots.diffuseVertexColorChannel='rgb';}
   return o;
  };
  m.update();copies.set(original,m);return m;
 }
 function apply(root:Entity){
  if(!colors.size)return;
  for(const c of root.findComponents('render')){
   const tag=c.entity.tags.list().find(t=>colors.has(t));if(!tag)continue;
   const rgb=colors.get(tag)!;
   for(const mi of c.meshInstances??[]){
    const old=mi.instancingData?.vertexBuffer;
    const conflict=()=>Error('legacy instance COLOR conflict '+JSON.stringify({tag,name:c.entity.name,expected:rgb.length/3,actual:old?.numVertices,mesh:!!mi.mesh,vertexColor:mi.mesh?.vertexBuffer.format.hasColor,material:mi.material?.constructor.name}));
    if(!old||old.numVertices*3!==rgb.length||!mi.mesh||!(mi.material instanceof StandardMaterial))throw conflict();
    if(mi.mesh.vertexBuffer.format.hasColor){
     // Palace carved columns have an authored per-vertex gradient and the
     // same tint on every original instance. Never drop either color.
     const original=mi.material,m=foldUniformLegacyTint(original,rgb);if(!m)throw conflict();
     const key=rgb[0]+'/'+rgb[1]+'/'+rgb[2],row=uniformCopies.get(original)??new Map<string,StandardMaterial>(),cached=row.get(key);
     if(cached){m.destroy();mi.material=cached;}else{row.set(key,m);uniformCopies.set(original,row);mi.material=m;}
     stats.groups++;stats.instances+=old.numVertices;
     continue;
    }
    const raw=old.lock(),matrices=raw instanceof ArrayBuffer?new Float32Array(raw):new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
    const data=interleaveInstanceRgb(matrices,rgb);
    format??=new VertexFormat(device,[...([SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR].map(semantic=>({semantic,components:4,type:TYPE_FLOAT32})))]);
    const material=colorMaterial(mi.material),vb=new VertexBuffer(device,format,old.numVertices,{data});
    const cull=mi.cull;mi.setInstancing(vb,cull);mi.material=material;
    // Native GLB parser owned the replaced buffer; hand ownership of
    // the replacement to the same engine MeshInstance lifecycle.
    mi.instancingData!._destroyVertexBuffer=true;old.destroy();
    stats.groups++;stats.instances+=old.numVertices;stats.bytes+=data.byteLength;
   }
  }
 }
 function destroy(){views.clear();colors.clear();for(const m of copies.values())m.destroy();copies.clear();
  for(const row of uniformCopies.values())for(const m of row.values())m.destroy();uniformCopies.clear();}
 return {hooks:{bufferView:{postprocess:(v:View,b:Uint8Array)=>{views.set(v,b);}},global:{postprocess}},apply,destroy,stats};
}
