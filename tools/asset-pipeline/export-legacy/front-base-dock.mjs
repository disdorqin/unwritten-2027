/** node --import tsx tools/asset-pipeline/export-legacy/front-base-dock.mjs [--write] */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {BoxGeometry,BufferAttribute,Group,Mesh,MeshStandardMaterial} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {sha256} from './b-legacy-common.mjs';
import {externalCableDock as dock,mountRidgeCableFacilities} from '../../voxel-tavern/town-blockout/town-d-r30-cable-facilities.ts';
import {createFrontRidgeR30FieldFromRaster} from '../../voxel-tavern/town-blockout/town-d-r30-front-ridge.ts';
import {LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as source} from '../../../src/client/engine/physics/legacy-front-ridge.ts';
const data=readFileSync('public'+source.supportUri);
assert.equal(sha256(data),source.supportSha256);
const elevation=new Float32Array(data.buffer,data.byteOffset+32,641*531);
// The facility queries heightAt only; the original R2 raster already includes blending.
const field=createFrontRidgeR30FieldFromRaster(elevation,new Float32Array(elevation.length));
const gs=[],colliders=[],origin=[dock.east,dock.north,dock.height];
const facility=mountRidgeCableFacilities(new Group(),field,true,false,true,(parts,solids)=>{
 for(const {m,matrix} of parts){
  const g=new BoxGeometry().applyMatrix4(matrix).translate(-dock.east,-dock.height,dock.north);
  const colors=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3)m.color.toArray(colors,i);
  g.setAttribute('color',new BufferAttribute(colors,3));gs.push(g);
 }
 for(const {e,n,w,d,bottom,top,yaw} of solids){
  assert.equal(yaw,0);
  colliders.push({min:[e-w/2,n-d/2,bottom],max:[e+w/2,n+d/2,top]});
 }
});
const floors=facility.group.userData.floors.map(({min,max})=>({min:[min[0],-max[2],min[1]],max:[max[0],-min[2],max[1]]}));
facility.dispose();
assert(gs.length>300&&floors.length===1&&colliders.length);
const merged=mergeGeometries(gs);merged.computeBoundingBox();
const {min,max}=merged.boundingBox;
const bounds={min:[dock.east+min.x,dock.north-max.z,dock.height+min.y],max:[dock.east+max.x,dock.north-min.z,dock.height+max.y]};
const mesh=new Mesh(merged,new MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0}));
const assetId='original-front-base-dock',dir='public/models/world-v4/legacy/'+assetId+'-r1';
const save=(path,data)=>{if(process.argv.includes('--write'))writeFileSync(path,data);else assert.deepEqual(readFileSync(path),Buffer.from(data),path)};
if(process.argv.includes('--write'))mkdirSync(dir,{recursive:true});
function resource(name,data){
 const path=dir+'/'+name;save(path,data);
 return {uri:path.slice(6),byteLength:data.length,sha256:sha256(data)};
}
const visual=resource('deck.glb',Buffer.from(await new GLTFExporter().parseAsync(mesh,{binary:true})));
const collision=resource('deck.collision.json',Buffer.from(JSON.stringify({schemaVersion:2,assetId,frame:{space:'world',axes:'ENH'},floors,colliders})+'\n'));
save('src/client/engine/world/original-front-base-dock-pin.json',JSON.stringify({assetId,origin,bounds,visual,collision})+'\n');
console.log({boxes:gs.length,blockers:colliders.length,visual,collision,bounds});
