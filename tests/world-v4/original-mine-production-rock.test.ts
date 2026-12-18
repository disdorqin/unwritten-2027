import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Application,Entity,Mesh,MeshInstance,NullGraphicsDevice,StandardMaterial,Texture,createBox} from 'playcanvas';
import {originalMineCutMatrix,originalMineCutRoot} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {mountOriginalMineProductionRock,originalMineProductionRockPin} from '../../src/client/engine/world/original-mine-production-rock';
import {mapProductionRockAperture,type RockTriangles} from '../../src/client/engine/world/original-mine-production-rock-aperture';
import {originalCrystalMouthIndices} from '../../src/client/engine/world/original-crystal-mine-mouth';

const position=(e:Entity)=>{
 e.setLocalPosition(originalMineCutMatrix[12],originalMineCutMatrix[13],originalMineCutMatrix[14]);
 e.setLocalEulerAngles(0,Math.atan2(originalMineCutMatrix[8],originalMineCutMatrix[0])*180/Math.PI,0);
};
const fixture=(options:{invalidCandidate?:boolean;rejectLoad?:boolean;sourceData?:RockTriangles;parts?:RockTriangles[]}={})=>{
 const canvas={id:'mine-rock-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},
  getBoundingClientRect(){return {width:32,height:32,left:0,top:0};}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const owner=new Entity(originalMineCutRoot),frame=new Entity('r1-frame');
 position(frame);owner.addChild(frame);app.root.addChild(owner);
 const material=new StandardMaterial(),sourceMesh=new Mesh(device);
 const populate=(mesh:Mesh,data:RockTriangles)=>{
  mesh.setPositions(data.positions);mesh.setNormals(data.normals);
  mesh.setIndices(Uint16Array.from(data.indices));mesh.update();
 };
 if(options.sourceData)populate(sourceMesh,options.sourceData);
 else{sourceMesh.setPositions(new Float32Array(50646*3));sourceMesh.update();}
 const source=new MeshInstance(sourceMesh,material,frame);frame.addComponent('render',{meshInstances:[source]});
 const texture=new Texture(device,{width:1,height:1}),artMat=new StandardMaterial();artMat.diffuseMap=texture;
 const counts={loads:0,acquires:0,releases:0,unloads:0,disposes:0},signal=new AbortController();
 const containers={
  currentGeneration:1,
  async load(key:any){
   counts.loads++;assert.deepEqual(key.verifiedPins,[originalMineProductionRockPin]);
   if(options.rejectLoad)throw Error('candidate failed');
   return {instantiate(){
    const root=new Entity('candidate'),node=new Entity('original-production-mine-rock');
    position(node);root.addChild(node);
    node.addComponent('render',{meshInstances:Array.from({length:options.invalidCandidate?2:3},(_,i)=>{
     const data=options.parts?.[i];
     if(!data)return new MeshInstance(createBox(device,{}),artMat,node);
     const mesh=new Mesh(device);populate(mesh,data);return new MeshInstance(mesh,artMat,node);
    })});return root;
   }};
  },
  acquire(){counts.acquires++;return true;},
  release(){counts.releases++;return true;},
  unload(){counts.unloads++;return true;},
  disposeInstance(_entry:unknown,root:Entity){counts.disposes++;root.destroy();},
 };
 const mount=(onSourceChange?:()=>void)=>mountOriginalMineProductionRock({app,containers:containers as never,owner,signal:signal.signal,identity:{backendGeneration:'test',deviceGeneration:0},onSourceChange});
 return {app,owner,frame,source,sourceMesh,containers,counts,signal,mount,dispose(){
  signal.abort();owner.destroy();artMat.destroy();texture.destroy();material.destroy();app.destroy();
 }};
};
test('separate immutable V pin; original R1 bytes are untouched',()=>{
 const b=readFileSync('public'+originalMineProductionRockPin.uri);
 assert.equal(b.length,originalMineProductionRockPin.bytes);
 assert.equal(createHash('sha256').update(b).digest('hex'),originalMineProductionRockPin.sha256);
 const original=readFileSync('public/models/world-v4/legacy/original-return-r1/mine-cut.glb');
 assert.equal(createHash('sha256').update(original).digest('hex'),'067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd');
});
test('atomically replace the R1 draw only; abort restores the original and releases leases once',async()=>{
 const f=fixture();
 try{
  const lease=await f.mount();assert.equal(f.source.visible,false);assert.equal(f.source.mesh,f.sourceMesh);
  assert.equal(lease.root.parent,f.frame);assert.equal(lease.root.enabled,true);
  await assert.rejects(f.mount(),/source unavailable/);
  f.signal.abort();lease.release();
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);
  assert.deepEqual(f.counts,{loads:1,acquires:1,releases:1,unloads:1,disposes:1});
 }finally{f.dispose();}
});
test('candidate decode/identity failure leaves old visual intact; an unknown index variant is refused',async()=>{
 const a=fixture({invalidCandidate:true}),b=fixture({rejectLoad:true}),c=fixture();
 try{
  await assert.rejects(a.mount(),/decoded identity mismatch/);
  assert.equal(a.source.visible,true);assert.equal(a.frame.children.length,0);
  assert.deepEqual(a.counts,{loads:1,acquires:1,releases:1,unloads:1,disposes:1});
  await assert.rejects(b.mount(),/candidate failed/);assert.equal(b.source.visible,true);
  c.sourceMesh.primitive[0]!.indexed=true;
  await assert.rejects(c.mount(),/exact R1 render owner/);assert.equal(c.counts.loads,0);
 }finally{a.dispose();b.dispose();c.dispose();}
});
test('device generation change automatically retires the visual and restores source',async()=>{
 const f=fixture();
 try{
  await f.mount();f.containers.currentGeneration++;f.app.fire('update',0);
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);assert.equal(f.counts.releases,1);
 }finally{f.dispose();}
});
test('an aperture installed after the visual lease immediately regains its original draw',async()=>{
 const f=fixture();
 try{
  let changed=0;
  await f.mount(()=>changed++);f.sourceMesh.primitive[0]!.indexed=true;
  f.app.fire('update',0);f.app.fire('update',0);
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);
  assert.equal(f.counts.releases,1);assert.equal(changed,1);
 }finally{f.dispose();}
});
function rockGlb(file:string):RockTriangles[]{
 const b=readFileSync(file),n=b.readUInt32LE(12),j=JSON.parse(b.toString('utf8',20,20+n)),bin=b.subarray(28+n);
 const attr=(i:number)=>{
  const a=j.accessors[i],v=j.bufferViews[a.bufferView];
  assert.equal(a.type,'VEC3');assert.equal(a.componentType,5126);
  const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??12;
  return Float32Array.from({length:a.count*3},(_,k)=>bin.readFloatLE(start+Math.floor(k/3)*stride+(k%3)*4));
 };
 return j.meshes[0].primitives.map((p:any)=>{
  const positions=attr(p.attributes.POSITION),normals=attr(p.attributes.NORMAL);
  let indices;
  if(p.indices===undefined)indices=Uint16Array.from({length:positions.length/3},(_,k)=>k);
  else{
   const a=j.accessors[p.indices],v=j.bufferViews[a.bufferView],start=(v.byteOffset??0)+(a.byteOffset??0),w=({5121:1,5123:2,5125:4} as Record<number,number>)[a.componentType]!;
   indices=Uint32Array.from({length:a.count},(_,k)=>bin.readUIntLE(start+k*w,w));
  }
  return {positions,normals,indices};
 });
}
test('real R1 and production GLB: exact canonical mouth cut in same texture primitives without duplicate asset',()=>{
 const [source]=rockGlb('public/models/world-v4/legacy/original-return-r1/mine-cut.glb');
 const parts=rockGlb('public'+originalMineProductionRockPin.uri);
 assert(source);assert.equal(parts.length,3);
 const cut=originalCrystalMouthIndices(source.positions);
 const r=mapProductionRockAperture({...source,indices:cut.indices},parts);
 assert.equal(r.removed,20);assert.equal(r.remaining,50586);
 assert.equal(r.mapped.reduce((a,v,i)=>a+(v?.length??parts[i]!.indices.length),0),50586);
 const at=(p:RockTriangles,i:number)=>[...p.positions.slice(i*3,i*3+3),...p.normals.slice(i*3,i*3+3)].join(',');
 const signatures=(p:RockTriangles,indices:ArrayLike<number>)=>{
  const out:string[]=[];
  for(let i=0;i<indices.length;i+=3)out.push([at(p,indices[i]!),at(p,indices[i+1]!),at(p,indices[i+2]!)].join('/'));
  return out;
 };
 assert.deepEqual(parts.flatMap((p,i)=>signatures(p,r.mapped[i]??p.indices)).sort(),signatures(source,cut.indices).sort());
 const wrong=cut.indices.slice();[wrong[0],wrong[1]]=[wrong[1]!,wrong[0]!];
 assert.throws(()=>mapProductionRockAperture({...source,indices:wrong},parts),/unrecognized R1 aperture/);
});
test('real indexed R1 can swap to its matching three production draws and restore untouched source',async()=>{
 const [source]=rockGlb('public/models/world-v4/legacy/original-return-r1/mine-cut.glb');
 assert(source);
 const parts=rockGlb('public'+originalMineProductionRockPin.uri),cut=originalCrystalMouthIndices(source.positions);
 const f=fixture({sourceData:{...source,indices:cut.indices},parts});
 try{
  const lease=await f.mount(),instances=lease.root.findComponents('render')[0]!.meshInstances;
  assert.equal(instances.length,3);
  assert.equal(instances.reduce((count,m)=>{assert(m.mesh);return count+m.mesh.primitive[0]!.count;},0),50586);
  assert.equal(f.source.mesh,f.sourceMesh);assert.equal(f.sourceMesh.primitive[0]!.count,50586);
  assert.equal(f.source.visible,false);
  lease.release();assert.equal(f.source.visible,true);assert.equal(f.source.mesh,f.sourceMesh);
  assert.equal(f.counts.releases,1);
 }finally{f.dispose();}
});
