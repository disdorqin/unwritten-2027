import {isOriginalWestColorSeam,originalWestSeamColor} from './original-west-seam-color';
// PC 2.24.3 interleaves attributes a Uint32 at a time. Q1 packed RGB and
// signed normals in 3 bytes per vertex: fractional word offsets became zeros.
// Adapt only that known visual encoder on decode, not its verified source, S,
// indices, positions, material, collision, or asset identifiers.
type View={buffer:number;byteOffset?:number;byteLength:number;byteStride?:number};
type Accessor={bufferView?:number;byteOffset?:number;type:string;count:number;componentType:number;normalized?:boolean;sparse?:unknown};
type Gltf={asset?:{generator?:string};bufferViews?:View[];accessors?:Accessor[];meshes?:{primitives:{attributes:Record<string,number>}[]}[]};
export const isLegacyPackedCrater=(uri:string)=>/^\/models\/world-v4\/legacy\/(?:(?:q1\/crater|original-upper-tile-r1)\/q1-crater\.|original-crater-workshop-split-r[123]\/split-|original-crater-ground-detail-r1\/detail-)-?\d+\.-?\d+\.lod[0-2]\.glb(?:[?#]|$)/.test(uri);
type Done=(error:unknown,bytes?:Uint8Array|null)=>void;

export function createLegacyCraterStridePort(uri=""){
 const selected=new Map<View,{count:number;alpha:number;position?:View}>();
 const seam=isOriginalWestColorSeam(uri);
 let ready!:()=>void;
 const planned=new Promise<void>(resolve=>{ready=resolve;});
 return {
  global:{preprocess(g:Gltf){
   try{
    if(g.asset?.generator!=='UNWRITTEN-Q1 crater capture compiler'&&g.asset?.generator!=='UNWRITTEN exact workshop split')return;
    for(const mesh of g.meshes??[])for(const {attributes} of mesh.primitives)
     for(const [name,component,alpha] of [['NORMAL',5120,0],['COLOR_0',5121,255]] as const){
      const a=g.accessors?.[attributes[name]!],i=a?.bufferView,v=i===undefined?undefined:g.bufferViews?.[i];
      if(!a||!v||a.componentType!==component||a.type!=='VEC3'||!a.normalized||a.sparse||
       a.byteOffset||v.byteStride!==undefined||!Number.isSafeInteger(a.count)||a.count<1||a.count>500_000||
       v.byteLength!==a.count*3||g.accessors!.filter(x=>x.bufferView===i).length!==1)continue;
      const p=seam&&name==='COLOR_0'?g.accessors?.[attributes.POSITION!]:undefined;
      const pv=p?.bufferView===undefined?undefined:g.bufferViews?.[p.bufferView];
      const position=p&&pv&&p.type==='VEC3'&&p.componentType===5126&&!p.byteOffset&&!p.sparse&&
        p.count===a.count&&pv.byteStride===undefined&&pv.byteLength===a.count*12?pv:undefined;
      selected.set(v,{count:a.count,alpha,position});v.byteStride=4;
     }
   }finally{ready();}
  }},
  bufferView:{processAsync(v:View,buffers:readonly Promise<Uint8Array>[],done:Done){
   // PC creates the view promises just before its synchronous global hook.
   // Let that hook mark exact accessors before requesting the bytes.
   void planned.then(async()=>{
    const row=selected.get(v);if(!row)return null;
    const source=await buffers[v.buffer],offset=v.byteOffset??0;
    if(!source||offset<0||offset+v.byteLength>source.byteLength)throw Error('invalid packed crater view bounds');
    const position=row.position;
    let positions:DataView|undefined;
    if(position){
     const bytes=await buffers[position.buffer],start=position.byteOffset??0;
     if(!bytes||start<0||start+position.byteLength>bytes.byteLength)throw Error('invalid west seam position view');
     positions=new DataView(bytes.buffer,bytes.byteOffset+start,position.byteLength);
    }
    const out=new Uint8Array(row.count*4);
    for(let i=0,j=offset,k=0;i<row.count;i++,j+=3,k+=4){
     const color=positions&&originalWestSeamColor(positions.getFloat32(i*12,true),positions.getFloat32(i*12+4,true),source[j]!,source[j+1]!,source[j+2]!);
     out[k]=color?.[0]??source[j]!;out[k+1]=color?.[1]??source[j+1]!;out[k+2]=color?.[2]??source[j+2]!;out[k+3]=row.alpha;
    }
    return Object.assign(out,{byteStride:4});
   }).then(bytes=>done(null,bytes),done);
  }},
 };
}
