import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoalBWeiyangLifeBand } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-life-band.ts';
import { createGoalBWeiyangEquipmentDiagnosticActivity } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-equipment-diagnostic-activity.ts';

test('BX06 engine diagnostic is a real-room local activity with bounded repeatable calibration', () => {
  const lifeBand=createGoalBWeiyangLifeBand();
  const room=lifeBand.rooms.find(item=>item.id==='engine')!;
  const activity=createGoalBWeiyangEquipmentDiagnosticActivity(lifeBand);
  try{
    assert.equal(activity.group.parent,lifeBand.group.getObjectByName('weiyang-life-room-engine'));
    assert.equal(activity.group.userData.authority,false);
    assert.equal(lifeBand.floorHeightAt(activity.anchor.east,activity.anchor.north),activity.anchor.height);
    assert.equal(activity.start('keyboard',0).reason,'not-focused');
    assert.equal(activity.focus({...room.center,east:room.center.east+5}).reason,'out-of-reach');
    assert.equal(activity.focus(room.center).accepted,true);
    assert.equal(activity.start('touch',20).accepted,true);
    assert.equal(activity.adjust(0,1,'keyboard',30).levels[0],1);
    assert.equal(activity.adjust(0,1,'touch',40).levels[0],2);
    assert.equal(activity.adjust(1,1,'keyboard',50).progress,2);
    assert.equal(activity.adjust(2,1,'keyboard',60).levels[2],1);
    assert.equal(activity.adjust(2,1,'keyboard',70).levels[2],2);
    assert.equal(activity.adjust(2,1,'touch',80).state,'success');
    assert.equal(activity.snapshot().progress,3);
    assert.equal(activity.focus(room.center).state,'success');
    assert.equal(activity.snapshot().progress,3);
    assert.equal(activity.start('keyboard',90).accepted,true);
    assert.equal(activity.snapshot().state,'active');
    assert.equal(activity.snapshot().progress,0);
    activity.adjust(0,1,'keyboard',100);activity.adjust(0,1,'keyboard',110);activity.adjust(1,1,'keyboard',120);
    activity.adjust(2,1,'keyboard',130);activity.adjust(2,1,'keyboard',140);
    assert.equal(activity.adjust(2,1,'keyboard',150).state,'success');
    activity.release();
    assert.equal(activity.snapshot().state,'idle');
    assert.equal(activity.snapshot().progress,0);
    assert.equal(activity.focus(room.center).accepted,true);
    activity.start('keyboard',100);
    assert.equal(activity.adjust(0,1,'keyboard',120_101).reason,'expired');
  }finally{activity.dispose();lifeBand.dispose();}
  assert.throws(()=>activity.snapshot(),/disposed/);
});
