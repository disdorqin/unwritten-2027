import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const ezTreePath = path.resolve('.evidence/goal-assets/B/ez-tree-tool/ez-tree-dcf309bd86bd521083d9c70f01f2de45fdc7c457/build/ez-tree.es.js');
const { Tree } = await import(pathToFileURL(ezTreePath).href);
class NodeFileReader {
  result = null;
  onloadend = null;
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend?.(); }
  async readAsDataURL(blob) { this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`; this.onloadend?.(); }
}
globalThis.FileReader ??= NodeFileReader;

const source = path.resolve('assets-source/goal-world/alien-world/floating-garden');
const output = path.resolve('public/models/goal-world/alien-world/floating-garden');
await mkdir(source, { recursive: true }); await mkdir(output, { recursive: true });
const specs = [
  { seed:4101, height:8, levels:3, name:'blue-crown', tint:'#688bb1', leaf:'#789bcc', shape:'conical' },
  { seed:4102, height:14, levels:3, name:'teal-umbrella', tint:'#665746', leaf:'#558879', shape:'umbrella' },
  { seed:4103, height:5, levels:2, name:'pale-gold-crystal', tint:'#8d8061', leaf:'#d0bf83', shape:'crystal' },
  { seed:4104, height:11, levels:3, name:'silver-bent', tint:'#77766a', leaf:'#a8b0a9', shape:'bent' },
];
const lods = [
  { id:'lod0', distance:0, detail:{} },
  { id:'lod1', distance:80, detail:{ sectionStride:3, segmentFactor:.75, leafStride:2, leafScale:Math.SQRT2 } },
  { id:'lod2', distance:200, detail:{ sectionStride:5, segmentFactor:.5, leafStride:4, leafScale:2 } },
];
const exporter = new GLTFExporter();
const manifest=[];
for (const spec of specs) {
  const tree = new Tree(); tree.options.seed=spec.seed;
  tree.options.branch.levels=spec.levels;
  tree.options.branch.length[0]=spec.height; tree.options.branch.length[1]=spec.height*.72;
  tree.options.branch.length[2]=spec.height*.4; tree.options.branch.length[3]=spec.height*.22;
  tree.options.branch.radius[0]=Math.max(.12,spec.height*.055);
  tree.options.branch.force.direction = spec.shape==='bent' ? {x:.7,y:1,z:.15} : {x:0,y:1,z:0};
  tree.options.branch.force.strength=spec.shape==='bent'?.12:.01;
  tree.options.leaves.count=spec.shape==='crystal'?1:1;
  tree.options.leaves.size=spec.shape==='crystal'?Math.max(.5,spec.height*.16):Math.max(.7,spec.height*.18);
  tree.options.leaves.start=spec.shape==='umbrella'?.18:.38;
  tree.options.leaves.type='oak'; tree.options.leaves.textured=false;
  tree.options.bark.textured=false; tree.options.bark.tint=new THREE.Color(spec.tint);
  tree.options.leaves.tint=new THREE.Color(spec.leaf);
  tree.generate();
  // EZ-Tree has deterministic branch topology; shape families are distinct parameter variants.
  for (const lod of lods) {
    const geos=tree.createGeometry(lod.detail);
    const sourceGroup=new THREE.Group(); sourceGroup.name=`EZTree-${spec.seed}-${lod.id}-source`;
    sourceGroup.add(new THREE.Mesh(geos.branches,new THREE.MeshStandardMaterial({color:'#777777'})),new THREE.Mesh(geos.leaves,new THREE.MeshStandardMaterial({color:'#aaaaaa',side:THREE.DoubleSide})));
    sourceGroup.updateMatrixWorld(true);
    const sourceBounds=new THREE.Box3().setFromObject(sourceGroup);
    const scale=spec.height/(sourceBounds.max.y-sourceBounds.min.y);
    sourceGroup.scale.setScalar(scale); sourceGroup.position.y=-sourceBounds.min.y*scale;
    sourceGroup.userData={seed:spec.seed,lod:lod.id,units:'metres',origin:'trunk-base',generator:'@dgreenheck/ez-tree@1.1.0'};
    const sourceFile=`tree-${spec.seed}-${spec.name}-${lod.id}-source.glb`;
    const sourceBytes=Buffer.from(await exporter.parseAsync(sourceGroup,{binary:true}));
    await writeFile(path.join(source,sourceFile),sourceBytes);
    const sourceHash=createHash('sha256').update(sourceBytes).digest('hex');
    const group=new THREE.Group(); group.name=`EZTree-${spec.seed}-${lod.id}`;
    const bark=new THREE.MeshStandardMaterial({color:spec.tint,roughness:.92});
    const leaves=new THREE.MeshStandardMaterial({color:spec.leaf,roughness:.84,flatShading:spec.shape==='crystal'});
    const trunk=new THREE.Mesh(geos.branches,bark); trunk.name='ez-tree-branches';
    const canopy=new THREE.Mesh(geos.leaves,leaves); canopy.name='ez-tree-leaves';
    group.add(trunk,canopy);
    group.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(group);
    const targetScale=spec.height/(bounds.max.y-bounds.min.y);
    group.scale.setScalar(targetScale); group.position.y=-bounds.min.y*targetScale;
    group.userData={seed:spec.seed,lod:lod.id,meters:true,targetHeightMetres:spec.height,source:'@dgreenheck/ez-tree@1.1.0'};
    const bytes=await exporter.parseAsync(group,{binary:true});
    const file=`tree-${spec.seed}-${spec.name}-${lod.id}.glb`;
    const data=Buffer.from(bytes); await writeFile(path.join(output,file),data);
    await writeFile(path.join(source,`${file}.sha256`),`${createHash('sha256').update(data).digest('hex')}  ${file}\n`);
    manifest.push({seed:spec.seed,prototype:spec.name,heightMetres:spec.height,branchLevels:spec.levels,lod:lod.id,distanceMetres:lod.distance,sourceAsset:`assets-source/goal-world/alien-world/floating-garden/${sourceFile}`,sourceSha256:sourceHash,file:`public/models/goal-world/alien-world/floating-garden/${file}`,sha256:createHash('sha256').update(data).digest('hex'),source:'@dgreenheck/ez-tree',version:'1.1.0',commit:'dcf309bd86bd521083d9c70f01f2de45fdc7c457',license:'MIT'});
  }
  tree.traverse(obj=>{if(obj.geometry)obj.geometry.dispose(); if(obj.material) for(const m of Array.isArray(obj.material)?obj.material:[obj.material]) m.dispose();});
}
await writeFile(path.join(source,'asset-manifest.json'),JSON.stringify({sourceArchiveSha256:'6E7D5CAF103A00CFCADDF801CE0448F3879E00C2582FBD017E6E3238F0ECD109',generatedAt:'2026-11-29',units:'metres',upAxis:'Y',pivot:'trunk base at origin',licenseFile:'public/licenses/goal-world/ez-tree-MIT.txt',lods:manifest},null,2)+'\n');
console.log(`generated ${manifest.length} EZ-Tree GLBs`);
