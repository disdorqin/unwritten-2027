/** Offline geometry-only replacement for the exact four frozen Q1 cells.
 * LOD0 copies the original quantized attributes byte-for-byte for every
 * retained vertex. LOD1/2 derive from that cleaned mesh, never collision.
 * No original files are modified. */
import {MeshoptSimplifier} from 'meshoptimizer';
import {BufferGeometry,Float32BufferAttribute} from 'three';
import {createHash} from 'node:crypto';
await MeshoptSimplifier.ready;MeshoptSimplifier.useExperimentalFeatures=true;
const digest=b=>createHash('sha256').update(b).digest('hex');
export function buildWorkshopSplitVariants(b,remove,paint=new Map()){
 const len=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+len).toString()),bin=b.subarray(28+len);
 const p=g.meshes[0].primitives[0],get=id=>{const a=g.accessors[id],v=g.bufferViews[a.bufferView];return {a,start:(v.byteOffset??0)+(a.byteOffset??0),stride:v.byteStride};};
 const P=get(p.attributes.POSITION),N=get(p.attributes.NORMAL),C=get(p.attributes.COLOR_0),I=get(p.indices);
 if(P.a.componentType!==5126||N.a.componentType!==5120||C.a.componentType!==5121||!N.a.normalized||!C.a.normalized||![5123,5125].includes(I.a.componentType)||P.stride||N.stride||C.stride||I.stride)throw Error('unexpected frozen Q1 attribute layout');
 const pos=id=>[0,1,2].map(i=>bin.readFloatLE(P.start+id*12+i*4)),normal=id=>[0,1,2].map(i=>bin.readInt8(N.start+id*3+i)),rawColor=id=>[0,1,2].map(i=>bin.readUInt8(C.start+id*3+i));
 const index=i=>I.a.componentType===5125?bin.readUInt32LE(I.start+i*4):bin.readUInt16LE(I.start+i*2);
 const signature=a=>a.map(p=>p.join(',')).sort().join(';');
 const remaining=new Map(remove),retained=[],overrides=new Map(),painted=new Set();
 const color=id=>overrides.get(id)??rawColor(id);
 for(let i=0;i<I.a.count;i+=3){
  const ids=[index(i),index(i+1),index(i+2)],k=signature(ids.map(pos)),n=remaining.get(k)??0;
  if(n>0){remaining.set(k,n-1);continue;}
  retained.push(...ids);
  const brush=paint.get(k);if(!brush)continue;painted.add(k);
  for(const id of ids){const value=brush.get(pos(id).join(','));if(!value)continue;
   const last=overrides.get(id);if(last&&String(last)!==String(value))throw Error('conflicting original paint vertex');overrides.set(id,value);
  }
 }
 if([...remaining.values()].some(n=>n!==0)||I.a.count-retained.length!==3*[...remove.values()].reduce((a,b)=>a+b,0))throw Error('non-exact triangle removal');
 function compact(ids,merge=false){
  const map=new Map(),positions=[],normals=[],colors=[],indices=[];
  for(const i of ids){
   const q=pos(i),c=color(i),n=normal(i),k=merge?q.join(',')+';'+c.join(','):i;
   let j=map.get(k);if(j===undefined){j=map.size;map.set(k,j);positions.push(...q);normals.push(...n);colors.push(...c);}
   indices.push(j);
  }
  return {positions,normals,colors,indices};
 }
 function encode(data,name){
  const P=new Float32Array(data.positions),N=new Int8Array(data.normals),C=new Uint8Array(data.colors),I=P.length/3<=65536?new Uint16Array(data.indices):new Uint32Array(data.indices),pieces=[],views=[],accessors=[];
  let offset=0;
  function append(a,componentType,type,count,target,normalized=false,min,max){
   const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength);views.push({buffer:0,byteOffset:offset,byteLength:b.length,target});
   accessors.push({bufferView:views.length-1,componentType,type,count,...(normalized?{normalized:true}:{}),...(min?{min,max}:{})});pieces.push(b);offset+=b.length;
   const pad=(4-offset%4)%4;if(pad){pieces.push(Buffer.alloc(pad));offset+=pad;}return accessors.length-1;
  }
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<P.length;i++) {const k=i%3;min[k]=Math.min(min[k],P[i]);max[k]=Math.max(max[k],P[i]);}
  const attributes={POSITION:append(P,5126,'VEC3',P.length/3,34962,false,min,max),NORMAL:append(N,5120,'VEC3',N.length/3,34962,true),COLOR_0:append(C,5121,'VEC3',C.length/3,34962,true)};
  const indices=append(I,I.BYTES_PER_ELEMENT===2?5123:5125,'SCALAR',I.length,34963,false,[0],[P.length/3-1]);
  const binary=Buffer.concat(pieces),doc={asset:{version:'2.0',generator:'UNWRITTEN exact workshop split'},scene:0,scenes:[{nodes:[0]}],nodes:[{name,mesh:0}],materials:g.materials,meshes:[{name,primitives:[{attributes,indices,material:0,mode:4}]}],buffers:[{byteLength:binary.length}],bufferViews:views,accessors};
  let json=Buffer.from(JSON.stringify(doc)),pad=(4-json.length%4)%4;if(pad)json=Buffer.concat([json,Buffer.alloc(pad,32)]);
  const header=Buffer.alloc(20),binHeader=Buffer.alloc(8);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+binary.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);binHeader.writeUInt32LE(binary.length,0);binHeader.writeUInt32LE(0x004e4942,4);
  const bytes=Buffer.concat([header,json,binHeader,binary]);
  return {bytes,sha256:digest(bytes),triangles:I.length/3,bounds:{min,max}};
 }
 if(painted.size!==paint.size)throw Error('non-exact ground paint owner '+painted.size+'/'+paint.size);
 const near=compact(retained);
 // Compare every retained corner against its original quantized source.
 for(let i=0;i<retained.length;i++){
  const from=retained[i],to=near.indices[i]*3;
  for(const [dst,src] of [[near.positions,pos(from)],[near.normals,normal(from)],[near.colors,color(from)]])for(let k=0;k<3;k++)if(dst[to+k]!==src[k])throw Error('retained vertex drift');
 }
 const variants=[encode(near,'workshop-free-lod0')],merged=compact(retained,true);
 const sourceIndices=Uint32Array.from(merged.indices),positions=Float32Array.from(merged.positions),colors=Float32Array.from(merged.colors,x=>x/255);
 for(const ratio of [.55,.22]){
  const [idx]=MeshoptSimplifier.simplifyWithAttributes(sourceIndices,positions,3,colors,3,[.2,.2,.2],null,Math.max(3,Math.floor(sourceIndices.length*ratio/3)*3),ratio>.3?.15:.2,['Prune']);
  if(!idx.length||idx.length>=sourceIndices.length)throw Error('invalid split decimation');
  const map=new Map(),p=[],c=[],i=[];
  for(const v of idx){let k=map.get(v);if(k===undefined){k=map.size;map.set(v,k);p.push(...merged.positions.slice(v*3,v*3+3));c.push(...merged.colors.slice(v*3,v*3+3));}i.push(k);}
  const geom=new BufferGeometry();geom.setAttribute('position',new Float32BufferAttribute(p,3));geom.setIndex(i);geom.computeVertexNormals();
  const n=Array.from(geom.getAttribute('normal').array,x=>Math.round(Math.max(-1,Math.min(1,x))*127));geom.dispose();
  variants.push(encode({positions:p,normals:n,colors:c,indices:i},'workshop-free-lod'+variants.length));
 }
 return variants;
}
