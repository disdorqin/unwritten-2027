import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const doc = JSON.parse(read('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'));

test('the tour-rail package reproduces from the original builder', () => {
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/asset-pipeline/export-legacy/q1/q1-tour-rail.mjs'], { cwd: new URL('../../../', import.meta.url) });
  assert.equal(doc.candidateOnly, true);
  assert.equal(doc.mountAllowed, false);
  assert.equal(doc.authority, 'none');
  assert.equal(doc.route.points, 1218);
  assert.ok(Math.abs(doc.route.length - 2069.43) < .05);
  assert.ok(doc.route.maxGrade <= .23);
  assert.equal(doc.stops.length, 11);
  assert.deepEqual(doc.stops.map((stop) => stop.id), [
    'coaster-station', 'railway-station', 'north-ridge-station', 'forest-station',
    'mirror-lake-station', 'market', 'plaza', 'memorial', 'lake-station', 'ice-castle', 'hot-spring',
  ]);
  assert.deepEqual(doc.boarding, { east: 473.5, north: 224, ground: 19.18 });
  assert.ok(doc.timing.cycleSeconds > 300 && doc.timing.dwellSeconds === 12);
});

test('every stop sits on the sampled route and the asset/ collision bytes are exact', () => {
  for (const stop of doc.stops) {
    let nearest = Infinity;
    for (const point of doc.route.samples) nearest = Math.min(nearest, Math.hypot(point.east - stop.east, point.north - stop.north));
    assert.ok(nearest <= stop.halfLength + 1, `${stop.id} is ${nearest} m from the route`);
  }
  const glb = read(doc.asset.glb.source);
  const collision = read(doc.asset.collision.source);
  assert.equal(doc.asset.glb.bytes, glb.length);
  assert.equal(doc.asset.glb.sha256, createHash('sha256').update(glb).digest('hex'));
  assert.equal(doc.asset.collision.bytes, collision.length);
  assert.equal(doc.asset.collision.sha256, createHash('sha256').update(collision).digest('hex'));
  assert.deepEqual(read(doc.asset.glb.public), glb, 'public GLB mirror drifted');
  assert.deepEqual(read(doc.asset.collision.public), collision, 'public collision mirror drifted');
  assert.ok(doc.asset.collision.floors > 100);
  assert.ok(doc.asset.collision.colliders > 1000);
  assert.match(doc.runtimeContract, /Q2 mounts the asset/);
  assert.match(doc.runtimeContract, /sole motion authority/);
});
