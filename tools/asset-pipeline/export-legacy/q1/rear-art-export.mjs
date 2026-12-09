// Byte-stable, texture-free GLB prototypes from the existing authored sources.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRearArtPrototypes } from './rear-art-geometry.ts';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const base='public/models/world-v4/legacy/q1/rear-art/';
const manifest='assets-source/world-v4/legacy/q1/rear-art/prototypes.json';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

/** Small core glTF writer: standard POSITION/NORMAL/COLOR_0 and indexed TRIANGLES.
 * No browser export, embedded image, second terrain, runtime or collision inference. */
export function encodeRearArtGlb(geometry, name) {
  const p=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),color=geometry.getAttribute('color');
  assert(p&&normal&&color);
  const pieces=[],bufferViews=[],accessors=[];let offset=0;
  function append(array,componentType,type,count,target,min,max){
    const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target});
    const accessor={bufferView:bufferViews.length-1,componentType,count,type};
    if(min)accessor.min=min;if(max)accessor.max=max;
    accessors.push(accessor);pieces.push(bytes);offset+=bytes.length;
    const padding=(4-offset%4)%4;if(padding){pieces.push(Buffer.alloc(padding));offset+=padding;}
    return accessors.length-1;
  }
  geometry.computeBoundingBox();const b=geometry.boundingBox;
  const copy=(attribute)=>{const out=new Float32Array(attribute.count*3);for(let i=0;i<attribute.count;i++)out.set([attribute.getX(i),attribute.getY(i),attribute.getZ(i)],i*3);return out;};
  const attributes={POSITION:append(copy(p),5126,'VEC3',p.count,34962,b.min.toArray(),b.max.toArray()),
    NORMAL:append(copy(normal),5126,'VEC3',normal.count,34962),COLOR_0:append(copy(color),5126,'VEC3',color.count,34962)};
  const indices=geometry.index?Uint32Array.from(geometry.index.array):Uint32Array.from({length:p.count},(_,i)=>i);
  const index=append(indices,5125,'SCALAR',indices.length,34963,[0],[p.count-1]);
  const binary=Buffer.concat(pieces);
  const json={asset:{version:'2.0',generator:'UNWRITTEN-Q1 original-source prototype compiler'},scene:0,scenes:[{nodes:[0]}],nodes:[{name,mesh:0}],
    materials:[{name:'q1-rear-art-shared-vertex-color',pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1},doubleSided:name.startsWith('snow-lod')}],
    meshes:[{name,primitives:[{attributes,indices:index,material:0,mode:4}]}],buffers:[{byteLength:binary.length}],bufferViews,accessors};
  let text=Buffer.from(JSON.stringify(json));const pad=(4-text.length%4)%4;if(pad)text=Buffer.concat([text,Buffer.alloc(pad,32)]);
  const length=12+8+text.length+8+binary.length,header=Buffer.alloc(12),jsonHeader=Buffer.alloc(8),binHeader=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(length,8);
  jsonHeader.writeUInt32LE(text.length,0);jsonHeader.writeUInt32LE(0x4e4f534a,4);binHeader.writeUInt32LE(binary.length,0);binHeader.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,jsonHeader,text,binHeader,binary]);
}

export function buildRearArtPrototypePackage() {
  const prototypes=createRearArtPrototypes(),files=new Map(),assets={};
  try{
    for(const [kind,prototype] of prototypes){
      const lods=prototype.lods.map((geometry,lod)=>{
        const file=base+`${kind}-lod${lod}.glb`,bytes=encodeRearArtGlb(geometry,`${kind}-lod${lod}`);files.set(file,bytes);
        geometry.computeBoundingBox();return {file,sha256:sha(bytes),bytes:bytes.length,vertices:geometry.getAttribute('position').count,
          triangles:(geometry.index?.count??geometry.getAttribute('position').count)/3,bounds:{min:geometry.boundingBox.min.toArray(),max:geometry.boundingBox.max.toArray()},
          simplification:lod===0?'unaltered native prototype plus ground-origin normalization':geometry.userData};
      });
      assets[kind]={source:prototype.source,sourceNode:prototype.sourceNode,footprintRadius:prototype.footprintRadius,
        groundOffset:prototype.groundOffset,bounds:prototype.bounds,lods,
        collision:'none; visual-only original prototype, never inferred from GLB bounds'};
    }
  } finally {
    for(const prototype of prototypes.values()){prototype.lods.forEach(g=>g.dispose());prototype.material.dispose();}
  }
  const sourcePaths=[...new Set(Object.values(assets).map(a=>a.source)),
    'tools/voxel-tavern/town-blockout/main-summit-block.ts','tools/voxel-tavern/town-blockout/main-summit-trail.ts',
    'tools/voxel-tavern/town-blockout/town-d2-r30-domain.ts','tools/asset-pipeline/export-legacy/q1/rear-art-geometry.ts'];
  const sources=sourcePaths.map(path=>({path,sha256LF:sha(Buffer.from(readFileSync(resolve(root,path),'utf8').replaceAll('\r\n','\n')))}));
  const result={schemaVersion:1,scope:'Q1 rear massif visual prototype library. No terrain, S, permission or gameplay changes.',
    frame:'prototype-local Three XYZ; foot origin (0,0,0), X=east,Y=up,Z=-north; apply placement TRS once',
    sharedMaterial:{id:'q1-rear-art-shared-vertex-color',vertexColors:true,metallic:0,roughness:1,textures:0},
    lodPolicy:{near:{distance:0,ratio:1},middle:{distance:160,targetTriangleRatio:.55,maxRelativeError:.15},far:{distance:420,targetTriangleRatio:.22,maxRelativeError:.20},
      note:'Actual achieved triangle counts reported per prototype; replacement is visual-only and never releases S.'},
    licenses:{'project-original':{id:'MIT',file:'LICENSE',sha256LF:sha(Buffer.from(readFileSync(resolve(root,'LICENSE'),'utf8').replaceAll('\r\n','\n')))}},
    sourceDependencies:{meshoptimizer:{version:'0.22.0',license:'MIT',use:'offline simplifyWithAttributes color weights .2 and Prune; no GLB decoder extension required'}},sources,assets,
    totals:{kinds:Object.keys(assets).length,glbs:files.size,bytes:[...files.values()].reduce((n,b)=>n+b.length,0),
      trianglesByLod:[0,1,2].map(lod=>Object.values(assets).reduce((n,a)=>n+a.lods[lod].triangles,0))}};
  return {manifest:result,files};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const result=buildRearArtPrototypePackage(),write=process.argv.includes('--write');
  for(const [file,bytes] of result.files){
    if(write){mkdirSync(resolve(root,base),{recursive:true});writeFileSync(resolve(root,file),bytes);}
    else assert.deepEqual(readFileSync(resolve(root,file)),bytes,file);
  }
  const expected=JSON.stringify(result.manifest,null,2)+'\n';
  if(write){mkdirSync(resolve(root,'assets-source/world-v4/legacy/q1/rear-art'),{recursive:true});writeFileSync(resolve(root,manifest),expected);}
  else assert.equal(readFileSync(resolve(root,manifest),'utf8').replaceAll('\r\n','\n'),expected);
  console.log(JSON.stringify(result.manifest.totals));
}
