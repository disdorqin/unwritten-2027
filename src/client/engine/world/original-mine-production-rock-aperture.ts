import {originalCrystalMouthIndices} from './original-crystal-mine-mouth';

export type RockTriangles={positions:Float32Array;normals:Float32Array;indices:ArrayLike<number>};
/** Copy a canonical R1 aperture onto the equivalent visual primitives.
 * Ordered position+normal bits include winding and distinguish signed zero.
 * The existing R1 cut must already be present and must match every index. */
export function mapProductionRockAperture(source:RockTriangles,parts:readonly RockTriangles[]){
 const {positions,normals,indices}=source;
 if(positions.length!==50646*3||normals.length!==positions.length)throw Error('unrecognized R1 vertex buffer');
 const expected=originalCrystalMouthIndices(positions);
 if(indices.length!==expected.indices.length||expected.indices.some((v,k)=>indices[k]!==v))
  throw Error('unrecognized R1 aperture index buffer');
 const words=(a:Float32Array)=>new Uint32Array(a.buffer,a.byteOffset,a.length);
 const key=(p:Uint32Array,n:Uint32Array,a:number,b:number,c:number)=>{
  let s='';
  for(const i of [a,b,c])for(let d=0;d<3;d++)s+=p[i*3+d]!.toString(16)+':'+n[i*3+d]!.toString(16)+':';
  return s;
 };
 // removed[] uses the first vertex index of each omitted triangle.
 const sp=words(positions),sn=words(normals),keys=new Set(expected.removed.map(i=>key(sp,sn,i,i+1,i+2)));
 if(keys.size!==20)throw Error('duplicate R1 aperture signatures');
 const seen=new Set<string>();
 let dropped=0,total=0;
 const mapped=parts.map(({positions:p,normals:n,indices:src})=>{
  if(p.length%3||p.length!==n.length||src.length%3)throw Error('unrecognized production rock primitive');
  total+=src.length;
  const vp=words(p),vn=words(n),keep=new Uint16Array(src.length);let k=0;
  for(let i=0;i<src.length;i+=3){
   const a=src[i]!,b=src[i+1]!,c=src[i+2]!;
   if([a,b,c].some(v=>!Number.isInteger(v)||v<0||v>65535||v*3+2>=p.length))throw Error('production rock index range');
   // Only possible planar aperture triangles require the expensive bit key.
   if([a,b,c].every(v=>Math.abs(p[v*3+2]!-140)<1e-5)){
    const signature=key(vp,vn,a,b,c);
    if(keys.has(signature)){
     if(seen.has(signature))throw Error('duplicate production rock aperture signature');
     seen.add(signature);dropped++;continue;
    }
   }
   keep[k++]=a;keep[k++]=b;keep[k++]=c;
  }
  return k===src.length?undefined:keep.slice(0,k);
 });
 if(total!==50646||dropped!==20)throw Error('incomplete production rock aperture identity');
 return {mapped,removed:dropped,remaining:total-dropped*3};
}
