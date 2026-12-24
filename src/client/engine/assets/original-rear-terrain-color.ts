// Apply Q1's reviewed terrain palette to the existing, pinned production top
// tiles. Same source positions, normals, indices, S, materials and ownership.
// The detached preview used this exact function; the Host previously did not.
import {rearTerrainColor} from '../../../../tools/asset-pipeline/export-legacy/q1/rear-art-terrain-style';
type View={buffer:number;byteOffset?:number;byteLength:number;byteStride?:number};
type Accessor={bufferView?:number;byteOffset?:number;type:string;count:number;componentType:number;normalized?:boolean;sparse?:unknown};
type Gltf={asset?:{generator?:string};nodes?:{name?:string;mesh?:number}[];bufferViews?:View[];accessors?:Accessor[];meshes?:{primitives:{attributes:Record<string,number>}[]}[]};
export const isOriginalRearTopTile=(uri:string)=>/^\/models\/world-v4\/legacy\/original-rear-ground-r1\/tile-0[0-7][0-9]\.glb(?:[?#]|$)/.test(uri);
type Done=(error:unknown,bytes?:Uint8Array|null)=>void;
export function createOriginalRearTerrainColorPort(){
 const selected=new Map<View,{position:View;normal:View;count:number;channels:number}>();
 let ready!:()=>void;const planned=new Promise<void>(r=>{ready=r;});
 const floats=(a:Accessor|undefined,v:View|undefined,channels:number,count:number)=>!!a&&!!v&&a.componentType===5126&&!a.normalized&&!a.sparse&&!a.byteOffset&&!v.byteStride&&a.count===count&&v.byteLength===count*channels*4;
 return {
 global:{preprocess(g:Gltf){try{
  if(g.asset?.generator!=='UNWRITTEN D2 installed geometry capture')return;
  const top=new Set(g.nodes?.filter(n=>/^town-d2-r30-top-\d+:\d+$/.test(n.name??'')).map(n=>n.mesh)??[]);
  for(const i of top){if(i===undefined)continue;for(const {attributes:a} of g.meshes?.[i]?.primitives??[]){
   const pos=g.accessors?.[a.POSITION!],norm=g.accessors?.[a.NORMAL!],col=g.accessors?.[a.COLOR_0!];
   const view=(x:Accessor|undefined)=>x?.bufferView===undefined?undefined:g.bufferViews?.[x.bufferView];
   const p=view(pos),n=view(norm),c=view(col),count=pos?.count??0,channels=col?.type==='VEC4'?4:3;
   if(!pos||!norm||!col||!p||!n||!c||pos.type!=='VEC3'||norm.type!=='VEC3'||!['VEC3','VEC4'].includes(col.type)||
      !Number.isSafeInteger(count)||count<1||count>20_000||!floats(pos,p,3,count)||!floats(norm,n,3,count)||!floats(col,c,channels,count)||
      g.accessors!.filter(x=>x.bufferView===col.bufferView).length!==1)continue;
   selected.set(c,{position:p,normal:n,count,channels});
  }}
 }finally{ready();}}},
 bufferView:{processAsync(v:View,buffers:readonly Promise<Uint8Array>[],done:Done){
  void planned.then(async()=>{const row=selected.get(v);if(!row)return null;
   const bytes=async(w:View)=>{const b=await buffers[w.buffer],o=w.byteOffset??0;if(!b||o<0||o+w.byteLength>b.byteLength)throw Error('invalid original rear top view');return b.subarray(o,o+w.byteLength);};
   const [p,n,old]=await Promise.all([bytes(row.position),bytes(row.normal),bytes(v)]);
   const pv=new DataView(p.buffer,p.byteOffset,p.byteLength),nv=new DataView(n.buffer,n.byteOffset,n.byteLength);
   const out=Uint8Array.from(old),cv=new DataView(out.buffer);let color:ReturnType<typeof rearTerrainColor>|undefined;
   for(let i=0;i<row.count;i++){const k=i*12,o=i*row.channels*4;const f=(a:DataView,j:number)=>a.getFloat32(k+j*4,true);
    color=rearTerrainColor(f(pv,0),-f(pv,2),f(pv,1),f(nv,0),f(nv,1),f(nv,2),color);
    cv.setFloat32(o,color.r,true);cv.setFloat32(o+4,color.g,true);cv.setFloat32(o+8,color.b,true);
   }
   return out;
  }).then(b=>done(null,b),done);
 }},
 };
}
