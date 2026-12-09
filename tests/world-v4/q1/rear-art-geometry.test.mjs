import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const { buildRearArtPrototype, createRearArtPrototypes } = await tsImport('../../../tools/asset-pipeline/export-legacy/q1/rear-art-geometry.ts',import.meta.url);
const { buildRearArtPrototypePackage } = await tsImport('../../../tools/asset-pipeline/export-legacy/q1/rear-art-export.mjs',import.meta.url);
const { createFrontRidgeVegetation } = await tsImport('../../../tools/voxel-tavern/town-blockout/front-ridge-vegetation.ts',import.meta.url);
const root=new URL('../../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const manifest=JSON.parse(read('assets-source/world-v4/legacy/q1/rear-art/prototypes.json'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('near prototypes preserve authored front-ridge geometry and vertex palette with one ground-origin transform',()=>{
  const original=createFrontRidgeVegetation();
  try {
    for(const [kind,name] of Object.entries({pine:'vegetation-pines',flagpine:'vegetation-flag-pines',shrub:'vegetation-shrubs',rock:'vegetation-rocks'})){
      const native=original.group.getObjectByName(name).geometry,compiled=buildRearArtPrototype(kind);
      try{
        const a=native.getAttribute('position'),b=compiled.geometry.getAttribute('position');
        assert.equal(a.count,b.count);
        for(let i=0;i<a.count;i++){
          assert.equal(a.getX(i),b.getX(i));assert.equal(a.getZ(i),b.getZ(i));
          assert.ok(Math.abs(a.getY(i)+compiled.groundOffset-b.getY(i))<1e-6);
        }
        assert.deepEqual(native.getAttribute('color').array,compiled.geometry.getAttribute('color').array);
        assert.ok(Math.abs(compiled.bounds.min[1])<1e-6);
      }finally{compiled.geometry.dispose();compiled.material.dispose();}
    }
  }finally{original.dispose();}
});

test('three actual LODs are finite, grounded and nonempty with authored color seams retained',()=>{
  const prototypes=createRearArtPrototypes();
  try{
    for(const [kind,prototype]of prototypes){
      const counts=prototype.lods.map(g=>(g.index?.count??g.attributes.position.count)/3);
      assert(counts.every(n=>Number.isInteger(n)&&n>0),kind);
      assert(counts[0]>=counts[1]&&counts[1]>=counts[2],kind);
      const sourceColors=new Set();const near=prototype.lods[0].getAttribute('color');
      for(let i=0;i<near.count;i++)sourceColors.add([near.getX(i),near.getY(i),near.getZ(i)].join(','));
      for(const geometry of prototype.lods){
        const p=geometry.getAttribute('position'),c=geometry.getAttribute('color');
        for(let i=0;i<p.count;i++){
          assert([p.getX(i),p.getY(i),p.getZ(i)].every(Number.isFinite));
          assert(sourceColors.has([c.getX(i),c.getY(i),c.getZ(i)].join(',')),'LOD cannot invent blended palette');
          assert(Math.hypot(p.getX(i),p.getZ(i))<=prototype.footprintRadius+1e-6);
        }
      }
    }
    assert(manifest.totals.trianglesByLod[2]<manifest.totals.trianglesByLod[0]*.4);
  }finally{for(const p of prototypes.values()){p.lods.forEach(g=>g.dispose());p.material.dispose();}}
});

test('all 39 self-contained GLBs decode through actual GLTFLoader and match source hashes',async()=>{
  const compiled=buildRearArtPrototypePackage();assert.deepEqual(compiled.manifest,manifest);
  for(const source of manifest.sources)assert.equal(hash(Buffer.from(read(source.path).toString('utf8').replaceAll('\r\n','\n'))),source.sha256LF,source.path);
  const loader=new GLTFLoader();
  for(const asset of Object.values(manifest.assets))for(const lod of asset.lods){
    const bytes=read(lod.file);assert.equal(hash(bytes),lod.sha256);assert.equal(bytes.length,lod.bytes);
    assert.deepEqual(bytes,compiled.files.get(lod.file));
    const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const mesh=gltf.scene.children[0];assert(mesh.isMesh);assert.equal(mesh.geometry.index.count/3,lod.triangles);
    assert(mesh.geometry.getAttribute('color'));assert.equal(mesh.material.roughness,1);assert.equal(mesh.material.metalness,0);
    mesh.geometry.dispose();mesh.material.dispose();
  }
  assert.equal(Object.keys(manifest.assets).length,13);
  assert(Object.keys(manifest.assets).some((id)=>id==='pine-cluster'));
});
