// Conservative native-prototype visual LOD experiment. Keep all originals and
// independent physical sidecars. No runtime LOD registration.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from 'meshoptimizer';
await MeshoptSimplifier.ready;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),pub=path.join(root,'public'),source=path.join(root,'assets-source/world-v4/underground/native-vki');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function parse(b){const n=b.readUInt32LE(12);return [JSON.parse(b.toString('utf8',20,20+n)),b.subarray(28+n,28+n+b.readUInt32LE(20+n))]}
function pack(j,b){const js0=Buffer.from(JSON.stringify(j)),js=Buffer.concat([js0,Buffer.alloc((4-js0.length%4)%4,32)]),bin=Buffer.concat([b,Buffer.alloc((4-b.length%4)%4)]),h=Buffer.alloc(28);j.buffers[0].byteLength=b.length;h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+js.length+bin.length,8);h.writeUInt32LE(js.length,12);h.write('JSON',16);h.writeUInt32LE(bin.length,20);h.write('BIN\0',24);return Buffer.concat([h.subarray(0,20),js,h.subarray(20),bin])}
function vec(j,b,i){const a=j.accessors[i],v=j.bufferViews[a.bufferView];if(a.componentType!==5126||a.type!=='VEC3'||a.sparse)throw Error('unsupported positions');const out=new Float32Array(a.count*3);for(let k=0;k<a.count;k++)for(let l=0;l<3;l++)out[k*3+l]=b.readFloatLE((v.byteOffset??0)+(a.byteOffset??0)+k*(v.byteStride??12)+4*l);return out}
function indices(j,b,i){const a=j.accessors[i],v=j.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4}[a.componentType];if(!size||a.sparse)throw Error('unsupported indices');const out=new Uint32Array(a.count);for(let k=0;k<a.count;k++)out[k]=b.readUIntLE((v.byteOffset??0)+(a.byteOffset??0)+k*size,size);return out}
const catalog=read(path.join(source,'compiled-catalog.json')),dest=path.join(pub,'models/world-v4/underground/native-vki/lod-candidates');fs.mkdirSync(dest,{recursive:true});
const rows=[];
for(const a of catalog.assets){
 const r=catalog.report.find(r=>r.assetId===a.assetId),uri=a.visual.lods[0].uri,raw=fs.readFileSync(path.join(pub,uri.slice(1))),[j,b]=parse(raw);
 const eligible=/Prop_(Mine_Cart|Mine_ToolRack|Mine_Bench|Mine_OrePile|Mine_Wheelbarrow|Vein_|Crystals|Stalagmites|Boulders|Statue_|Throne_|Brazier_|Forge_|Anvil_|Banner_|Mushrooms_)/.test(r.sourceId);
 if(!eligible){rows.push({assetId:a.assetId,sourceUri:uri,status:'retained-structural-or-special',sourceTriangles:r.triangles,lodTriangles:r.triangles});continue}
 const parts=[b];let offset=b.length,before=0,after=0,error=0;
 for(const mesh of j.meshes)for(const p of mesh.primitives){
  if(p.indices===undefined||(p.mode??4)!==4)throw Error('not triangle indexed');
  const idx=indices(j,b,p.indices),pos=vec(j,b,p.attributes.POSITION);before+=idx.length/3;
  const target=Math.max(12,Math.floor(idx.length*.6/3)*3);
  let out=idx,e=0;
  if(target<idx.length)[out,e]=MeshoptSimplifier.simplify(idx,pos,3,target,.025,['LockBorder','ErrorAbsolute']);
  if(e>.025001||out.length<3||out.length>=idx.length){out=idx;e=0}
  error=Math.max(e,error);after+=out.length/3;
  if(out===idx)continue;
  const pad=Buffer.alloc((4-offset%4)%4);parts.push(pad);offset+=pad.length;
  const block=Buffer.from(out.buffer,out.byteOffset,out.byteLength);parts.push(block);
  j.bufferViews.push({buffer:0,byteOffset:offset,byteLength:block.length,target:34963});
  j.accessors.push({bufferView:j.bufferViews.length-1,componentType:5125,count:out.length,type:'SCALAR',min:[Math.min(...out)],max:[Math.max(...out)]});
  p.indices=j.accessors.length-1;offset+=block.length;
 }
 if(after>=before){rows.push({assetId:a.assetId,sourceUri:uri,status:'retained-error-or-seam-limit',sourceTriangles:before,lodTriangles:after});continue}
 const bytes=Buffer.concat(parts);j.buffers[0].byteLength=bytes.length;
 const output=pack(j,bytes),name=path.basename(uri,'.glb')+'-lod1.glb',dst=path.join(dest,name);
 if(!fs.existsSync(dst)||sha(fs.readFileSync(dst))!==sha(output))fs.writeFileSync(dst,output);
 rows.push({assetId:a.assetId,sourceUri:uri,sourceSha256:sha(raw),uri:'/'+path.relative(pub,dst).replaceAll('\\','/'),sha256:sha(output),status:'simplified-candidate',sourceTriangles:before,lodTriangles:after,reportedAbsoluteErrorMeters:error,originalVertexBufferPreserved:true,collisionUri:a.collision.uri});
}
const selected=rows.filter(r=>r.status==='simplified-candidate');fs.writeFileSync(path.join(source,'lod-candidates.json'),JSON.stringify({candidateOnly:true,method:'meshoptimizer LockBorder ErrorAbsolute 0.025m target 60% triangles; original source remains LOD0 and default LOD1; physical sidecars unchanged',rows},null,2)+'\n');
console.log('NATIVE_LOD',selected.length,'/',rows.length,selected.reduce((n,r)=>n+r.sourceTriangles,0),'->',selected.reduce((n,r)=>n+r.lodTriangles,0));
