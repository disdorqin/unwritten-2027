/** The public upper station owner uses these exact three gate bodies. The
 * sign, waiting rooms and cable authority are separate owners. */
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {Mesh,MeshStandardMaterial} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {sha256} from './b-legacy-common.mjs';
import {buildMainSummitGate,mainSummitLayout} from '../../voxel-tavern/town-blockout/main-summit-block.ts';
import {summitAssemblyAnchor} from '../../voxel-tavern/town-blockout/main-summit-assembly.ts';
import {townD2CloudTerraceContract as contract} from '../../voxel-tavern/town-blockout/town-d2-cloud-terrace-transform.ts';
const floor=contract.arrivalHeight,{east,north}=summitAssemblyAnchor;
const gate=buildMainSummitGate(mainSummitLayout.gate,floor);
try{
 const meshes=gate.group.children;assert.equal(meshes.length,3);assert.equal(gate.colliders.length,3);
 const geoms=meshes.map(m=>{assert(m.isMesh&&m.material===meshes[0].material);m.updateMatrix();return m.geometry.clone().applyMatrix4(m.matrix).translate(0,-floor,0)});
 const g=mergeGeometries(geoms),model=new Mesh(g,new MeshStandardMaterial({color:meshes[0].material.color,metalness:0,roughness:1}));model.name='original-main-summit-fixed-gate';
 const b=Buffer.from(await new GLTFExporter().parseAsync(model,{binary:true}));
 const dir='public/models/world-v4/legacy/original-rear-gate-frame-r1',name='gate.glb',uri='/'+dir.slice(7)+'/'+name;
 const boxes=gate.colliders.map(({min:a,max:b})=>({west:a[0]+east,east:b[0]+east,south:north-b[2],north:north-a[2],base:a[1],top:b[1]}));
 const bounds={min:[Math.min(...boxes.map(b=>b.west)),Math.min(...boxes.map(b=>b.south)),Math.min(...boxes.map(b=>b.base))],
  max:[Math.max(...boxes.map(b=>b.east)),Math.max(...boxes.map(b=>b.north)),Math.max(...boxes.map(b=>b.top))]};
 const save=(p,d)=>{if(process.argv.includes('--write'))writeFileSync(p,d);else assert.deepEqual(readFileSync(p),Buffer.from(d),p);};
 if(process.argv.includes('--write'))mkdirSync(dir,{recursive:true});
 save(dir+'/'+name,b);save('src/client/engine/world/original-rear-gate-frame-pin.json',JSON.stringify({uri,sha256:sha256(b),bytes:b.length,origin:[east,north,floor],bounds,boxes})+'\n');
 console.log(JSON.stringify({meshes:meshes.length,triangles:g.index.count/3,bytes:b.length,boxes:boxes.length,bounds}));
}finally{gate.dispose();}
