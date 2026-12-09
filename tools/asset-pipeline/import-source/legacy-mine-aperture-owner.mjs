/** Build a second, mutually exclusive original mine rock owner. Remove
 * only the twelve exact frozen source wall triangles from the existing
 * return-cut revision. The already-pinned candidate jamb owns remnants. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const oldPath='public/models/world-v4/legacy/original-return-r1/mine-cut.glb',envPath='public/models/world-v4/underground/runtime/c-aperture-mine-review.envelope.json',root='public/models/world-v4/legacy/original-return-r2-aperture';
const old=readFileSync(oldPath),envBytes=readFileSync(envPath);
assert.equal(sha(old),'067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd');
assert.equal(sha(envBytes),'edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4');
const env=JSON.parse(envBytes);assert.equal(env.sourceSelectors.length,12);assert.equal(env.entryAllowed,false);
const l=old.readUInt32LE(12),j=JSON.parse(old.subarray(20,20+l)),bin=old.subarray(28+l),p=j.meshes[0].primitives[0],a=j.accessors[p.attributes.POSITION],n=j.accessors[p.attributes.NORMAL],v=j.bufferViews[a.bufferView],nv=j.bufferViews[n.bufferView],m=j.nodes[1].matrix;
assert.equal(p.indices,undefined);assert.equal(a.componentType,5126);assert.equal(n.componentType,5126);assert.equal(v.byteStride,12);assert.equal(nv.byteStride,12);assert.equal(a.count,n.count);
const pos=k=>Array.from({length:3},(_,i)=>bin.readFloatLE(v.byteOffset+k*12+i*4));
const signature=(k)=>sha(bin.subarray(v.byteOffset+k*36,v.byteOffset+(k+1)*36));
const remove=new Set(),selectors=[];
for(const s of env.sourceSelectors){
 const target=s.p.flatMap(([e,n,h])=>[e,h,-n]),matches=[];
 for(let k=0;k<a.count/3;k++)if(signature(k)===s.sourceSha256){assert.deepEqual([pos(k*3),pos(k*3+1),pos(k*3+2)].flat(),target);matches.push(k)}
 assert.equal(matches.length,1);assert(!remove.has(matches[0]));assert.equal(matches[0],s.triangleIndex-2);remove.add(matches[0]);selectors.push({sourceTriangleIndex:s.triangleIndex,returnCutTriangleIndex:matches[0],sha256:s.sourceSha256});
}
const outP=[],outN=[];
const localScope={minX:-102,maxX:-96,minZ:68,maxZ:77};
const floor={vertices:[],triangles:[]},closedWall={vertices:[],triangles:[]},openWall={vertices:[],triangles:[]};
const world=([x,y,z])=>[m[0]*x+m[4]*y+m[8]*z+m[12],-(m[2]*x+m[6]*y+m[10]*z+m[14]),m[1]*x+m[5]*y+m[9]*z+m[13]];
const add=(mesh,ps)=>{const i=mesh.vertices.length;mesh.vertices.push(...ps.map(world));mesh.triangles.push([i,i+1,i+2])};
for(let k=0;k<a.count/3;k++){
 const ps=[pos(k*3),pos(k*3+1),pos(k*3+2)],excluded=remove.has(k);
 if(!excluded){outP.push(bin.subarray(v.byteOffset+k*36,v.byteOffset+(k+1)*36));outN.push(bin.subarray(nv.byteOffset+k*36,nv.byteOffset+(k+1)*36))}
 if(Math.min(...ps.map(p=>p[0]))>localScope.maxX||Math.max(...ps.map(p=>p[0]))<localScope.minX||Math.min(...ps.map(p=>p[2]))>localScope.maxZ||Math.max(...ps.map(p=>p[2]))<localScope.minZ)continue;
 if(ps.every(p=>Math.abs(p[1]+91)<.0001)){assert(!excluded);add(floor,ps)}
 else if(Math.max(...ps.map(p=>p[1]))>-90.975&&Math.min(...ps.map(p=>p[1]))<-89.225){
  add(closedWall,ps);if(!excluded)add(openWall,ps);
 }
}
assert.equal(closedWall.triangles.length-openWall.triangles.length,12);assert(floor.triangles.length>0);assert(openWall.triangles.length>0);
const pBytes=Buffer.concat(outP),nBytes=Buffer.concat(outN),newBin=Buffer.concat([pBytes,nBytes]);
assert.equal(pBytes.length,(a.count-36)*12);a.count-=36;n.count-=36;v.byteLength=pBytes.length;nv.byteOffset=pBytes.length;nv.byteLength=nBytes.length;j.buffers[0].byteLength=newBin.length;
j.nodes[0].name='original-return-mine-cut-aperture-r2';
const pad=(b,c)=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4,c)]),json=pad(Buffer.from(JSON.stringify(j)),32),body=pad(newBin,0);
const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+8+body.length,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(body.length);binHeader.write('BIN\0',4);
const glb=Buffer.concat([header,json,binHeader,body]);
const support={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',oldV:{uri:oldPath.slice(6),sha256:sha(old),bytes:old.length},newV:{uri:root.slice(6)+'/mine-cut.glb',sha256:sha(glb),bytes:glb.length},apertureEnvelopeSha256:sha(envBytes),ownerChunk:env.ownerChunk,domainId:env.domainId,selectors,scope:localScope,matrix:m,oldSafeFoot:env.links[1].oldSafeFoot,boundary:env.links[1].point,floor,closedWall,openWall,jambOwner:'c08-mine-source-jamb-r2',note:'Exact old rock retained; only twelve source triangles removed. Reviewed candidate jamb owns all replacement fragments, not this GLB. Old closed and new open must be mutually exclusive. Local source S only.'};
const bytes=Buffer.from(JSON.stringify(support)+'\n');
if(process.argv.includes('--build')){assert(!existsSync(root+'/support.json'));mkdirSync(root,{recursive:true});assert(!existsSync(root+'/mine-cut.glb'));writeFileSync(root+'/mine-cut.glb',glb);writeFileSync(root+'/support.json',bytes)}else{assert.deepEqual(readFileSync(root+'/mine-cut.glb'),glb);assert.deepEqual(readFileSync(root+'/support.json'),bytes)}
console.log(JSON.stringify({supportSha256:sha(bytes),supportBytes:bytes.length,newV:support.newV,oldTriangles:(a.count+36)/3,newTriangles:a.count/3,selectors:selectors.length,floor:floor.triangles.length,closedWall:closedWall.triangles.length,openWall:openWall.triangles.length}));
