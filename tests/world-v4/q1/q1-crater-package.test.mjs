import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const root=new URL('../../../',import.meta.url);
const read=(path)=>readFileSync(new URL(path,root));
const json=(path)=>JSON.parse(read(path));
const manifest=json('assets-source/world-v4/legacy/q1/crater/q1-crater-package.json');
const envelope=json('public/models/world-v4/legacy/q1/crater/q1-crater.envelope.json');
const registry=json('public/models/world-v4/legacy/q1/crater/q1-crater.registry.json');
const sha=(bytes)=>createHash('sha256').update(bytes).digest('hex');

test('crater package is candidate-only and keeps the exact animated source totals',()=>{
 assert.equal(manifest.candidateOnly,true);assert.equal(manifest.mountAllowed,false);assert.equal(manifest.authority,'none');
 assert.equal(envelope.entryAllowed,false);assert.equal(envelope.openApertures,false);
 assert.equal(manifest.counts.sourceTriangles,manifest.counts.bakedTriangles);
 assert(manifest.counts.bakedTriangles>400000);
 assert.equal(manifest.counts.chunks,envelope.counts.chunks);assert.equal(manifest.counts.chunks,registry.chunks.length);
 assert.equal(manifest.frame.space,'crater-anchor-local ENH');
 assert.equal(manifest.frame.root.position[0],-120);assert.equal(manifest.frame.root.position[1],185);
 assert(Math.abs(Math.hypot(...manifest.frame.root.rotation)-1)<1e-5);
 assert.equal(manifest.licenses['project-original'].id,'MIT');
 assert(manifest.surface.triangles===77110);
 assert(manifest.activities.length===6);
 assert.equal(manifest.railway.serviceGeometryReady,false);
 assert(manifest.railway.verticalSurvey&&manifest.railway.verticalSurvey.violations.length>0,'the original rail survey must stay honest');
 assert.equal(manifest.interior.currentDisposition,'not-mounted-decorative-array-superseded');
});

test('every GLB decodes, pins its hash and carries position/normal/colour triangles',async()=>{
 const loader=new GLTFLoader();
 let decoded=0,triangles=0;
 for(const chunk of manifest.chunks){
  for(const lod of chunk.lods){
   const bytes=read('public'+lod.uri);
   assert.equal(sha(bytes),lod.sha256,'pin mismatch '+lod.uri);
   assert.equal(bytes.length,lod.bytes);
   const gltf=await new Promise((resolve,reject)=>loader.parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'',resolve,reject));
   const mesh=gltf.scene.children[0];
   assert(mesh?.isMesh,'missing mesh '+lod.uri);
   const geometry=mesh.geometry;
   assert(geometry.getAttribute('position'));assert(geometry.getAttribute('normal'));assert(geometry.getAttribute('color'));
   const count=(geometry.index?.count??geometry.getAttribute('position').count)/3;
   assert.equal(count,lod.triangles,'triangle count mismatch '+lod.uri);
   triangles+=count;decoded++;
  }
  assert.deepEqual(chunk.lodTriangles.slice().sort((a,b)=>b-a),chunk.lods.map((l)=>l.triangles).sort((a,b)=>b-a));
 }
 assert.equal(decoded,manifest.chunks.length*3);
 assert.equal(triangles,manifest.chunks.reduce((n,c)=>n+c.lods.reduce((m,l)=>m+l.triangles,0),0));
});

test('canonical S tiles total the walk mesh and keep every builder obstacle box',()=>{
 let surfaceTriangles=0,floors=0,colliders=0,boxes=0;
 for(const chunk of manifest.chunks){
  const collision=json('public'+chunk.collision.uri);
  assert.equal(sha(read('public'+chunk.collision.uri)),chunk.collision.sha256);
  surfaceTriangles+=collision.surfaces.reduce((n,s)=>n+s.triangles.length,0);
  floors+=collision.floors.length;colliders+=collision.colliders.length;boxes+=collision.floors.length+collision.colliders.length;
  for(const surface of collision.surfaces)for(const vertices of surface.vertices)assert.equal(vertices.length,3);
  assert.equal(collision.frame.space,'crater-anchor-local ENH');
 }
 assert.equal(surfaceTriangles,manifest.surface.triangles);
 assert.equal(floors,manifest.surface.floors);
 assert.equal(colliders,manifest.surface.colliders);
 assert.equal(boxes,3020);
 assert(manifest.verification.maxSurfaceDelta<=0.001,'exported S must match the host walk authority to the millimetre');
});
