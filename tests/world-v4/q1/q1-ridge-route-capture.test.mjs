import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const receipt = JSON.parse(readFileSync(new URL('../../../assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json', import.meta.url), 'utf8'));

test('ridge candidate pins real closed-host source revisions and actual route denominator', () => {
  for (const [path, blob] of Object.entries(receipt.sources)) {
    assert.equal(execFileSync('git', ['hash-object', path], {cwd: root, encoding: 'utf8'}).trim(), blob);
  }
  assert.equal(receipt.mountAllowed, false);
  assert.equal(receipt.roads.length, 3);
  assert.equal(receipt.roads.reduce((n, road) => n + road.sampleCount, 0), 6196);
  for (const road of receipt.roads) {
    assert.deepEqual(road.directionChecks, ['forward', 'return']);
    assert(road.points.length > 1);
    assert(road.points.every(p => [p.east, p.north, p.height, p.distance].every(Number.isFinite)));
  }
});

test('road return signs and closed cable/seam remain explicit in the migration data', () => {
  assert.deepEqual(receipt.state, {stationReady:true,serviceExit:true,transportReady:false,
    rearConnected:false,cloudPhysicalReady:true,cloudDomainReady:false});
  assert(receipt.roads.some(road => road.terminal?.title === '后坡施工终点'));
  assert(receipt.roads.some(road => road.terminal?.title === '中山施工终点'));
  assert.equal(receipt.frontRoadHandoffs.find(road => road.id === 'rear-connector').installed, false);
  assert(receipt.cloudPaths.every(path => path.points.length > 1));
  assert.equal(receipt.entrance.length, 21);
  assert.deepEqual(receipt.barrier, {east:526,north:356.9,height:26});
});
