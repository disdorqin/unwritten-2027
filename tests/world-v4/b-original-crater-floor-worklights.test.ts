import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Application,NullGraphicsDevice,Entity,Mesh,MeshInstance,StandardMaterial} from 'playcanvas';
import {originalCraterFloorCells,originalCraterFloorFaceRuns,originalCraterFloorPixels,originalCraterNamedLights,originalCraterLightOwner,leaseOriginalCraterFloorCell,createOriginalCraterFloorWorklights} from '../../src/client/engine/world/original-crater-floor-worklights';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {Vector3} from 'three';
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
function createApp(){
 const canvas={id:'crater-floor-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 return new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
}
function actualSource(app:Application,cell:typeof originalCraterFloorCells[number]){
 const bytes=readFileSync('public'+cell.uri);assert.equal(hash(bytes),cell.sha256);
 const n=bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,20+n).toString()),base=n+28,p=j.meshes[0].primitives[0],a=j.accessors[p.attributes.POSITION],v=j.bufferViews[a.bufferView],i=j.accessors[p.indices],iv=j.bufferViews[i.bufferView];
 assert.equal(a.count,cell.vertices);assert.equal(i.count,cell.indices);
 const pos=new Float32Array(a.count*3),indices=new Uint32Array(i.count);
 for(let k=0;k<pos.length;k++)pos[k]=bytes.readFloatLE(base+(v.byteOffset??0)+(a.byteOffset??0)+k*4);
 for(let k=0;k<indices.length;k++)indices[k]=bytes.readUInt32LE(base+(iv.byteOffset??0)+(i.byteOffset??0)+k*4);
 const mesh=new Mesh(app.graphicsDevice);mesh.setPositions(pos);mesh.setIndices(indices);mesh.update();mesh.incRefCount();
 const mat=new StandardMaterial(),root=new Entity(cell.chunkId),mi=new MeshInstance(mesh,mat,root);root.addComponent('render',{meshInstances:[mi]});app.root.addChild(root);
 return {root,mesh,mat,mi,pos,release(){root.destroy();mesh.decRefCount();if(mesh.refCount<1)mesh.destroy();mat.destroy();}};
}
test('six original texture families, 12 exact named light sources, and unique near-field triangle partitions',()=>{
 const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));road.group.updateMatrixWorld(true);
 const family=road.group.getObjectByName('c2-physical-worklights-authority-free')!;
 for(const m of family.children as any[])if(m.isInstancedMesh){
  const name=m.name.split('/').at(-1);
  assert.deepEqual(originalCraterFloorPixels(name),new Uint8Array(m.material.map.image.data));
 }
 const p=new Vector3();assert.equal(originalCraterNamedLights.length,12);
 for(const l of originalCraterNamedLights){
  const o=road.group.getObjectByName(l.name) as any;assert(o?.isPointLight,l.name);o.getWorldPosition(p);
  assert(Math.abs(p.x-l.east)<.0001&&Math.abs(p.y-l.height)<.0001&&Math.abs(-p.z-l.north)<.0001);
  assert.equal(o.intensity,l.intensity);assert.equal(o.distance,l.distance);assert.equal('#'+o.color.getHexString(),l.color);
 }
 assert.equal(originalCraterFloorCells.reduce((n,c)=>n+originalCraterFloorFaceRuns(c).triangles,0),2520);
 const floor=originalCraterNamedLights.filter(l=>l.name.startsWith('c2/'));
 assert.equal(floor.length,6);assert(floor.every(l=>originalCraterFloorCells.some(c=>c.chunkId===originalCraterLightOwner(l.east,l.north))));
});
test('actual pinned source vertices partition without copying any terrain buffer, all 2520 faces restored and source ownership safe',()=>{
 const app=createApp(),device=app.graphicsDevice;
 try{
  for(const cell of originalCraterFloorCells){
   const s=actualSource(app,cell),before=new Set(device.buffers),materials=new Map(Object.keys(cell.faces).map(k=>[k,new StandardMaterial()])) as any;
   try{
    const lease=leaseOriginalCraterFloorCell(app,s.root.render!,cell,materials),f=originalCraterFloorFaceRuns(cell);
    const prefix=s.mi.mesh,suffix=(lease.root.children[0] as Entity).render!.meshInstances[0]!.mesh;
    assert(prefix&&suffix);
    for(const mesh of [prefix,suffix]){assert.equal(mesh.vertexBuffer,s.mesh.vertexBuffer);assert.equal(mesh.indexBuffer[0],s.mesh.indexBuffer[0]);}
    assert.equal(prefix.primitive[0]!.count,f.first*3);assert.equal(suffix.primitive[0]!.base,f.end*3);
    assert.equal(prefix.primitive[0]!.count+suffix.primitive[0]!.count+lease.triangles*3,cell.indices);
    assert.equal(s.mesh.primitive[0]!.count,cell.indices);assert.equal(lease.geometryBytes,lease.triangles*3*32);
    for(const [i,row] of f.rows.entries()){
     const m=(lease.root.children[i+1] as Entity).render!.meshInstances[0]!.mesh,points:number[]=[],uv:number[]=[];
     assert(m);m.getPositions(points);m.getUvs(0,uv);
     assert.equal(points.length,row.faces.length*9);
     for(const [j,r] of row.faces.entries()){
      assert.deepEqual(points.slice(j*9,j*9+9),Array.from(s.pos.slice(r.tri*9,r.tri*9+9)));
      assert.deepEqual(uv.slice(j*6,j*6+6),Array.from({length:6},(_,k)=>(r.uv>>k)&1));
     }
    }
    lease.dispose();lease.dispose();assert.equal(s.mi.mesh,s.mesh);assert.deepEqual(new Set(device.buffers),before);
    const revisit=leaseOriginalCraterFloorCell(app,s.root.render!,cell,materials);
    s.root.destroy();revisit.dispose();assert(device.buffers.has(s.mesh.vertexBuffer),'container still owns source buffer');
   }finally{s.release();for(const m of materials.values())(m as StandardMaterial).destroy();}
  }
 }finally{app.destroy();}
});
test('runtime exact-pin admission, day/night and tier replacement, zero repeat allocations, owner retirement',()=>{
 const app=createApp(),device=app.graphicsDevice,cell=originalCraterFloorCells[0]!,s=actualSource(app,cell),owners=new Map<string,any>(),callbacks=new Map<string,()=>void>(),errors:unknown[]=[];
 const loader={getSlot:(id:string)=>owners.get(id),trackScopedCompanion:(id:string,fn:()=>void)=>{callbacks.set(id,fn);return ()=>callbacks.delete(id);}} as any;
 const runtime=createOriginalCraterFloorWorklights(app,loader,e=>errors.push(e)),day={epochMs:1,night:{phase:'day'}},night={epochMs:1,night:{phase:'deep-night'}};
 try{
  const tier={lod:0,loads:[{key:{level:0,contentHash:cell.sha256,verifiedPins:[{uri:cell.uri,sha256:cell.sha256}]},visual:s.root}]};
  owners.set(cell.chunkId,{state:'mounted',mounted:tier});for(const l of originalCraterNamedLights){const id=originalCraterLightOwner(l.east,l.north);if(!owners.has(id))owners.set(id,{state:'mounted',mounted:{lod:1,loads:[]}});}
  runtime.sync(true,'west',day);assert.equal(runtime.diagnostics().triangles,1260);assert.equal(runtime.diagnostics().lights,0);
  runtime.sync(true,'west',night);assert.equal(runtime.diagnostics().lights,12);
  const stable=new Set(device.buffers);for(let i=0;i<100;i++)runtime.sync(true,'west',night);assert.deepEqual(new Set(device.buffers),stable);
  callbacks.get(cell.chunkId)!();assert.equal(runtime.diagnostics().cells,0);assert.equal(s.mi.mesh,s.mesh);
  owners.get(cell.chunkId).mounted={lod:2,loads:[]};runtime.sync(true,'west',day);assert.equal(runtime.diagnostics().lights,0);assert.equal(runtime.diagnostics().cells,0);
  owners.get(cell.chunkId).mounted=tier;runtime.sync(true,'west',night);assert.equal(runtime.diagnostics().triangles,1260);
  runtime.sync(false,'town',night);assert.equal(runtime.diagnostics().cells,0);assert.equal(runtime.diagnostics().lights,0);assert.equal(callbacks.size,0);assert.deepEqual(errors,[]);
 }finally{runtime.dispose();s.release();app.destroy();}
});
