import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateDecodedAdmission, decodedContainerMountWeight, type DecodedContainerFootprint } from '../../src/client/engine/assets/decoded-residency';

test('decoded admission reserves finite headroom for opaque decoder resources', () => {
  const estimate = estimateDecodedAdmission({ gpuEstimatedBytes: 20, retainedBufferBytes: 40 }, [100, 50]);
  assert.deepEqual(estimate, { gpuEstimatedBytes: 620, retainedBufferBytes: 640, conservativeUnknownBytes: 600 });
  assert.throws(() => estimateDecodedAdmission({ gpuEstimatedBytes: 0, retainedBufferBytes: 0 }, [1], 0.5), /decoded expansion/);
  assert.throws(() => estimateDecodedAdmission({ gpuEstimatedBytes: 0, retainedBufferBytes: 0 }, [-1]), /incomplete encoded bytes/);
});

test('scene mount work is weighted by known GPU bytes and opaque source reserve', () => {
  const footprint = {
    complete: false,
    buffers: new Set([{ numBytes: 128 }]),
    textures: new Set([{ gpuSize: 64 }]),
  } as unknown as DecodedContainerFootprint;
  assert.equal(decodedContainerMountWeight(footprint, 100), 592);
  assert.equal(decodedContainerMountWeight({ ...footprint, complete: true }, 100), 192);
});
