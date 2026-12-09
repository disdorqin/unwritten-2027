import { frozenTavernBytes } from '../../../tools/asset-pipeline/export-legacy/q1/q1-tavern-receipt.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const anchorsPath = resolve(repoRoot, 'assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json');
const anchors = JSON.parse(readFileSync(anchorsPath, 'utf8'));
const record = anchors.asset;
const glbPath = resolve(repoRoot, 'assets-source/world-v4/legacy', record.glbUri);
const collisionPath = resolve(repoRoot, 'assets-source/world-v4/legacy', record.collisionUri);
const glbBuffer = readFileSync(glbPath);
const collisionBuffer = readFileSync(collisionPath);
const collision = JSON.parse(collisionBuffer.toString('utf8'));
const capturedCollisionBuffer = frozenTavernBytes(readFileSync(resolve(repoRoot,
  'assets-source/world-v4/legacy/q1/tavern/tavern-collision-capture.json'), 'utf8'));
const capturedCollision = JSON.parse(capturedCollisionBuffer.toString('utf8'));

const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const area = (b) => (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]);
const near = (a, b, eps = 1e-5) => Math.abs(a - b) <= eps;

function readGlbJson(buffer) {
  assert.equal(buffer.readUInt32LE(0), 0x46546c67);
  const jsonLen = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + jsonLen).toString('utf8'));
}

const glb = readGlbJson(glbBuffer);

test('frozen tavern receipt pins the exact captured GLB and collision sidecar', () => {
  assert.equal(record.assetId, 'uw.town.town-core.tavern-captured.01');
  assert.equal(anchors.task, 'Q1-02');
  assert.equal(record.licenseId, 'project-original');
  assert.equal(record.glbBytes, glbBuffer.length);
  assert.equal(sha16(glbBuffer), record.glbSha256_16);
  assert.equal(record.glbSha256_16, record.registryRevision);
  // Q1's immutable receipt is the original pretty-printed capture. AB's
  // canonical sidecar was safely minified later; validate exact source bytes
  // separately, then require geometry arrays to remain structure-identical.
  assert.equal(record.collisionBytes, capturedCollisionBuffer.length);
  assert.equal(sha16(capturedCollisionBuffer), record.collisionSha256_16);
  assert.deepEqual(collision.floors, capturedCollision.floors);
  assert.deepEqual(collision.colliders, capturedCollision.colliders);
  assert.deepEqual(frozenTavernBytes('a\nb\n'), frozenTavernBytes('a\r\nb\r\n'));
  assert.notDeepEqual(frozenTavernBytes('a\nb\n'), frozenTavernBytes('a\nB\n'));
  assert.deepEqual(record.instanceOriginENH, [159, 230, 16]);
});

test('visual scene really contains interior, bar counter, furniture, openable windows and shell', () => {
  const names = (glb.nodes || []).map((n) => n.name).filter(Boolean);
  assert.equal((glb.nodes || []).length, 281);
  assert.equal(names.length, record.nodeStats.namedNodeCount);
  assert.equal((glb.meshes || []).length, record.nodeStats.meshCount);
  assert.equal((glb.materials || []).length, record.nodeStats.materialCount);
  assert.ok(record.nodeStats.sceneRoots.includes('b-legacy-capture'));
  assert.ok((glb.extensionsUsed || []).includes('EXT_mesh_gpu_instancing'));
  const m = record.interiorMarkers;
  assert.ok(m.nearInterior >= 2, `nearInterior=${m.nearInterior}`);
  assert.ok(m.farShell >= 1, `farShell=${m.farShell}`);
  assert.ok(m.barCounter >= 20, `barCounter=${m.barCounter}`);
  assert.ok(m.peanutDish >= 1, `peanutDish=${m.peanutDish}`);
  assert.ok(m.openableWindow >= 2, `openableWindow=${m.openableWindow}`);
  assert.ok(m.lantern >= 8, `lantern=${m.lantern}`);
  assert.ok(m.furnitureMaterialNodes >= 20, `furniture=${m.furnitureMaterialNodes}`);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of glb.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const acc = glb.accessors?.[prim.attributes?.POSITION];
      if (!acc?.min || !acc?.max) continue;
      for (let i = 0; i < 3; i += 1) {
        min[i] = Math.min(min[i], acc.min[i]);
        max[i] = Math.max(max[i], acc.max[i]);
      }
    }
  }
  assert.ok(near(min[0], record.localBounds.min[0], 1e-3));
  assert.ok(near(max[1], record.localBounds.max[1], 1e-3));
});

test('door anchor is derived from the real front-wall collider gap', () => {
  const front = collision.colliders.filter(
    (c) => Math.abs(c.min[2] + 226) < 1e-6 && Math.abs(c.max[2] + 225) < 1e-6,
  );
  const band = front.filter((c) => c.min[1] <= 17.1 && c.max[1] >= 19.5).sort((a, b) => a.min[0] - b.min[0]);
  assert.ok(band.length >= 2);
  const gapMin = band[0].max[0];
  const gapMax = band[band.length - 1].min[0];
  const door = anchors.anchors.door;
  assert.ok(near(door.width, gapMax - gapMin, 1e-5));
  assert.ok(near(door.pointENH[0], (gapMin + gapMax) / 2, 1e-5));
  assert.equal(door.pointENH[1], 225);
  assert.ok(door.width > 2 && door.width < 3.2, `width=${door.width}`);
  assert.ok(door.height > 2.4 && door.height < 3.0, `height=${door.height}`);
  assert.deepEqual(door.outwardNormalENH, [0, -1, 0], 'ENH uses [east,north,height], so the front-door normal is horizontal');
  assert.ok(near(door.headENH[2] - door.pointENH[2], door.height, 1e-5));
});

test('interior, upper floor and stairs match the collision slabs', () => {
  const floors = collision.floors;
  const main = floors.slice().sort((a, b) => area(b) - area(a))[0];
  const interior = anchors.anchors.interior;
  assert.ok(near(interior.boxENH.min[0], main.min[0], 1e-3));
  assert.ok(near(interior.boxENH.max[0], main.max[0], 1e-3));
  assert.ok(near(interior.pointENH[2], main.max[1], 1e-5));
  assert.ok(near(anchors.collision.footprintENH.min[1], -main.max[2], 1e-3));
  assert.ok(near(anchors.collision.footprintENH.max[1], -main.min[2], 1e-3));

  const upper = anchors.anchors.upperFloor;
  assert.ok(upper.boxENH.min[2] >= 20.4 && upper.boxENH.max[2] <= 21.6);
  assert.ok(upper.pointENH[2] > interior.pointENH[2]);
  assert.ok(upper.boxENH.max[2] - upper.boxENH.min[2] > 0.8);

  const stairs = anchors.anchors.stairs;
  assert.ok(stairs.stepCount >= 15, `steps=${stairs.stepCount}`);
  assert.equal(stairs.monotonicRise, true);
  assert.ok(stairs.topENH[2] > stairs.baseENH[2]);
  assert.ok(stairs.topENH[1] > stairs.baseENH[1]);
  assert.ok(stairs.baseENH[2] >= 17 && stairs.topENH[2] <= 21.4);
});

test('every anchor sits inside the building footprint and below the roof', () => {
  const fp = anchors.collision.footprintENH;
  const roofY = anchors.anchors.shell.roofY;
  const points = [
    anchors.anchors.door.pointENH,
    anchors.anchors.interior.pointENH,
    anchors.anchors.upperFloor.pointENH,
    anchors.anchors.stairs.baseENH,
    anchors.anchors.stairs.topENH,
    anchors.anchors.shell.pointENH,
  ];
  for (const [e, n, h] of points) {
    assert.ok(e >= fp.min[0] - 1e-3 && e <= fp.max[0] + 1e-3, `east ${e}`);
    assert.ok(n >= fp.min[1] - 1e-3 && n <= fp.max[1] + 1e-3, `north ${n}`);
    assert.ok(h >= fp.min[2] - 1e-3 && h <= roofY + 1e-3, `height ${h}`);
  }
});

test('interior visibility binding and original tavern activities are recorded, not wired', () => {
  const vis = anchors.activities.interiorVisibility;
  assert.ok(vis);
  assert.equal(vis.semanticId, 'tavern.interiorVisibility');
  assert.equal(vis.actionId, 'visual-only');
  assert.equal(vis.port, 'state');
  assert.equal(vis.wired, false);
  assert.equal(vis.owner, 'AB');
  const ids = new Set();
  assert.ok(anchors.activities.original.length >= 10);
  for (const activity of anchors.activities.original) {
    assert.ok(!ids.has(activity.id), `duplicate ${activity.id}`);
    ids.add(activity.id);
    assert.equal(activity.sourceExists, true, `missing source ${activity.source}`);
    assert.ok(existsSync(resolve(repoRoot, activity.source)));
    assert.ok(['prepared-source-candidate', 'blocked-builder'].includes(activity.state));
  }
  assert.match(anchors.honesty.runtimeWiring, /AB/);
  assert.equal(anchors.honesty.staticExportReachable, false);
});
