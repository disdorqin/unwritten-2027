// C-only offline meshopt proof. Original standards-compatible GLBs stay intact.
// Compression uses the project's existing installed meshoptimizer; no loader,
// engine dependency or public runtime edits.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
await MeshoptEncoder.ready;await MeshoptDecoder.ready;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const publicDir=path.join(root,'public');
const source=path.join(root,'assets-source/world-v4/underground',process.argv.includes('--c10')?'c6-pre/c10-incremental':process.argv.includes('--r5')?'r5/optimization':process.argv.includes('--scale-r3')?'scale-r2/optimization':'hlod');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const dump=(p,d)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(d,null,2)+'\n')};
function parse(b){
 if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('invalid GLB');
 const n=b.readUInt32LE(12),j=JSON.parse(b.toString('utf8',20,20+n));
 return [j,b.subarray(28+n,28+n+b.readUInt32LE(20+n))];
}
function pack(j,b){
 const json=Buffer.from(JSON.stringify(j)),pad=Buffer.alloc((4-json.length%4)%4,32),binPad=Buffer.alloc((4-b.length%4)%4);
 const js=Buffer.concat([json,pad]),bin=Buffer.concat([b,binPad]),header=Buffer.alloc(28);
 header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+js.length+bin.length,8);
 header.writeUInt32LE(js.length,12);header.write('JSON',16);header.writeUInt32LE(bin.length,20);header.write('BIN\0',24);
 return Buffer.concat([header.subarray(0,20),js,header.subarray(20),bin]);
}
function invariant(x,msg){if(!x)throw Error(msg)}
function compress(raw){
 const [j,b]=parse(raw);invariant(j.buffers.length===1,'expected single source buffer');
 const chunks=[];let offset=0,decodedBytes=0,compressedBytes=0;
 for(let i=0;i<j.bufferViews.length;i++){
  const v=j.bufferViews[i],start=v.byteOffset??0;
  invariant(v.buffer===0,'unexpected buffer');
  const block=b.subarray(start,start+v.byteLength);
  const acc=j.accessors.filter(a=>a.bufferView===i);
  invariant(acc.length===1&&!(acc[0].byteOffset??0),'unexpected shared accessor');
  const a=acc[0],index=v.target===34963,componentBytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType],components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
  invariant(componentBytes&&components,'unsupported accessor layout');
  const stride=index?componentBytes:(v.byteStride??componentBytes*components),count=a.count,mode=index?'INDICES':'ATTRIBUTES'; // preserve exact index order (TRIANGLES may cyclically rotate a triangle)
  invariant(index?[2,4].includes(stride):stride%4===0,'unsupported meshopt stride');
  invariant(block.length===count*stride,'count stride mismatch');
  const encoded=Buffer.from(MeshoptEncoder.encodeGltfBuffer(block,count,stride,mode));
  const decoded=new Uint8Array(block.length);
  MeshoptDecoder.decodeGltfBuffer(decoded,count,stride,encoded,mode,'NONE');
  invariant(Buffer.from(decoded).equals(block),'decoded mismatch '+i+' '+mode);
  const pad=Buffer.alloc((4-encoded.length%4)%4);
  v.extensions={...(v.extensions??{}),EXT_meshopt_compression:{buffer:0,byteOffset:offset,byteLength:encoded.length,byteStride:stride,count,mode,filter:'NONE'}};
  v.buffer=1;chunks.push(encoded,pad);offset+=encoded.length+pad.length;decodedBytes+=block.length;compressedBytes+=encoded.length;
 }
 // EXT_meshopt_compression spec fallback buffer: no URI or payload, marked
 // fallback; the required extension must be decoded by a compatible consumer.
 // Standard uncompressed input remains the selected default until A approves.
 const bin=Buffer.concat(chunks);
 j.buffers=[{byteLength:bin.length},{byteLength:b.length,extensions:{EXT_meshopt_compression:{fallback:true}}}];
 j.extensionsUsed=[...new Set([...(j.extensionsUsed??[]),'EXT_meshopt_compression'])];
 j.extensionsRequired=[...new Set([...(j.extensionsRequired??[]),'EXT_meshopt_compression'])];
 return {data:pack(j,bin),decodedBytes,compressedBytes,views:j.bufferViews.length};
}
const catalog=read(path.join(source,'catalog.json'));const rows=[];
for(const r of catalog.groups){
 const p=path.join(publicDir,r.uri.replace(/^\//,'')),raw=fs.readFileSync(p);
 invariant(sha(raw)===r.sha256,'source hash');
 const {data,decodedBytes,compressedBytes,views}=compress(raw);
 const out=p.replace(/\.glb$/,'.meshopt.glb');if(!fs.existsSync(out)||sha(fs.readFileSync(out))!==sha(data))fs.writeFileSync(out,data);
 // Reopen compressed artifact, independently decode every bufferView and
 // compare to the actual original buffer. No decoder mock.
 const [orig,b]=parse(raw),[j,c]=parse(fs.readFileSync(out));
 for(let i=0;i<j.bufferViews.length;i++){
  const v=j.bufferViews[i],e=v.extensions.EXT_meshopt_compression;
  const target=new Uint8Array(v.byteLength);
  MeshoptDecoder.decodeGltfBuffer(target,e.count,e.byteStride,c.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);
  const o=orig.bufferViews[i];invariant(Buffer.from(target).equals(b.subarray(o.byteOffset??0,(o.byteOffset??0)+o.byteLength)),'reopen mismatch');
 }
 rows.push({sourceUri:r.uri,uri:'/'+path.relative(publicDir,out).replaceAll('\\','/'),sha256:sha(data),sourceSha256:r.sha256,rawBytes:raw.length,bytes:data.length,decodedBytes,compressedBytes,bufferViews:views,exactDecoded:true});
}
const stats={files:rows.length,rawBytes:rows.reduce((n,r)=>n+r.rawBytes,0),compressedBytes:rows.reduce((n,r)=>n+r.bytes,0),bufferViews:rows.reduce((n,r)=>n+r.bufferViews,0)};
dump(path.join(source,'meshopt-catalog.json'),{candidateOnly:true,extension:'EXT_meshopt_compression',default:'uncompressed until A consumer acceptance',stats,rows});
console.log('MESHOPT',JSON.stringify(stats));
