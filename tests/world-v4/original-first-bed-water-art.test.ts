import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Application,BLEND_NORMAL,CULLFACE_NONE,Entity,Mesh,MeshInstance,NullGraphicsDevice,
 PRIMITIVE_TRIANGLES,StandardMaterial} from 'playcanvas';
import {originalMineCutMatrix} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {mountOriginalFirstBedWaterArt,originalFirstBedCurrentPixels,originalFirstBedWaterUvs}
 from '../../src/client/engine/world/original-first-bed-water-art';

test('exact A static water map and pinned B water primitive/source UV coordinates',()=>{
 const pixels=originalFirstBedCurrentPixels();
 assert.equal(pixels.length,32768);
 assert.equal(createHash('sha256').update(pixels).digest('hex'),'0238b230764bbb9c4143ac3e351e146ae7c503ccbb3373c98cd1b063a7d4a181');
 const b=readFileSync('public/models/world-v4/legacy/original-first-shaft-r1/pool-rail-wreck.glb');
 assert.equal(createHash('sha256').update(b).digest('hex'),'dce60b78d362ed53df2134c5a2f3522e8c405b3f4cd30bcfa501f4a143961464');
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12))),n=j.nodes.find((v:any)=>v.name==='underground-mine-water');
 const p=j.meshes[n.mesh].primitives[0],a=j.accessors[p.attributes.POSITION],v=j.bufferViews[a.bufferView];
 assert.equal(p.indices,undefined);assert.equal(p.attributes.TEXCOORD_0,undefined);assert.deepEqual(n.matrix,originalMineCutMatrix);
 assert.equal(a.count,84);assert.equal(v.byteStride,12);
 const at=28+b.readUInt32LE(12)+(v.byteOffset??0)+(a.byteOffset??0);
 const positions=Float32Array.from({length:84*3},(_,i)=>b.readFloatLE(at+i*4));
 const uv=originalFirstBedWaterUvs(positions);
 for(let i=0;i<84;i++){
  assert.equal(uv[i*2],Math.fround(positions[i*3]!*.22));
  assert.equal(uv[i*2+1],Math.fround(positions[i*3+2]!*.22));
 }
 assert.throws(()=>originalFirstBedWaterUvs(positions.subarray(1)));
});
test('one existing water draw, identical coordinates/normals, visible texture, reversible with abort',()=>{
 const canvas={id:'first-bed-water-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},
  getBoundingClientRect(){return {width:32,height:32,left:0,top:0};}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const owner=new Entity('original-first-fall-bed-r1.scene'),frame=new Entity('underground-mine-water');
 owner.addChild(frame);app.root.addChild(owner);
 frame.setLocalPosition(originalMineCutMatrix[12],originalMineCutMatrix[13],originalMineCutMatrix[14]);
 frame.setLocalEulerAngles(0,Math.atan2(originalMineCutMatrix[8],originalMineCutMatrix[0])*180/Math.PI,0);
 const mesh=new Mesh(device),positions=Float32Array.from({length:84*3},(_,n)=>n%3===1?-90:n/16),normals=Float32Array.from({length:84*3},(_,n)=>n%3===1?1:0);
 mesh.setPositions(positions);mesh.setNormals(normals);mesh.update(PRIMITIVE_TRIANGLES);
 const stock=new StandardMaterial(),mi=new MeshInstance(mesh,stock,frame);
 frame.addComponent('render',{meshInstances:[mi]});
 const signal=new AbortController();
 try{
  const lease=mountOriginalFirstBedWaterArt(app,owner,signal.signal);
  assert.throws(()=>mountOriginalFirstBedWaterArt(app,owner,signal.signal),/owner unavailable/);
  assert.equal(owner.findComponents('render').length,1);
  assert.equal(frame.render!.meshInstances.length,1);
  assert.notEqual(mi.mesh,mesh);
  const newP=new Float32Array(84*3),newN=new Float32Array(84*3),newUv=new Float32Array(84*2);
  assert.equal(mi.mesh.getPositions(newP),84);assert.equal(mi.mesh.getNormals(newN),84);assert.equal(mi.mesh.getUvs(0,newUv),84);
  assert.deepEqual(newP,positions);assert.deepEqual(newN,normals);assert.deepEqual(newUv,originalFirstBedWaterUvs(positions));
  const mat=mi.material as StandardMaterial;
  assert.equal(mat.diffuseMap,mat.emissiveMap);assert.equal(mat.diffuseMap?.width,128);assert.equal(mat.opacity,.68);
  assert.equal(mat.depthWrite,false);assert.equal(mat.cull,CULLFACE_NONE);assert.equal(mat.blendType,BLEND_NORMAL);
  signal.abort();lease.release();assert.equal(mi.mesh,mesh);assert.equal(mi.material,stock);assert.equal(mi.visible,true);
 }finally{signal.abort();owner.destroy();stock.destroy();app.destroy();}
});
