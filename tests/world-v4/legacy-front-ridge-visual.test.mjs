import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {glbDocument} from '../../tools/asset-pipeline/export-legacy/q1/q1-resource-closure.mjs';

const dir='/models/world-v4/legacy/original-front-ridge-r1';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=uri=>readFileSync('public'+uri);
const source=readFileSync('assets-source/world-v4/legacy/runtime/Scene_town-d-r30-front-ridge.glb');
const doc=glbDocument(source),base=28+source.readUInt32LE(12);
const attrs=['POSITION','NORMAL','COLOR_0','TEXCOORD_0'];
const point=(b,j,start,accessor,i)=>{
 const a=j.accessors[accessor],v=j.bufferViews[a.bufferView],n=a.type==='VEC3'?3:a.type==='VEC2'?2:1;
 return Array.from({length:n},(_,k)=>b.readFloatLE(start+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*4)+k*4));
};
test('pinned 78-tile ridge visual set preserves original attributes, exact near S and all LOD edges',()=>{
 const manifestBytes=read(dir+'/review.json');
 assert.equal(sha(manifestBytes),'b30affeb0f77c2a4b52e3c5d221cc30153525812e401d3f44ea68d8af48fb3ce');
 const m=JSON.parse(manifestBytes);assert.equal(m.mountAllowed,false);assert.equal(m.entryAllowed,false);assert.equal(m.authority,'none');
 assert.equal(sha(source),m.source.sha256);assert.equal(m.tiles.length,78);
 const grid=read(m.support.uri);assert.equal(sha(grid),m.support.sha256);assert.equal(grid.length,m.support.bytes);
 const png=read(m.texture.uri),img=doc.bufferViews[doc.images[0].bufferView];
 assert.equal(sha(png),m.texture.sha256);assert.deepEqual(png,source.subarray(base+img.byteOffset,base+img.byteOffset+img.byteLength));
 const maskStart=32+641*531*4,owned=(e,n)=>{const k=(n-270)*640+e;return !!(grid[maskStart+(k>>3)]&(1<<(k&7)))};
 const originals=new Map(doc.nodes[1].children.map(i=>[doc.nodes[i].name,doc.meshes[doc.nodes[i].mesh].primitives[0]]));
 const seen=new Set(),pins=new Set();let nearTriangles=0,nearCells=0,attributeValues=0;
 const totals=[0,1,2].map(()=>({vertices:0,triangles:0,encodedBytes:0}));
 for(const t of m.tiles){
  const p=originals.get(t.id);assert(p);assert(!seen.has(t.id));seen.add(t.id);
  const sc=t.scope;assert.deepEqual(t.transform,{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]});
  const orig=new Map();
  for(let i=0;i<doc.accessors[p.attributes.POSITION].count;i++){
   const row=attrs.map(a=>point(source,doc,base,p.attributes[a],i));
   orig.set(row[0].join(','),row);
  }
  const exactNear=new Set();
  for(let n=sc.south;n<sc.north;n++)for(let e=sc.west;e<sc.east;e++)if(owned(e,n)){
   exactNear.add([e,n,e+1,n,e,n+1].join(','));exactNear.add([e+1,n,e+1,n+1,e,n+1].join(','));nearCells++;
  }
  let edge;
  for(const lod of t.lods){
   const b=read(lod.uri),j=glbDocument(b),start=28+b.readUInt32LE(12);
   assert.equal(b.length,lod.bytes);assert.equal(sha(b),lod.sha256);pins.add(lod.uri);
   assert.equal(j.nodes.length,1);assert.equal(j.nodes[0].name,t.id);
   assert.deepEqual(j.materials,doc.materials);assert.deepEqual(j.samplers,doc.samplers);assert.deepEqual(j.textures,doc.textures);
   assert.deepEqual(j.images,[{uri:'grain.png'}]);
   const q=j.meshes[0].primitives[0],positions=[];
   for(let i=0;i<lod.vertices;i++){
    const row=attrs.map(a=>point(b,j,start,q.attributes[a],i));const origRow=orig.get(row[0].join(','));
    assert.deepEqual(row,origRow);attributeValues+=11;
    const [e,h,z]=row[0],n=-z;assert.equal(h,grid.readFloatLE(32+((n-270)*641+e)*4));
    positions.push([e,n]);
   }
   const idx=j.accessors[q.indices],v=j.bufferViews[idx.bufferView],at=start+v.byteOffset+(idx.byteOffset??0);
   assert.equal(idx.componentType,5123);assert.equal(idx.count,lod.triangles*3);
   const boundary=new Set();
   for(let i=0;i<idx.count;i+=3){
    const tri=[0,1,2].map(k=>positions[b.readUInt16LE(at+(i+k)*2)]);assert(tri.every(Boolean));
    for(const [e,n] of tri)if(e===sc.west||e===sc.east||n===sc.south||n===sc.north)boundary.add(e+','+n);
    if(lod.level===0){assert(exactNear.delete(tri.flat().join(',')));nearTriangles++}
   }
   if(lod.level===0){assert.equal(exactNear.size,0);edge=boundary}else assert.deepEqual(boundary,edge);
   const total=totals[lod.level];total.vertices+=lod.vertices;total.triangles+=lod.triangles;total.encodedBytes+=lod.bytes;
  }
 }
 assert.equal(nearCells,229581);assert.equal(nearTriangles,459162);assert.equal(pins.size,209);
 assert.deepEqual(totals,m.totals.map(({level,...r})=>r));
 console.log('C_RIDGE_VISUAL_CLOSURE '+JSON.stringify({tiles:seen.size,glbs:pins.size,nearCells,nearTriangles,attributeValues,totals}));
});
