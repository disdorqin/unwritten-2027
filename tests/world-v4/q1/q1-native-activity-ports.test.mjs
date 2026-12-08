import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const { getQ1Activity, prepareQ1ActivityIntent: prepare } = await tsImport(
  '../../../src/client/world-v4/legacy/q1/activity-adapter.ts', import.meta.url);
const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const json = path => JSON.parse(read(path));
const ledger = json('assets-source/world-v4/legacy/q1/activities/q1-native-activity-ports.json');
const legacy = json('assets-source/world-v4/legacy/runtime/b-activity-port-map.json');

test('all 15 original activities are bound to unique code evidence in the fixed source tree', () => {
  assert.equal(ledger.mountAllowed, false);
  assert.equal(ledger.candidateOnly, true);
  assert.deepEqual(ledger.bindings.map(b => b.semanticId).sort(), legacy.bindings.map(b => b.semanticId).sort());
  const contents = new Map();
  for (const [key, source] of Object.entries(ledger.sources)) {
    const body = read(source.path).replaceAll('\r\n', '\n');
    const blob = createHash('sha1').update('blob ' + Buffer.byteLength(body) + '\0').update(body).digest('hex');
    assert.equal(blob, source.blob, source.path);
    contents.set(key, body.split('\n'));
  }
  for (const row of ledger.bindings) {
    assert.deepEqual(getQ1Activity(row.semanticId), row);
    for (const role of ['guard', 'anchor', 'state', 'closed']) assert.ok(row[role], row.semanticId + ' ' + role);
    for (const [key, needles] of Object.entries(row.evidence)) {
      for (const text of needles) {
        assert.equal(contents.get(key).filter(line => line.includes(text)).length, 1, row.semanticId + ' ' + text);
      }
    }
  }
  assert.equal(getQ1Activity('launch'), undefined);
});

test('the two real return docks, first shaft, mirror anchors and tavern reference resolve in their own coordinate frames', () => {
  const resolveAnchors = id => getQ1Activity(id).anchorData.map(ref => {
    const data = json(ref.file);
    if (ref.pointer) {
      return ref.pointer.slice(1).split('/').reduce((node, field) =>
        node[field.replaceAll('~1', '/').replaceAll('~0', '~')], data);
    }
    const [asset] = data.assets.filter(asset => asset.assetId === ref.assetId);
    return asset.anchors.find(anchor => anchor.id === ref.anchorId).position;
  });
  const docks = resolveAnchors('underground.returnShaft.depart');
  assert.deepEqual(docks.map(d => d.domainId), ['west', 'underground/mine']);
  for (const d of docks) assert.ok(Math.abs(d.height - d.supportHeight) < 1e-6);
  assert.equal(resolveAnchors('underground.firstShaft.depart').length, 2);
  assert.deepEqual(resolveAnchors('mirror.lake.rotatingDisplay'), [[50, 207, 11.57]]);
  assert.deepEqual(resolveAnchors('mirror.lake.tigerStoneFootpoint'), [[50, 204.35, 11.2]]);
  assert.deepEqual(resolveAnchors('tavern.interiorVisibility'), [[159, 225, 16.9]]);
});

test('12 reviewed selections map to native owner arguments without dispatch or client landing', () => {
  const point = { east: 7, north: 12, height: 5 };
  const cases = [
    ['cable.front.ride', { action: 'board-1', domain: 'mountain', foot: point }, ['board-1', point]],
    ['underground.returnShaft.depart', { revision: 0 }, [{ action: 'return-shaft', operation: 'depart', expectedRevision: 0 }]],
    ['underground.interlayer.depart', { target: 'underground/mine-2' }, [{ action: 'lift', operation: 'depart', targetDomain: 'underground/mine-2' }]],
    ['underground.firstShaft.depart', { revision: 2 }, [{ action: 'first-shaft', operation: 'depart', expectedRevision: 2 }]],
    ['weiyang.elevator.ride', { target: 'upper' }, [{ action: 'ride', target: 'upper' }]],
    ['weiyang.elevator.call', { target: 'lower' }, [{ action: 'call', target: 'lower' }]],
    ['goalB.flight.launch', {}, [{ action: 'launch' }]],
    ['goalB.flight.ignite', {}, [{ action: 'ignite' }]],
    ['goalB.skyWing.launch', {}, [{ action: 'launch' }]],
    ['world.domainTransfer', { target: 'sky' }, ['sky']],
    ['zodiac.stone.pickup', { stone: 'tiger', revision: 7 }, [{ action: 'pickup', id: 'tiger', revision: 7 }]],
    ['zodiac.stone.deposit', { stone: 'tiger', revision: 8 }, [{ action: 'deposit', id: 'tiger', revision: 8 }]],
  ];
  for (const [semanticId, fields, args] of cases) {
    assert.deepEqual(prepare({ semanticId, ...fields, landing: [0, 0, 0] }),
      { port: getQ1Activity(semanticId).nativePort, args });
  }
});

test('visuals cannot generate gameplay intents; incomplete and cross-line selections are rejected', () => {
  const visuals = ledger.bindings.filter(b => b.nativePort === null);
  assert.equal(visuals.length, 3);
  for (const { semanticId } of visuals) assert.equal(prepare({ semanticId }), null);
  const invalid = [
    { semanticId: 'underground.returnShaft.depart', revision: -1 },
    { semanticId: 'underground.interlayer.depart', target: 'sky' },
    { semanticId: 'weiyang.elevator.ride', target: 'summit' },
    { semanticId: 'cable.front.ride', action: 'exit', domain: 'summit', foot: {east:1, north:2, height:3} },
    { semanticId: 'cable.front.ride', action: 'board-0', domain: 'town', foot: {east:1, north:2, height:NaN} },
    { semanticId: 'zodiac.stone.pickup', stone: 'unknown', revision: 2 },
    { semanticId: 'zodiac.stone.deposit', stone: 'tiger', revision: 2.5 },
    { semanticId: 'world.domainTransfer', target: '' },
  ];
  for (const selection of invalid) assert.equal(prepare(selection), null);
});
