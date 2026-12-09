/**
 * The server's support authority must agree with the client's SupportIndex on the same data.
 * If they disagree, one of two bad things happens: a player standing on real ground is refused,
 * or a player inside a wall is accepted. These tests pin the agreement and the four outcomes the
 * order names: real standing accepted, wall / out-of-bounds / no-ground refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { SupportIndex } from '../../src/client/engine/physics/support';
import { createSupportAuthority, type BlockerFixture, type SupportFixture } from '../../src/shared/world-v4/support-authority';

const frontRidgeSlab: SupportFixture = {
  id: 'front-ridge/slab-01', canonicalId: 'uw.front-ridge.slab-01',
  footprint: { west: 500, east: 560, south: 340, north: 380 },
  topH: 26, bottomH: 25.4, walkable: true, domainId: 'mountain', chunkId: 'front-r2/slab-01',
};

const terraceL: SupportFixture = {
  id: 'front-ridge/terrace-l', canonicalId: 'uw.front-ridge.terrace-l',
  footprint: { west: 560, east: 600, south: 340, north: 380 },
  topH: 27, bottomH: 26.4, walkable: true, domainId: 'mountain',
  // An L shape: the north-east quarter of the AABB is not actually floor.
  polygon: [[560, 340], [600, 340], [600, 360], [580, 360], [580, 380], [560, 380]],
};

const wall: BlockerFixture = {
  id: 'front-ridge/retaining-wall', footprint: { west: 530, east: 532, south: 350, north: 370 },
  bottomH: 25.4, topH: 29, domainId: 'mountain',
};

const fixtures = [frontRidgeSlab, terraceL];
const blockers = [wall];

function clientIndex(): SupportIndex {
  const index = new SupportIndex();
  for (const f of fixtures) {
    index.insert({ id: f.id, canonicalId: f.canonicalId, footprint: f.footprint,
      topH: f.topH, bottomH: f.bottomH, walkable: f.walkable,
      ...(f.polygon ? { polygon: f.polygon } : {}),
      domainId: f.domainId, chunkId: f.chunkId });
  }
  for (const b of blockers) {
    index.insert({ id: b.id, canonicalId: b.id, footprint: b.footprint,
      topH: b.topH, bottomH: b.bottomH, walkable: false,
      ...(b.domainId ? { domainId: b.domainId } : {}) });
  }
  return index;
}

test('a real standing position is accepted by both the server port and the client index', () => {
  const client = clientIndex();
  const server = createSupportAuthority(fixtures, blockers);
  const at = { east: 520, north: 355, heightH: 26.05, maxDrop: 0.5, domainId: 'mountain' };
  const c = client.query(at);
  const s = server.resolveFoot({ east: at.east, north: at.north, standH: at.heightH, maxDrop: at.maxDrop, domainId: 'mountain' });
  assert.ok(c, 'client must find the slab');
  assert.ok(s, 'server must find the slab');
  assert.equal(s!.canonicalId, c!.canonicalId, 'both resolve the same surface');
  assert.ok(Math.abs(s!.topH - c!.topH) < 1e-9);
});

test('standing inside a wall is refused by both', () => {
  const client = clientIndex();
  const server = createSupportAuthority(fixtures, blockers);
  const at = { east: 531, north: 360, heightH: 26.05, radius: 0.38 };
  assert.equal(client.bodyBlocked({ ...at, standH: 26.04, supportHeight: 26 }), true, 'client blocks it');
  assert.equal(server.bodyBlocked({ east: at.east, north: at.north, radius: at.radius, standH: 26.04 }), true, 'server blocks it');
});

test('standing just outside the wall is allowed by both', () => {
  const client = clientIndex();
  const server = createSupportAuthority(fixtures, blockers);
  // 0.8 m east of the wall face, radius 0.38 -> clear.
  assert.equal(client.bodyBlocked({ east: 532.8, north: 360, radius: 0.38, standH: 26.04, supportHeight: 26 }), false);
  assert.equal(server.bodyBlocked({ east: 532.8, north: 360, radius: 0.38, standH: 26.04 }), false);
});

test('a position beyond the platform edge has no ground on either side', () => {
  const client = clientIndex();
  const server = createSupportAuthority(fixtures, blockers);
  const at = { east: 610, north: 355, heightH: 26.05, maxDrop: 0.5, domainId: 'mountain' };
  assert.equal(client.query(at), null, 'client finds nothing');
  assert.equal(server.resolveFoot({ east: at.east, north: at.north, standH: at.heightH, maxDrop: at.maxDrop, domainId: 'mountain' }), null, 'server finds nothing');
});

test('an L-shaped terrace rejects the corner the AABB would accept, on both sides', () => {
  const client = clientIndex();
  const server = createSupportAuthority(fixtures, blockers);
  // (590, 370) is inside the AABB but outside the polygon.
  const at = { east: 590, north: 370, heightH: 27.05, maxDrop: 0.5, domainId: 'mountain' };
  assert.equal(client.query(at), null, 'client honours the polygon');
  assert.equal(server.resolveFoot({ east: at.east, north: at.north, standH: at.heightH, maxDrop: at.maxDrop, domainId: 'mountain' }), null, 'server honours the polygon');
  // (570, 375) is inside the polygon.
  assert.ok(client.query({ ...at, east: 570, north: 375 }));
  assert.ok(server.resolveFoot({ east: 570, north: 375, standH: 27.05, maxDrop: 0.5, domainId: 'mountain' }));
});

test('a surface above the stand height is not a support', () => {
  const server = createSupportAuthority(fixtures, blockers);
  // Standing under the terrace at 26.5 must not be lifted onto its 27 top.
  assert.equal(server.resolveFoot({ east: 570, north: 375, standH: 26.5, maxDrop: 0.5, domainId: 'mountain' }), null);
  // Same point, standing at 27.0, is supported.
  assert.ok(server.resolveFoot({ east: 570, north: 375, standH: 27.0, maxDrop: 0.5, domainId: 'mountain' }));
});

test('a falling body farther than maxDrop below the surface is refused', () => {
  const server = createSupportAuthority(fixtures, blockers);
  assert.equal(server.resolveFoot({ east: 520, north: 355, standH: 24.0, maxDrop: 0.5 }), null, 'too far below');
  assert.ok(server.resolveFoot({ east: 520, north: 355, standH: 26.0, maxDrop: 4.43 }), 'within the walk-off allowance');
});

test('a domain mismatch cannot borrow another domain floor', () => {
  const server = createSupportAuthority(fixtures, blockers);
  assert.equal(server.resolveFoot({ east: 520, north: 355, standH: 26.05, maxDrop: 0.5, domainId: 'town' }), null);
  assert.ok(server.resolveFoot({ east: 520, north: 355, standH: 26.05, maxDrop: 0.5, domainId: 'mountain' }));
});

test('the port rejects malformed input instead of guessing', () => {
  const server = createSupportAuthority(fixtures, blockers);
  assert.throws(() => server.resolveFoot({ east: Number.NaN, north: 355, standH: 26, maxDrop: 0.5 }), /foot request/);
  assert.throws(() => server.resolveFoot({ east: 520, north: 355, standH: 26, maxDrop: -1 }), /foot request/);
  assert.throws(() => server.bodyBlocked({ east: 520, north: 355, radius: -1, standH: 26 }), /body request/);
  assert.throws(() => createSupportAuthority([{ ...frontRidgeSlab, topH: 20, bottomH: 25 }]), /fixture heights/);
  assert.throws(() => createSupportAuthority([frontRidgeSlab, frontRidgeSlab]), /duplicate fixture id/);
});

test('a stand high above the surface within maxDrop keeps the real drop', () => {
  const server = createSupportAuthority(fixtures, blockers);
  const r = server.resolveFoot({ east: 520, north: 355, standH: 28.5, maxDrop: 4.43 });
  assert.ok(r);
  assert.ok(Math.abs(r!.drop - 2.5) < 1e-9, 'drop is reported, not flattened to zero');
});
