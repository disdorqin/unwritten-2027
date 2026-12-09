/** C candidate-only source bake. Read-only by default; --write emits the exact
 * original terrain S bytes, never mutates the legacy GLB or opens a seam. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Group} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {createTownRailway} from '../../voxel-tavern/town-blockout/town-railway.ts';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import {mountProductionRidge} from '../../voxel-tavern/town-blockout/town-d-r30-production-ridge.ts';
import {frontRidgeR30Bounds as B} from '../../voxel-tavern/town-blockout/town-d-r30-front-ridge.ts';
import {glbDocument} from './q1/q1-resource-closure.mjs';
const source='assets-source/world-v4/legacy/runtime/Scene_town-d-r30-front-ridge.glb';
const output='public/models/world-v4/legacy/front-ridge-source-grid-r1.bin';
const sha=b=>createHash('sha256').update(b).digest('hex');
const captureSha='3a816b46da279ed3551a2aebd5f87027db8d51f3f24ad0e332595074ce565049';
const bytes=readFileSync(source);assert.equal(sha(bytes),captureSha);
const doc=glbDocument(bytes),bin=28+bytes.readUInt32LE(12);
const grid=createTerrainGrid(),west=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
const railway=createTownRailway(grid,()=>0),branch=buildCraterRailExtension(grid,west,railway.route.points);
const ridge=mountProductionRidge(new Group(),grid,{loop:railway.route.points,branch:branch.samples});
try {
 const root=doc.nodes[doc.scenes[doc.scene??0].nodes[0]];
 assert.equal(root.name,'b-legacy-capture');assert(!root.matrix&&!root.translation&&!root.rotation&&!root.scale);
 const selected=root.children.map(i=>doc.nodes[i]).filter(n=>n.name==='town-d-r30-front-ridge');
 assert.equal(selected.length,1);const node=selected[0];
 assert(!node.matrix&&!node.translation&&!node.rotation&&!node.scale);
 assert.equal(node.children.length,ridge.model.group.children.length);assert.equal(node.children.length,78);
 const W=B.east-B.west+1,H=B.north-B.south+1,C=W-1,R=H-1;
 const seen=new Set();let vertexCount=0,visualTriangles=0;
 for(const id of node.children){
  const n=doc.nodes[id];assert(!n.matrix&&!n.translation&&!n.rotation&&!n.scale&&!n.children?.length);
  assert(!seen.has(n.name));seen.add(n.name);
  assert(ridge.model.group.children.some(child=>child.name===n.name));
  const mesh=doc.meshes[n.mesh];assert.equal(mesh.primitives.length,1);
  const p=mesh.primitives[0];assert.equal(p.mode??4,4);
  const a=doc.accessors[p.attributes.POSITION],v=doc.bufferViews[a.bufferView];
  assert.equal(a.componentType,5126);assert.equal(a.type,'VEC3');assert.equal(v.buffer,0);assert(!a.sparse);
  for(let i=0;i<a.count;i++){
   const off=bin+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12);
   const e=bytes.readFloatLE(off),h=bytes.readFloatLE(off+4),north=-bytes.readFloatLE(off+8);
   assert(e>=B.west&&e<=B.east&&north>=B.south&&north<=B.north&&Number.isInteger(e)&&Number.isInteger(north));
   assert.equal(h,ridge.field.vertexAt(e,north));vertexCount++;
  }
  visualTriangles+=doc.accessors[p.indices].count/3;
 }
 assert.equal(vertexCount,305630);
 // Header: fixed dimensions and bounds, LE height field then a packed cell ownership mask.
 const header=32,maskBytes=Math.ceil(C*R/8),out=Buffer.alloc(header+W*H*4+maskBytes);
 out.write('CRS1',0);out.writeUInt32LE(1,4);out.writeInt32LE(B.west,8);out.writeInt32LE(B.south,12);
 out.writeUInt32LE(W,16);out.writeUInt32LE(H,20);out.writeUInt32LE(W*H*4,24);out.writeUInt32LE(maskBytes,28);
 for(let n=0;n<H;n++)for(let e=0;e<W;e++)out.writeFloatLE(ridge.field.vertexAt(B.west+e,B.south+n),header+(n*W+e)*4);
 let ownedCells=0,protectedCells=0,maxOwnedGridDelta=0;
 for(let n=0;n<R;n++)for(let e=0;e<C;e++){
  const E=B.west+e,N=B.south+n,k=n*C+e;
  if(!ridge.ownsCell(E,N)){protectedCells++;continue;}
  out[header+W*H*4+(k>>3)]|=1<<(k&7);ownedCells++;
  // Check the two actual source triangles separately, including possible bridge overrides.
  for(const [u,v] of [[.25,.25],[.75,.75]]){
   const h=ridge.heightAt(E+u,N+v);
   assert(Number.isFinite(h));
   const delta=Math.abs(h-ridge.field.heightAt(E+u,N+v));
   maxOwnedGridDelta=Math.max(maxOwnedGridDelta,delta);
   assert(delta<1e-6,'original grid/owned field mismatch');
  }
 }
 assert.equal(ownedCells+protectedCells,C*R);assert(ownedCells>0&&protectedCells>0);
 const capture=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json'));
 assert.equal(capture.mountAllowed,false);assert.equal(ridge.roads.length,3);
 assert.equal(ridge.rearConnected,false);assert.equal(ridge.transportReady,false);assert.equal(ridge.cloudSeam.domainReady,false);
 let roadSamples=0,roadOwned=0,maxRoadHeightDelta=0;
 for(const [i,road] of ridge.roads.entries()){
  const expected=capture.roads[i];assert.deepEqual(road.route.map(({east,north,height,cum})=>({east,north,height,distance:cum})),expected.points);
  for(let k=1;k<road.route.length;k++){
   const a=road.route[k-1],b=road.route[k],steps=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.25));
   for(let j=0;j<=steps;j++){
    const e=a.east+(b.east-a.east)*j/steps,n=a.north+(b.north-a.north)*j/steps;
    const h=ridge.field.heightAt(e,n);assert(Number.isFinite(h));assert.equal(ridge.blocked(e,n,h,.27),false);roadSamples++;
    if(ridge.ownsCell(Math.floor(e),Math.floor(n))){roadOwned++;maxRoadHeightDelta=Math.max(maxRoadHeightDelta,Math.abs(ridge.heightAt(e,n)-h));}
   }
  }
 }
 assert.equal(roadSamples,6196);assert(maxRoadHeightDelta<1e-6);
 if(process.argv.includes('--write'))writeFileSync(output,out);
 else assert.deepEqual(readFileSync(output),out);
 console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,source,captureSha,output,sha256:sha(out),bytes:out.length,meshes:node.children.length,vertexCount,visualTriangles,changedVertices:ridge.changedVertices,ownedCells,protectedCells,maxOwnedGridDelta,roadSamples,roadOwned,maxRoadHeightDelta,rearConnected:ridge.rearConnected,transportReady:ridge.transportReady,cloudDomainReady:ridge.cloudSeam.domainReady}));
}finally{ridge.dispose();}
