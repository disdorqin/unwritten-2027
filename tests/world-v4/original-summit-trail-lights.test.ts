import test from 'node:test';
import assert from 'node:assert/strict';
import {createMainSummitBlock,mainSummitLayout} from '../../tools/voxel-tavern/town-blockout/main-summit-block';
import {createMainSummitTrail} from '../../tools/voxel-tavern/town-blockout/main-summit-trail';
import {createTownD2R30NightLights} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-night-lights';
import data from '../../src/client/engine/world/original-summit-trail-light-data.json';
import {buildOriginalSummitTrailLampMesh} from '../../src/client/engine/world/original-summit-trail-lights';
test('the native summit fixture reuses the original 39 lamps, mesh data and 2 real light points',()=>{
 const b=createMainSummitBlock(mainSummitLayout,347,100),l=createTownD2R30NightLights({trailPoints:createMainSummitTrail(b.heightAt,347).points});
 try{assert.equal(l.stats().trailLamps,39);assert.deepEqual(data.emitters,l.emitters());assert.equal(data.lights.length,2);assert.equal(data.meshes.length,2);
 for(const d of data.meshes){const mesh=l.group.getObjectByName(d.name) as any;assert.deepEqual(d.positions,Array.from(mesh.geometry.getAttribute('position').array));assert.deepEqual(d.matrices,Array.from(mesh.instanceMatrix.array).slice(0,mesh.count*16));const g=buildOriginalSummitTrailLampMesh(d);assert.equal(g.positions.length,d.positions.length*39);assert(g.positions.every(Number.isFinite));}
 }finally{l.dispose();b.dispose();}
});
