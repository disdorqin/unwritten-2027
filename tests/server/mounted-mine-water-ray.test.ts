import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,Object3D} from 'three';
import {isVisibleMineRayOccluder} from '../../tools/voxel-tavern/town-blockout/mounted-presence-underground';
test('only the two original decorative water overlays are transparent to melee rays',()=>{
 const root=new Group();root.name='town-c2-underground-water-minus90';root.userData.visualOnly=true;
 const water=new Object3D(),wall=new Object3D(),sides=new Object3D();water.name='water90-high-surface';sides.name='water90-high-volume-sides';wall.name='original-physical-wall';root.add(water,sides,wall);
 assert.equal(isVisibleMineRayOccluder(water,true),false);
 assert.equal(isVisibleMineRayOccluder(sides,true),false);
 assert.equal(isVisibleMineRayOccluder(water),true);
 assert.equal(isVisibleMineRayOccluder(wall,true),true);
 root.userData.visualOnly=false;
 assert.equal(isVisibleMineRayOccluder(water,true),true);
 root.visible=false;
 assert.equal(isVisibleMineRayOccluder(wall,true),false);
});
