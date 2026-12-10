import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SupportIndex } from '../../src/client/engine/physics/support';
import { SupportResourceRegistry } from '../../src/client/engine/physics/support-resource-registry';

// Read-only acceptance fixture: D's stable fixed SHA 71715cad2. The test
// verifies its exact inputs but leaves candidateOnly/mountAllowed unchanged.
const D_SPACE = fileURLToPath(new URL('../../assets-source/world-v4/space', import.meta.url));
const D_REVIEW = fileURLToPath(new URL('../../assets-source/world-v4/review-d6-pre', import.meta.url));
const read = (path: string) => readFileSync(path);
const json = (path: string) => JSON.parse(read(path).toString('utf8')) as Record<string, any>;
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const frozenTextSha = (bytes: Buffer) => sha256(Buffer.from(bytes.toString('utf8').replace(/\r?\n/g,'\r\n')));

test('D fixed R6 BSP cell intake leases exact shared source S and releases all placements', () => {
  const collisionBytes = read(`${D_SPACE}/usstremor-v1/collision.json`);
  const cellsBytes = read(`${D_SPACE}/usstremor-v1/spatial-v1/support-cells.json`);
  const sidecarBytes = read(`${D_SPACE}/weiyang-tremor-r2/cell--1--1--1.support.json`);
  const receipt = json(`${D_REVIEW}/r6-provider-bsp-0-20.json`);
  assert.equal(frozenTextSha(collisionBytes), '9973335eb7927c2e2fc3e29a07c5038544641716d050a844db942f503c5d49b7');
  assert.equal(frozenTextSha(sidecarBytes), '9a12e35c379da06367f1db837d9c28a09f2340d6d5485a0c34dbf930ea6a5983');
  assert.equal(receipt.candidateOnly, true);
  assert.equal(receipt.mountAllowed, false);

  const collision = JSON.parse(collisionBytes.toString('utf8'));
  const cells = JSON.parse(cellsBytes.toString('utf8'));
  const sidecar = JSON.parse(sidecarBytes.toString('utf8'));
  const support = new SupportIndex();
  const resources = new SupportResourceRegistry(support, async () => { throw new Error('S-only provider must not fetch GLB'); });
  const leases = sidecar.supportCells.map((cell: [number, number, number]) => resources.acquireSourceBspCell({
    assetId: 'uw.space.weiyang-tremor-r2.cell--1--1--1', revision: '90afc5ecb3c1e91d',
    uri: '/models/world-v4/space/usstremor-v1/cell--1--1--1.glb', domainId: 'candidate-weiyang-tremor',
    chunkId: 'weiyang-tremor-r2--1--1--1', instanceId: 'cell--1--1--1', cell,
    assembly: { translationENH: [425, 320, 0], yawRadians: 0 },
  }, { collision, cells }));

  assert.equal(leases.length, 12);
  assert.equal(resources.activeLeaseCount, 12);
  assert.equal(support.query({ east: 390, north: 220, heightH: 0, maxDrop: 64, domainId: 'wrong-domain' }), null,
    'provider is closed outside its explicit domain');
  let exactSupportSamples = 0;
  for (let east = 362; east <= 424; east += 2) for (let north = 194; north <= 254; north += 2) {
    if (support.query({ east, north, heightH: 8, maxDrop: 48, domainId: 'candidate-weiyang-tremor' })) exactSupportSamples++;
  }
  assert.ok(exactSupportSamples > 0, 'fixed source cells must expose exact BSP-derived S through SupportIndex');
  assert.equal(resources.releaseDomain('candidate-weiyang-tremor'), 12);
  assert.equal(resources.activeLeaseCount, 0);
  assert.equal(support.query({ east: 390, north: 220, heightH: 0, maxDrop: 64, domainId: 'candidate-weiyang-tremor' }), null,
    'releasing the candidate domain removes every independent S lease');
});

test('D fixed source dynamic door uses closed authority by default and moves BSP blocker exactly', () => {
  const collisionBytes = read(`${D_SPACE}/usstremor-v1/collision.json`);
  const dynamic = json(`${D_SPACE}/usstremor-v1/spatial-v1/dynamic-geometry.json`);
  const source = dynamic.doors.find((door: any) => door.model === 1);
  assert.ok(source);
  const collision = JSON.parse(collisionBytes.toString('utf8'));
  const support = new SupportIndex();
  const resources = new SupportResourceRegistry(support, async () => { throw new Error('dynamic S-only provider must not fetch GLB'); });
  const door = resources.acquireSourceBspModel({
    assetId: 'uw.space.weiyang-tremor-r2.model-01', revision: '07d526db',
    uri: '/models/world-v4/space/usstremor-v1/model-01.glb', domainId: 'candidate-weiyang-tremor',
    chunkId: 'weiyang-tremor-r2-dynamic', instanceId: 'model-01', modelId: source.model,
    brushIds: source.brushIds, assembly: { translationENH: [425, 320, 0], yawRadians: 0 },
    closedOffsetENH: [0, 0, 0], openOffsetENH: source.openOffsetENH,
  }, { collision });
  const closed = source.closedPlacementENH;
  const foot = { east: 425 + closed[0], north: 320 + closed[1], radius: 0.1,
    standH: closed[2] - 1, bodyHeight: 1.8, domainId: 'candidate-weiyang-tremor' };
  assert.equal(support.bodyBlocked(foot), true, 'authored closed pose blocks the door opening');
  door.setMotionOffsetFromAuthority(source.openOffsetENH);
  assert.equal(support.bodyBlocked(foot), false, 'authoritative open offset clears the old pose');
  assert.equal(support.bodyBlocked({ ...foot, east: foot.east + source.openOffsetENH[0] }), true,
    'the exact BSP leaf blocker follows the authored open offset');
  assert.equal(resources.releaseDomain('candidate-weiyang-tremor'), 1);
  assert.equal(support.bodyBlocked({ ...foot, east: foot.east + source.openOffsetENH[0] }), false,
    'domain retirement releases the dynamic blocker');
});
