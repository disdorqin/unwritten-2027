
/** Export only the authored original P-4 summit registration lodge and stamp.
 * Reuse its actual instance matrices, palette and collider boxes; no new model.
 * Run with node --import tsx; default verifies the immutable output. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {Group,Matrix4,Mesh,MeshStandardMaterial} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {sha256} from './b-legacy-common.mjs';
import {createMainSummitRegistrationLandmarks,mountMainSummitRegistration} from '../../voxel-tavern/town-blockout/main-summit-registration.ts';
const landmarks=createMainSummitRegistrationLandmarks();
const cloud=process.argv.includes('--cloud'),area=cloud?'cloud-deck':'summit';
const owner=new Group(),native=mountMainSummitRegistration(owner,landmarks,area);
const out=new Group(),m=new Matrix4(),anchor=new Matrix4().makeTranslation(...(cloud?[-306,-347,661]:[-62.5,-800,1014]));
out.name=cloud?'original-cloud-registration-monument':'original-summit-registration-lodge';
let parts=0;
for(const source of native.group.children){
 assert(source.isInstancedMesh&&source.geometry&&!source.material.map);
 const copies=[];
 for(let i=0;i<source.count;i++){
  source.getMatrixAt(i,m);m.premultiply(anchor);
  copies.push(source.geometry.clone().applyMatrix4(m));
 }
 parts+=source.count;
 const mesh=new Mesh(mergeGeometries(copies),new MeshStandardMaterial({color:source.material.color,roughness:1,metalness:0}));
 mesh.name=out.name+'-finish-'+out.children.length;out.add(mesh);copies.forEach(x=>x.dispose());
}
assert.equal(parts,(cloud?landmarks.cloudDeck:landmarks.summit).parts.length);
const raw=Buffer.from(await new GLTFExporter().parseAsync(out,{binary:true,trs:true}));
const uri='/models/world-v4/legacy/original-summit-registration-r1/'+(cloud?'cloud-monument.glb':'lodge.glb');
const e=cloud?0:300,z=cloud?0:-676;
const manifest={uri,sha256:sha256(raw),bytes:raw.length,position:cloud?[306,347,-661]:[362.5,800,-1690],
 boxes:native.colliders.map(({min,max})=>[min[0]+e,min[1],min[2]+z,max[0]+e,max[1],max[2]+z]),parts};
const data=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
for(const [path,bytes] of [['public'+uri,raw],[cloud?'src/shared/original-cloud-registration-pin.json':'src/shared/original-summit-registration-pin.json',data]]){
 if(process.argv.includes('--write')){
  mkdirSync(path.slice(0,path.lastIndexOf('/')),{recursive:true});
  if(existsSync(path))assert(readFileSync(path).equals(bytes),path+' must not be overwritten');else writeFileSync(path,bytes,{flag:'wx'});
 }else assert(readFileSync(path).equals(bytes),path+' must reproduce byte-for-byte');
}
native.dispose();out.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});
console.log(JSON.stringify({parts,colliders:manifest.boxes.length,bytes:raw.length,sha256:manifest.sha256}));
