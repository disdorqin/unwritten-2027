import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { mountR30MinerPrep } from '../tools/voxel-tavern/town-blockout/town-c-r30-miner-prep';

test('AX01 supported mine camp preparation station is visible, repeatable, and authority-free', () => {
  const parent = new Group();
  const camp = { east: 12, north: 48, height: -91 };
  const bay = mountR30MinerPrep(parent, camp, (point) =>
    (Math.abs(point.east-16)<.001&&Math.abs(point.north-48)<.001)||
    ([14.25,17.75].some(east=>Math.abs(point.east-east)<.001)&&Math.abs(point.north-50)<.001));
  assert.equal(bay.kind, 'ready');
  if (bay.kind !== 'ready') return;
  try {
    assert.deepEqual(bay.site, { east: 16, north: 48, height: -91 });
    assert.ok(bay.group.getObjectByName('ax01-prep-bench'));
    assert.ok(bay.group.getObjectByName('ax01-bench-leg--1.16--0.39'));
    assert.ok(bay.group.getObjectByName('ax01-supply-crate-left'));
    assert.ok(bay.group.getObjectByName('ax01-supply-crate-right'));
    assert.equal(bay.colliders.length,2);
    assert.equal(new Set(bay.group.children.map(child=>child.name)).size,bay.group.children.length,'mounted prop names are unique');
    for(const name of ['ax01-shed-upright--1.22','ax01-shed-wall-beam','ax01-shed-roof-plank-0','ax01-ore-tray-base','ax01-ore-sample-1','ax01-boot-locker-case','ax01-boot-locker-door--1','ax01-tool-hook-0.48','ax01-rest-table-top','ax01-rest-table-cup','ax01-rest-table-shift-card'])
      assert.ok(bay.group.getObjectByName(name),`${name} is a visible AX01 repair-shed/sample-tray part`);
    assert.equal(bay.group.getObjectByName('ax01-shed-wall-beam')?.userData.assetDescriptor.state,'S0');
    assert.equal(bay.group.getObjectByName('ax01-ore-tray-base')?.userData.assetDescriptor.prototypeId,'miner-prep/voxel-ore-tray');
    assert.equal(bay.blocks(14.25,50,-91,.27,1.8),true,'supply crates block the same foot area as their visual bounds');
    assert.equal(bay.blocks(16,48,-91,.27,1.8),false,'the station center approach remains clear between the crates');
    assert.equal(bay.blocks(17.75,50,-91,.27,1.8),true,'the rest tabletop stays within the existing supported crate blocker');
    const bench=bay.group.getObjectByName('ax01-prep-bench');
    assert.ok(bench instanceof Mesh&&bench.material instanceof MeshStandardMaterial&&bench.material.map,'prep wood uses the shared pixel-grain map');
    assert.equal(bench?.userData.assetDescriptor.state,'S0');
    assert.equal(bay.group.getObjectByName('ax01-item-boots')?.userData.assetDescriptor.state,'S2');
    for (const item of ['boots', 'lamp', 'pick']) assert.ok(bay.group.getObjectByName(`ax01-item-${item}`));
    assert.equal(bay.press('place', 'boots').status, 'idle');
    assert.equal(bay.press('start').status, 'active');
    assert.equal(bay.press('place', 'lamp').step, 0);
    assert.equal(bay.press('place', 'boots').step, 1);
    assert.equal(bay.press('place', 'lamp').step, 2);
    assert.equal(bay.press('place', 'pick').status, 'success');
    assert.equal(bay.press('reset').status, 'idle');
    assert.equal(bay.press('start').status, 'active');
    assert.equal(bay.press('cancel').status, 'idle');
    assert.equal(bay.group.getObjectByName('ax01-item-boots')?.userData.assetDescriptor.owner, 'goal-a');
  } finally { bay.dispose(); }
  assert.equal(parent.children.length, 0);
  assert.equal(mountR30MinerPrep(parent, camp, () => false).kind, 'blocked');
});

test('AX01 supply props are independently omitted when either camp-side footing is unsupported',()=>{
  const parent=new Group(),camp={east:12,north:48,height:-91};
  const bay=mountR30MinerPrep(parent,camp,p=>(Math.abs(p.east-16)<.001&&Math.abs(p.north-48)<.001)||
    (Math.abs(p.east-14.25)<.001&&Math.abs(p.north-50)<.001));
  assert.equal(bay.kind,'ready');if(bay.kind!=='ready')return;
  try{
    assert.equal(bay.colliders.length,1);
    assert.ok(bay.group.getObjectByName('ax01-supply-crate-left'));
    assert.equal(bay.group.getObjectByName('ax01-supply-crate-right'),undefined);
    assert.equal(bay.group.getObjectByName('ax01-rest-table-top'),undefined,'the rest surface is omitted without its right-side supported footing');
  }finally{bay.dispose()}
});
