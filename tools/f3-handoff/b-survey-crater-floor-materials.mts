import {craterWorkshopSplitManifest} from '../../src/shared/original-crater-workshop-split-r3-pins';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Matrix3,Matrix4,Vector3} from 'three';
import {createTerrainGrid,worldBounds} from '../voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../voxel-tavern/town-blockout/town-za22-crater-road';
const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
road.group.updateMatrixWorld(true);
const inv=road.group.getObjectByName('meteor-crater-surface')!.matrixWorld.clone().invert();
const group=road.group.getObjectByName('c2-physical-worklights-authority-free')!;
if(!group)throw Error('missing source');
const round=(v:number)=>Math.fround(Math.round(v*1e4)/1e4||0);
const key=(p:number[])=>p.join(',');
const target=new Map<string,Map<string,{family:string,uv:number[],normal:number[],hits:number}>>();
const mat=new Matrix4(),p=new Vector3(),normal=new Vector3(),normalMat=new Matrix3(),families:Record<string,{pixels:string,metalness:number,emissive:string}>={};
for(const m of group.children as any[]){
 if(!m.isInstancedMesh)continue;
 const family=m.name.split('/').at(-1),geo=m.geometry,position=geo.attributes.position,uv=geo.attributes.uv,idx=geo.index;
 families[family]={pixels:Buffer.from(m.material.map.image.data).toString('base64'),metalness:m.material.metalness,emissive:'#'+m.material.emissive.getHexString()};
 for(let i=0;i<m.count;i++){
  m.getMatrixAt(i,mat);mat.premultiply(m.matrixWorld).premultiply(inv);normalMat.getNormalMatrix(mat);
  for(let t=0;t<idx.count;t+=3){
   const vertices:number[]=[],uvs:number[]=[];let e=0,n=0;
   for(let j=0;j<3;j++){const k=idx.getX(t+j);p.fromBufferAttribute(position,k).applyMatrix4(mat);e+=p.x/3;n-=p.z/3;vertices.push(round(p.x),round(-p.z),round(p.y));uvs.push(uv.getX(k),uv.getY(k));}
   const cell=Math.floor(e/64)+':'+Math.floor(n/64),by=target.get(cell)??new Map();
   const k=key(vertices);if(by.has(k))throw Error('ambiguous source triangle '+k);
   normal.fromBufferAttribute(geo.attributes.normal,idx.getX(t)).applyNormalMatrix(normalMat);
   by.set(k,{family,uv:uvs,normal:[round(normal.x),round(-normal.z),round(normal.y)],hits:0});target.set(cell,by);
  }
 }
}
const pkg=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/crater/q1-crater-package.json','utf8'));
const split=JSON.parse(readFileSync('public'+craterWorkshopSplitManifest.uri,'utf8'));
const cells=[];
for(const [cell,by] of target){
 const id='q1-crater/'+cell,s=split.cells.find((c:any)=>c.chunkId==='original-west/'+id);
 const l=s?.asset.visual.lods[0]??pkg.chunks.find((c:any)=>c.chunkId===id).lods[0];
 const b=readFileSync('public'+l.uri),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()),bin=28+b.readUInt32LE(12);
 if(createHash('sha256').update(b).digest('hex')!==l.sha256)throw Error('pin mismatch');
 const prim=j.meshes[0].primitives[0],a=j.accessors[prim.attributes.POSITION],v=j.bufferViews[a.bufferView],ix=j.accessors[prim.indices],iv=j.bufferViews[ix.bufferView];
 const po=bin+(v.byteOffset??0)+(a.byteOffset??0),io=bin+(iv.byteOffset??0)+(ix.byteOffset??0),stride=v.byteStride??12;
 const get=(i:number)=>ix.componentType===5125?b.readUInt32LE(io+i*4):b.readUInt16LE(io+i*2);
 const counts:Record<string,number>={},faces:Record<string,number[][]>={};
 for(let t=0;t<ix.count;t+=3){const tri:number[]=[];for(let k=0;k<3;k++){const i=get(t+k);for(let d=0;d<3;d++)tri.push(b.readFloatLE(po+i*stride+d*4));}const r=by.get(key(tri));if(r){r.hits++;counts[r.family]=(counts[r.family]??0)+1;(faces[r.family]??=[]).push([t/3,...r.uv,...r.normal]);}}
 const matched=[...by.values()].filter(x=>x.hits===1).length;if(matched!==by.size)throw Error('source triangle coverage '+cell);
 // Record only integer triangle index, six original UV values and original normal;
 // the position stream stays with the pinned source mesh.
 const packed=Object.fromEntries(Object.entries(faces).map(([k,rows])=>{const b=Buffer.alloc(rows.length*8);for(const [i,r] of rows.entries()){b.writeUInt32LE(r[0]!,i*8);let uv=0;for(let j=0;j<6;j++){if(r[j+1]!==0&&r[j+1]!==1)throw Error('unexpected UV');uv|=r[j+1]!<<j;}b[i*8+4]=uv;for(let j=0;j<3;j++){if(Math.abs(r[7+j]!)!==1&&r[7+j]!==0)throw Error('unexpected source normal');b.writeInt8(r[7+j]!,i*8+5+j);}}return [k,b.toString('base64')];}));
 const sequential=Array.from({length:ix.count},(_,i)=>get(i)).every((n,i)=>n===i);
 cells.push({chunkId:'original-west/'+id,uri:l.uri,sha256:l.sha256,indices:ix.count,vertices:a.count,sequential,faces:packed});
 if(!process.argv.includes('--data'))console.log(JSON.stringify({cell,uri:l.uri,expected:by.size,matched,ambiguous:0,counts,sequential}));
}
if(process.argv.includes('--data'))console.log(JSON.stringify({source:'dbd2c6e01',families,cells,anchor:pkg.sourceAnchor,lights:pkg.dynamics.warmLightChain.lights.filter((x:any)=>x.name?.startsWith('c2/')||x.name?.startsWith('town-c2/warm-chain/'))}));
