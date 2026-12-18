/** Use the already-exported original instanced GLB verbatim, plus exact old bodies. */
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {Group} from 'three';
import {sha256} from './b-legacy-common.mjs';
import {mountCloudTerraceArt} from '../../voxel-tavern/town-blockout/main-summit-cloud-terrace-art.ts';
import {summitAssemblyAnchor as mount} from '../../voxel-tavern/town-blockout/main-summit-assembly.ts';
const art=mountCloudTerraceArt(new Group());
const prefix='assets-source/world-v4/legacy/';
const raw=readFileSync(prefix+'glb/uw.mountain.main-summit.cloud-terrace-art.01.glb');
const gltf=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
const centre=gltf.nodes[gltf.scenes[0].nodes[0]].matrix.slice(12,15).map(x=>-x);
const ring=art.ring.group.userData.bQ1CaptureColliders;
assert.equal(ring.length,2);assert.equal(art.furnishings.lanterns.length,3);
const uri='/models/world-v4/legacy/original-cloud-terrace-r1/terrace.glb';
const pin={uri,sha256:sha256(raw),bytes:raw.length,
 position:[centre[0]+mount.east,centre[1],centre[2]-mount.north],
 mount:[mount.east,mount.north],ring:art.ring.anchor,
 feet:ring.map(x=>[...x.min,...x.max]),furniture:art.furnishings.collisionLayout()};
const manifest=Buffer.from(JSON.stringify(pin,null,2)+'\n');
for(const [path,bytes] of [['public'+uri,raw],['src/shared/original-cloud-terrace-pin.json',manifest]]){
 if(existsSync(path))assert(readFileSync(path).equals(bytes),path+' shall reproduce byte for byte');
 else{assert(process.argv.includes('--write'),path+' must exist');mkdirSync(path.slice(0,path.lastIndexOf('/')),{recursive:true});writeFileSync(path,bytes,{flag:'wx'});}
}
art.dispose();
console.log(JSON.stringify({bytes:pin.bytes,sha256:pin.sha256,ring:pin.feet.length,furniture:pin.furniture.length}));
