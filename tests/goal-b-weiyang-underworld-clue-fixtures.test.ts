import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { attachGoalBUnderworldClueFixtures } from
  '../tools/voxel-tavern/town-blockout/goal-b-weiyang-underworld-clue-fixtures.ts';

test('GB18 cross-domain fixtures mount only at supplied owner anchors and remain locked, visual-only clues', () => {
  const captainSeat = new Group();
  const craterCalibrationSlot = new Group();
  captainSeat.name = 'fixture-owner-captain-seat-underlay';
  craterCalibrationSlot.name = 'fixture-owner-calibration-record-slot';
  const originalCaptainChildren = [...captainSeat.children];
  const originalCraterChildren = [...craterCalibrationSlot.children];
  const clues = attachGoalBUnderworldClueFixtures({
    captainSeatUnderlay: captainSeat,
    craterCalibrationRecordSlot: craterCalibrationSlot,
  });
  try {
    assert.equal(clues.removedPage.parent, captainSeat);
    assert.equal(clues.calibrationRecord.parent, craterCalibrationSlot);
    assert.deepEqual(clues.removedPage.userData, {
      visualOnly: true, lockedClueCandidate: true, blankText: true,
      collectibleAuthority: false, storyAuthority: false,
    });
    assert.deepEqual(clues.calibrationRecord.userData, {
      visualOnly: true, lockedClueCandidate: true, blankText: true,
      interactiveAuthority: false, storyAuthority: false,
    });
    assert.ok(clues.removedPage.getObjectByName('goal-b-gb18-removed-page-blank-leaf'));
    assert.ok(clues.removedPage.getObjectByName('goal-b-gb18-removed-page-torn-edge'));
    assert.ok(clues.calibrationRecord.getObjectByName('goal-b-gb18-calibration-record-caliper-2'));
    assert.equal(clues.removedPage.getObjectByName('goal-b-gb18-removed-page-transcript'), undefined);
    assert.equal(clues.calibrationRecord.getObjectByName('goal-b-gb18-calibration-record-text'), undefined);
    assert.equal(captainSeat.position.y, 0);
    assert.equal(craterCalibrationSlot.position.y, 0);
  } finally {
    const disposedGeometry = new Map<object, number>();
    const disposedMaterial = new Map<object, number>();
    const geometrySet = new Set<object>();
    const materialSet = new Set<object>();
    for (const fixture of [clues.removedPage, clues.calibrationRecord]) fixture.traverse(object => {
      const resource = object as typeof object & { geometry?: { dispose(): void }; material?: { dispose(): void } };
      if (resource.geometry && !geometrySet.has(resource.geometry)) {
        geometrySet.add(resource.geometry);
        const dispose = resource.geometry.dispose.bind(resource.geometry);
        resource.geometry.dispose = () => {
          disposedGeometry.set(resource.geometry!, (disposedGeometry.get(resource.geometry!) ?? 0) + 1);
          dispose();
        };
      }
      if (resource.material && !materialSet.has(resource.material)) {
        materialSet.add(resource.material);
        const dispose = resource.material.dispose.bind(resource.material);
        resource.material.dispose = () => {
          disposedMaterial.set(resource.material!, (disposedMaterial.get(resource.material!) ?? 0) + 1);
          dispose();
        };
      }
    });
    clues.dispose();
    clues.dispose();
    assert.ok([...disposedGeometry.values()].every(count => count === 1));
    assert.ok([...disposedMaterial.values()].every(count => count === 1));
    assert.deepEqual(captainSeat.children, originalCaptainChildren);
    assert.deepEqual(craterCalibrationSlot.children, originalCraterChildren);
  }
});

test('GB18 clue attachment rejects missing or foreign anchors instead of guessing world placement', () => {
  assert.throws(() => attachGoalBUnderworldClueFixtures({
    captainSeatUnderlay: new Group(),
    craterCalibrationRecordSlot: undefined as unknown as Group,
  }), /requires both owner-supplied/);
  assert.throws(() => attachGoalBUnderworldClueFixtures({
    captainSeatUnderlay: {} as Group,
    craterCalibrationRecordSlot: new Group(),
  }), /requires both owner-supplied/);
});
