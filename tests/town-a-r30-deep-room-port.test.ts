import test from 'node:test';
import assert from 'node:assert/strict';
import { createTownAR30DeepRoomPort } from '../tools/voxel-tavern/town-blockout/town-a-r30-deep-room-port.ts';
import { r30DeepFrames, r30DeepRoomProposals, r30DepthLinks } from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
import { r30DeepDomains, r30LinkDomain, r30LinkRoom } from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-assembly.ts';

test('A deep-room port accepts only the existing pinned frames, rooms, and transit links', () => {
  const port = createTownAR30DeepRoomPort();
  for (const layer of ['minus165', 'minus190'] as const) {
    assert.equal(port.acceptsFrame(layer, r30DeepFrames[layer]), true);
    assert.equal(port.acceptsRoom(r30DeepDomains[layer], r30DeepRoomProposals[layer]), true);
    assert.equal(port.acceptsRoom(r30DeepDomains[layer], {
      ...r30DeepRoomProposals[layer], bounds: { ...r30DeepRoomProposals[layer].bounds, width: r30DeepRoomProposals[layer].bounds.width + 1 },
    }), false);
    assert.equal(port.acceptsFrame(layer, { ...r30DeepFrames[layer], yaw: r30DeepFrames[layer].yaw + .01 }), false);
  }
  for (const link of r30DepthLinks) {
    assert.equal(port.acceptsRoom(r30LinkDomain(link), r30LinkRoom(link)), true);
    assert.equal(port.acceptsLink(link), true);
    assert.equal(port.acceptsLink({ ...link, grade: link.grade + .01 }), false);
  }
  assert.equal(port.acceptsRoom('underground/client-invented-room', r30DeepRoomProposals.minus165), false);
});
