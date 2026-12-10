import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const base='public/models/world-v4/legacy/',read=p=>readFileSync(base+p),json=p=>JSON.parse(read(p));
const getSide=p=>{const b=json(p);return JSON.parse(gunzipSync(Buffer.from(b.data,'base64')))};
const tile='original-upper-tile-r1/',source='q1/crater/',oldReg=json('c/crater-r1/registry.json'),upper=json('original-return-r1/upper-support-r1.json'),axis=upper.axis;
const chunk=oldReg.chunks.find(c=>c.chunkId==='q1-crater/0:-1'),pose=chunk.instances[0].transform;
const world=(x,z)=>[axis.east+Math.cos(upper.yaw)*x+Math.sin(upper.yaw)*z,axis.north+Math.sin(upper.yaw)*x-Math.cos(upper.yaw)*z];
function trianglesOfGlb(path){
 const bytes=read(path),len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+len)),bin=28+len,p=doc.meshes[0].primitives[0];
 function accessor(k,dim){const a=doc.accessors[k],view=doc.bufferViews[a.bufferView];assert.equal(view.byteStride,undefined);
  const type={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];assert(type);
  return new type(bytes.buffer,bytes.byteOffset+bin+(view.byteOffset||0)+(a.byteOffset||0),a.count*dim);}
 const v=accessor(p.attributes.POSITION,3),idx=p.indices==null?undefined:accessor(p.indices,1);
 const cc=1-2*pose.rotation[2]**2,ss=2*pose.rotation[2]*pose.rotation[3];
 const point=i=>[pose.position[0]+cc*v[i*3]-ss*v[i*3+1],pose.position[1]+ss*v[i*3]+cc*v[i*3+1],pose.position[2]+v[i*3+2]];
 const tris=[];for(let k=0;k<(idx?.length??v.length/3);k+=3)tris.push([0,1,2].map(j=>point(idx?idx[k+j]:k+j)));return tris;
}
function localTriangles(tris){return tris.filter(t=>Math.min(...t.map(v=>v[0]))<=axis.east+3&&Math.max(...t.map(v=>v[0]))>=axis.east-3&&Math.min(...t.map(v=>v[1]))<=axis.north+3&&Math.max(...t.map(v=>v[1]))>=axis.north-3&&t.every(v=>Math.abs(v[2]-axis.height)<.2));}
function hit(tris,point){return tris.some(([a,b,c])=>{const det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(det)<1e-8)return false;
 const x=point[0]-a[0],y=point[1]-a[1],u=(x*(c[1]-a[1])-y*(c[0]-a[0]))/det,v=((b[0]-a[0])*y-(b[1]-a[1])*x)/det;return Math.min(u,v,1-u-v)>=-1e-6;});}
const ring=[[-1.4,0],[1.4,0],[0,-1.4],[0,1.4]].map(([x,z])=>world(x,z));
function assertCut(original,cut){const old=localTriangles(original),next=localTriangles(cut);
 for(let i=-10;i<=10;i++)for(let j=-10;j<=10;j++){const p=world(i/10,j/10);assert(hit(old,p),'historical source not present');assert(!hit(next,p),'bore filled at '+i+','+j);}
 for(const p of ring){assert(hit(old,p));assert(hit(next,p),'ground lost outside bore');}}
test('actual upper V keeps the authored 2.2 m return aperture in every visual tier; source is the immutable historically filled tile',()=>{
 for(let i=0;i<3;i++){const file='q1-crater.0.-1.lod'+i+'.glb';assertCut(trianglesOfGlb(source+file),trianglesOfGlb(tile+file));}
});
test('actual C sidecar cuts the same bore; every original floor/collider survives and exactly the original twelve headframe boxes and closed ordinary rim guard are added',()=>{
 const old=getSide('c/crater-r1/0.-1.collision.json'),next=getSide(tile+'0.-1.collision.json');
 const triangles=s=>s.surfaces.flatMap(v=>v.triangles.map(t=>t.map(i=>v.vertices[i])));
 assertCut(triangles(old),triangles(next));assert.deepEqual(next.floors,old.floors);assert.deepEqual(next.colliders.slice(0,old.colliders.length),old.colliders);
 const added=next.colliders.slice(old.colliders.length);assert.equal(added.length,upper.worldBoxes.length+1);
 for(const [i,b] of upper.worldBoxes.entries())assert.deepEqual(added[i],{min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
 const rim=added.at(-1);assert.equal(rim.yawRadians,upper.yaw);assert(Math.abs(rim.max[0]-rim.min[0]-upper.apertureSide)<1e-8);
});
