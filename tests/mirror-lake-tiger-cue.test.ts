import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveMirrorTigerCue } from '../tools/voxel-tavern/town-blockout/mirror-lake-tiger-cue.ts';

function snapshot(phase: string, prepared: number, {domainId = 'town', available = true, preparationKind = 'orbit', steps = 3} = {}) {
  return {
    domainId,
    stones: [{id: 'tiger', phase}],
    sites: [{id: 'tiger', available, preparationKind, prepared, steps}],
  };
}

test('the tiger belly cue requires the fresh town snapshot and three certified laps', () => {
  assert.equal(resolveMirrorTigerCue(undefined, true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 3, {domainId:'summit'}), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 0), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 2), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 3), false), 'loosened');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 3), true), 'loosened');
});

test('unavailable or non-orbit sites, missing tiger, and mismatched lap requirements do not cue', () => {
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 3, {available:false}), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 3, {preparationKind:'guide'}), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('origin', 2, {steps:2}), true), 'none');
  assert.equal(resolveMirrorTigerCue({...snapshot('origin', 3), stones:[{id:'rabbit', phase:'origin'}]}, true), 'none');
  assert.equal(resolveMirrorTigerCue({...snapshot('origin', 3), sites:[]}, true), 'none');
});

test('a carried or dropped tiger does not light its eyes; only a night inlay does', () => {
  assert.equal(resolveMirrorTigerCue(snapshot('held', 3), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('dropped', 3), true), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('ring', 0), false), 'none');
  assert.equal(resolveMirrorTigerCue(snapshot('ring', 0), true), 'ring-glow');
  assert.equal(resolveMirrorTigerCue({...snapshot('ring', 0), sites:[]}, true), 'ring-glow');
});
