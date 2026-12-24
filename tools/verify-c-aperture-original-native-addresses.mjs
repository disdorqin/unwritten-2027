// CPU-only feasibility audit. Map exact original C review selectors into
// current ordinary native GLB instancing address space. Never rewrite V/S.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {originalWarriorCityPins} from '../src/shared/original-warrior-city-pins.ts';
import {originalRiverCenterPins} from '../src/shared/original-deep-river-pins.ts';
import {originalDeepAperturePins} from '../src/client/engine/physics/original-deep-aperture-owner.ts';
const digest=b=>createHash('sha256').update(b).digest('hex');
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const mult=(a,b)=>Array.from({length:16},(_,i)=>{const r=i%4,c=Math.floor(i/4);return Array.from({length:4},(_,k)=>a[k*4+r]*b[c*4+k]).reduce((x,y)=>x+y,0);});
function trs(t=[0,0,0],q=[0,0,0,1],s=[1,1,1]){
 const [x,y,z,w]=q,[sx,sy,sz]=s,x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=w*x2,wy=w*y2,wz=w*z2;
 return [(1-(yy+zz))*sx,(xy+wz)*sx,(xz-wy)*sx,0,(xy-wz)*sy,(1-(xx+zz))*sy,(yz+wx)*sy,0,(xz+wy)*sz,(yz-wx)*sz,(1-(xx+yy))*sz,0,...t,1];
}
const delta=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const point=(v,m)=>{
 const [x,y,z]=v,w=1/(m[3]*x+m[7]*y+m[11]*z+m[15]);
 return [(m[0]*x+m[4]*y+m[8]*z+m[12])*w,-(m[2]*x+m[6]*y+m[10]*z+m[14])*w,(m[1]*x+m[5]*y+m[9]*z+m[13])*w];
};
async function bytes(p){const b=await readFile('public'+p.uri);assert.equal(b.length,p.bytes);assert.equal(digest(b),p.sha256);return b;}
function glb(b){const n=b.readUInt32LE(12);assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(20+n+4),0x004e4942);return {j:JSON.parse(b.subarray(20,20+n)),bin:b.subarray(20+n+8)};}
function accessor(j,bin,i,width){
 const a=j.accessors[i],v=j.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4,5126:4}[a.componentType];
 assert(size&&v.buffer===0&&!a.sparse&&!a.normalized);
 const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??width*size;
 const get=(r,k)=>{const o=start+r*stride+k*size;return a.componentType===5126?bin.readFloatLE(o):a.componentType===5125?bin.readUInt32LE(o):a.componentType===5123?bin.readUInt16LE(o):bin.readUInt8(o);};
 return {count:a.count,getRow:r=>Array.from({length:width},(_,k)=>get(r,k)),get:r=>get(r,0)};
}
function triHash(j,bin,meshId,m){
 const triangles=[];
 for(const p of j.meshes[meshId].primitives){
  if((p.mode??4)!==4)return;
  const pos=accessor(j,bin,p.attributes.POSITION,3),idx=p.indices!==undefined?accessor(j,bin,p.indices,1):{count:pos.count,get:r=>r};
  for(let k=0;k<idx.count;k+=3){const tri=[0,1,2].map(i=>point(pos.getRow(idx.get(k+i)),m));triangles.push(tri);}
 }
 return {count:triangles.length,hash:digest(JSON.stringify(triangles))};
}
function addressOwners(j,bin){
 const rows=[];
 function visit(i,parent){
  const n=j.nodes[i],world=mult(parent,n.matrix??trs(n.translation,n.rotation,n.scale));
  if(n.mesh!==undefined){
   const a=n.extensions?.EXT_mesh_gpu_instancing?.attributes;
   if(a){
    const t=accessor(j,bin,a.TRANSLATION,3),r=accessor(j,bin,a.ROTATION,4),s=accessor(j,bin,a.SCALE,3);assert.equal(t.count,r.count);assert.equal(t.count,s.count);
    for(let k=0;k<t.count;k++)rows.push({node:i,instance:k,mesh:n.mesh,matrix:mult(world,trs(t.getRow(k),r.getRow(k),s.getRow(k)))});
   }else rows.push({node:i,instance:null,mesh:n.mesh,matrix:world});
  }
  for(const c of n.children??[])visit(c,world);
 }
 for(const i of j.scenes[j.scene??0].nodes)visit(i,identity);
 return rows;
}
// Preserve the entire original GLB BIN as a byte-identical prefix. Only
// reviewed instance attributes on affected nodes are retargeted to newly
// appended compact accessors; all meshes, textures, unrelated instances,
// and source buffers remain bit-identical.
function openVariant(original,removed){
 const {j,bin}=glb(original),doc=structuredClone(j),byNode=new Map(),parts=[bin];let length=bin.length;
 assert.equal(doc.buffers.length,1);assert.equal(doc.buffers[0].uri,undefined);
 for(const h of removed){assert(Number.isSafeInteger(h.instance)&&h.matrixMaxDelta===0&&h.triangleHashMatch);const a=byNode.get(h.node)??new Set();assert(!a.has(h.instance));a.add(h.instance);byNode.set(h.node,a);}
 const append=b=>{const pad=(4-length%4)%4;if(pad){parts.push(Buffer.alloc(pad));length+=pad;}const start=length;parts.push(b);length+=b.length;return start;};
 const componentSize={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},typeWidth={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
 for(const [nodeIndex,skip] of byNode){
  const n=j.nodes[nodeIndex],a=n.extensions?.EXT_mesh_gpu_instancing?.attributes;assert(a);
  const next=doc.nodes[nodeIndex].extensions.EXT_mesh_gpu_instancing.attributes,instanceCount=j.accessors[a.TRANSLATION].count;
  assert(skip.size<instanceCount&&[...skip].every(i=>i>=0&&i<instanceCount));
  for(const [name,index] of Object.entries(a)){
   const prior=j.accessors[index],v=j.bufferViews[prior.bufferView],w=typeWidth[prior.type],component=componentSize[prior.componentType],size=w*component;
   assert(w&&component&&v.buffer===0&&!prior.sparse&&prior.count===instanceCount&&(!v.byteStride||v.byteStride>=size));
   const src=(v.byteOffset??0)+(prior.byteOffset??0),stride=v.byteStride??size,kept=[];
   for(let i=0;i<instanceCount;i++)if(!skip.has(i)){const at=src+i*stride;assert(at+size<=bin.length);kept.push(bin.subarray(at,at+size));}
   const data=Buffer.concat(kept),offset=append(data),viewIndex=doc.bufferViews.length;
   doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,...(v.target!==undefined?{target:v.target}:{})});
   const fresh={...prior,bufferView:viewIndex,byteOffset:0,count:kept.length};
   if(prior.min||prior.max){
    // Exported instancing TRS bounds are FLOAT32. Recompute against exact
    // retained bytes instead of retaining extrema of removed instances.
    assert.equal(prior.componentType,5126);
    const lo=Array(w).fill(Infinity),hi=Array(w).fill(-Infinity);
    for(let i=0;i<kept.length;i++)for(let k=0;k<w;k++){const x=data.readFloatLE(i*size+k*4);lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);}
    if(prior.min)fresh.min=lo;if(prior.max)fresh.max=hi;
   }
   next[name]=doc.accessors.length;doc.accessors.push(fresh);
  }
 }
 doc.buffers[0].byteLength=length;
 const allBin=Buffer.concat([...parts,Buffer.alloc((4-length%4)%4)]),json=Buffer.from(JSON.stringify(doc)),padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,0x20)]);
 const header=Buffer.alloc(20),binHead=Buffer.alloc(8);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(20+padded.length+8+allBin.length,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);binHead.writeUInt32LE(allBin.length,0);binHead.writeUInt32LE(0x004e4942,4);
 const result=Buffer.concat([header,padded,binHead,allBin]),actual=glb(result);
 assert(actual.bin.subarray(0,bin.length).equals(bin),'original BIN prefix changed');
 assert.deepEqual(actual.j.meshes,j.meshes);assert.deepEqual(actual.j.materials,j.materials);assert.deepEqual(actual.j.images,j.images);assert.deepEqual(actual.j.textures,j.textures);
 const oldRows=addressOwners(j,bin).filter(x=>!byNode.get(x.node)?.has(x.instance)),newRows=addressOwners(actual.j,actual.bin);
 assert.equal(oldRows.length,newRows.length);for(let i=0;i<oldRows.length;i++){assert.equal(oldRows[i].node,newRows[i].node);assert.equal(oldRows[i].mesh,newRows[i].mesh);assert.equal(delta(oldRows[i].matrix,newRows[i].matrix),0,'retained instance changed');}
 return {result,retainedInstanceRecords:newRows.length,removedInstanceRecords:removed.length,originalBinSha256:digest(bin)};
}
const buildMode=process.argv.includes('--build'),verifyMode=process.argv.includes('--verify'),out=[];
for(const [group,assets] of [['river',[originalRiverCenterPins.shell]],['city',originalWarriorCityPins.visual.filter(p=>p.id!=='forge')]]){
 const raw=await bytes(originalDeepAperturePins[group]),source=JSON.parse(raw.toString('utf8'));
 const selectors=source.selectors,found=selectors.map(x=>({sourceId:x.sourceId,matrixNear:[],exact:[]}));
 for(const p of assets){
  const {j,bin}=glb(await bytes(p));
  for(const row of addressOwners(j,bin))for(let i=0;i<selectors.length;i++){
   const s=selectors[i],d=delta(s.matrix,row.matrix);if(d>1e-4)continue;
   const h=triHash(j,bin,row.mesh,s.matrix),hit={uri:p.uri,node:row.node,instance:row.instance,mesh:row.mesh,matrixMaxDelta:d,triangles:h?.count,triangleHashMatch:h?.hash===s.triangleSha256};
   found[i].matrixNear.push(hit);if(hit.triangleHashMatch&&hit.triangles===s.triangleCount)found[i].exact.push(hit);
  }
 }
 assert(found.every(x=>x.exact.length===1),'unresolved native selector '+group+' '+JSON.stringify(found.filter(x=>x.exact.length!==1)));
 const removed=found.filter(x=>x.sourceId!==null).map(x=>({sourceId:x.sourceId,...x.exact[0]})),retained=found.filter(x=>x.sourceId===null).map(x=>({sourceId:null,...x.exact[0]}));
 const byUri=new Map();for(const hit of removed){const a=byUri.get(hit.uri)??[];a.push(hit);byUri.set(hit.uri,a);}
 assert.equal(byUri.size,1,'expected one native V owner sector per reviewed aperture');const [uri,targets]=[...byUri.entries()][0],p=assets.find(a=>a.uri===uri);
 const original=await bytes(p),{result,retainedInstanceRecords,removedInstanceRecords,originalBinSha256}=openVariant(original,targets);
 const target='/models/world-v4/legacy/original-c-native-aperture-r1/'+group+'-open.glb';
 const record={group,apertureEnvelopeSha256:source.apertureEnvelopeSha256,oldSourceSupportSha256:originalDeepAperturePins[group].sha256,original:p,open:{uri:target,bytes:result.length,sha256:digest(result)},originalBinSha256,removedInstanceRecords,retainedInstanceRecords,removed,retainedSourceSelectors:retained};
 out.push(record);
 if(buildMode){await mkdir('public/models/world-v4/legacy/original-c-native-aperture-r1',{recursive:true});await writeFile('public'+target,result,{flag:'wx'});}
 if(verifyMode)assert((await readFile('public'+target)).equals(result),'changed derived native V');
 console.log(JSON.stringify({group,selectors:found.length,uniqueExact:true,matrixMaxDelta:Math.max(...found.map(x=>x.exact[0].matrixMaxDelta)),original:p.uri,derived:target,removedInstanceRecords,retainedInstanceRecords,retainedSourceSelectors:retained.length,derivedBytes:result.length,scope:'candidate native V only; no source S owner replacement or entry'}));

}
const manifest=Buffer.from(JSON.stringify({schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',rows:out,scope:'Exact original native V selector removals; candidate jamb owns approved fragments. Original S and runtime owner transaction still required.'},null,2)+'\n');
if(buildMode)await writeFile('src/shared/original-c-native-aperture-variants.json',manifest,{flag:'wx'});
if(verifyMode)assert((await readFile('src/shared/original-c-native-aperture-variants.json')).equals(manifest),'changed V variant manifest');
