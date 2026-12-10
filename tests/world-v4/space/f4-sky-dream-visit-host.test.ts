import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group} from 'three';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {mountSkyCity} from '../../../tools/voxel-tavern/town-blockout/sky-city';
import {skyCityApproachSite} from '../../../tools/voxel-tavern/town-blockout/sky-city-approach';

test('mounted sky resident receipt port stays shut until explicitly activated and clears on disposal',{timeout:120000},()=>{
 const authored=mountSkyCity(new Group()),sky=createMountedPresenceSky(),owner={};
 try{
  authored.show('full');const anchor=authored.footModel()!.observatoryAccess.bridgeEnd;
  const at=skyCityApproachSite.toWorld({x:anchor.x,y:authored.footModel()!.observatoryAccess.upperY,z:anchor.z});
  const foot={east:at.east,north:at.north,height:at.height,yaw:0};
  assert.equal(sky.dreamActive(),false);
  assert.equal(sky.dreamVisitFor('guest',owner,foot),0,'ordinary island occupancy cannot earn a dream receipt');
  assert.equal(sky.setDreamActive(true),true);
  assert.equal(sky.dreamVisitFor('guest',owner,foot),1,'only the actual authored observatory walk anchor is accepted');
  assert.equal(sky.setDreamActive(false),true);
  assert.equal(sky.dreamVisitFor('guest',owner,foot),0,'closed dream state revokes further visit earning');
 }finally{sky.dispose();authored.dispose();}
 assert.equal(sky.setDreamActive(true),false);
});
