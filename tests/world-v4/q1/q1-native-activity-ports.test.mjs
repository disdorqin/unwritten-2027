import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { tsImport } from 'tsx/esm/api';

const { getQ1Activity, prepareQ1ActivityIntent: prepare, prepareQ1FormalActivityIntent: formal } = await tsImport(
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
    { semanticId: 'zodiac.stone.pickup', stone: 'goat', revision: 0 },
    { semanticId: 'zodiac.stone.deposit', stone: 'goat', revision: 0 },
    { semanticId: 'zodiac.stone.pickup', operation: 'handoff', stone: 'goat', revision: 0 },
    { semanticId: 'zodiac.stone.deposit', operation: 'prepare', stone: 'tiger', revision: 0 },
    { semanticId: 'zodiac.stone.deposit', operation: 'handoff', stone: 'tiger', revision: 0 },
    { semanticId: 'zodiac.stone.deposit', operation: 'handoff', stone: 'goat', revision: 1 },
    { semanticId: 'weiyang.elevator.call', operation: 'exit' },
    { semanticId: 'weiyang.elevator.ride', operation: 'exit', target: 'lower' },
    { semanticId: 'weiyang.elevator.ride', operation: 'call', target: 'lower' },
    { semanticId: 'world.domainTransfer', target: '' },
  ];
  for (const selection of invalid) assert.equal(prepare(selection), null);
});

test('original preparation, story handoff and elevator exit remain separate native operations', () => {
  for (const stone of ['mouse', 'pig', 'tiger']) {
    const intent = prepare({ semanticId: 'zodiac.stone.pickup', operation: 'prepare', stone, revision: 2 });
    assert.deepEqual(intent, { port: 'presence.zodiacStars.send', args: [{ action: 'prepare', id: stone, revision: 2 }] });
  }
  assert.deepEqual(prepare({ semanticId: 'zodiac.stone.deposit', operation: 'handoff', stone: 'goat', revision: 0 }),
    { port: 'presence.zodiacStars.send', args: [{ action: 'handoff', id: 'goat', revision: 0 }] });
  assert.deepEqual(prepare({ semanticId: 'weiyang.elevator.ride', operation: 'exit' }),
    { port: 'presence.goalBElevator.request', args: [{ action: 'exit' }] });
  assert.deepEqual(getQ1Activity('weiyang.elevator.ride').nativeOperations, ['ride', 'exit']);
});

test('the formal Zodiac adapter preserves D native payloads without converting other ports', () => {
  for (const [semanticId, operation, stone] of [
    ['zodiac.stone.pickup', 'prepare', 'mouse'],
    ['zodiac.stone.pickup', 'pickup', 'tiger'],
    ['zodiac.stone.deposit', 'deposit', 'pig'],
    ['zodiac.stone.deposit', 'handoff', 'goat'],
  ]) {
    const selection = Object.freeze({ semanticId, operation, stone, revision: 0 });
    const intent = formal(selection);
    assert.deepEqual(intent, { port: ledger.formalConsumer.port, args: [{ action: operation, id: stone, revision: 0 }] });
    assert.equal(intent.port, getQ1Activity(semanticId).formalPort);
    assert.ok(getQ1Activity(semanticId).nativeOperations.includes(operation));
  }
  assert.equal(formal({ semanticId: 'weiyang.elevator.ride', target: 'upper' }), null);
  assert.equal(formal({ semanticId: 'zodiac.stone.pickup', operation: 'prepare', stone: 'goat', revision: 0 }), null);
  assert.equal(formal({ semanticId: 'zodiac.stone.deposit', operation: 'handoff', stone: 'goat', revision: 2 }), null);
});

// Exercise the actual pinned consumer, even before its branch is merged into Q1.
// Only read Git objects; transpilation and dependency imports stay entirely in memory.
async function pinnedDConsumer() {
  const { revision, sources } = ledger.formalConsumer;
  const fixedSource = path => execFileSync('git', ['show', `${revision}:${path}`], {
    cwd: fileURLToPath(root), encoding: 'utf8', windowsHide: true,
  });
  const bodies = new Map();
  for (const source of sources) {
    const body = fixedSource(source.path);
    const blob = createHash('sha1').update('blob ' + Buffer.byteLength(body) + '\0').update(body).digest('hex');
    assert.equal(blob, source.blob, 'fixed D consumer blob: ' + source.path);
    bodies.set(source.path, body);
  }
  const toModule = body => {
    const result = ts.transpileModule(body, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      reportDiagnostics: true,
    });
    assert.deepEqual(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error), []);
    return 'data:text/javascript;base64,' + Buffer.from(result.outputText).toString('base64');
  };
  const replaceImport = (body, specifier, url) => {
    assert.ok(body.includes("'" + specifier + "'"), 'pinned dependency ' + specifier);
    return body.replace("'" + specifier + "'", JSON.stringify(url));
  };
  const ice = toModule(fixedSource('src/shared/ice-treasure.ts'));
  const stones = toModule(replaceImport(fixedSource('src/shared/zodiac-star-stones.ts'), './ice-treasure.js', ice));
  const bridge = bodies.get('src/client/engine/network/zodiac-activity-bridge.ts');
  return import(toModule(replaceImport(bridge, '../../../shared/zodiac-star-stones', stones)));
}

test('pinned D consumer blobs and real source leases accept Q1 preparation and refuse unavailable offers', async () => {
  const { createZodiacActivityBridge, findZodiacAction } = await pinnedDConsumer();
  let now = 100;
  const bridge = createZodiacActivityBridge(() => now);
  bridge.join('town', 2);
  const stand = { layer: 'town', east: 5, north: 5, height: 1 };
  const prepareStand = { ...stand, east: 8 };
  for (const [id, kind] of [['mouse', 'guide'], ['pig', 'overnight'], ['tiger', 'orbit']]) {
    const packet = {
      domainId: 'town', domainRevision: 2, ringCount: 0, ring: stand, carried: [],
      stones: [{ id, revision: 3, phase: 'origin', origin: { area: 'town', east: 5, north: 5, height: 1 } }],
      sites: [{ id, stand, origin: stand, verb: 'prepare', steps: 3, prepared: 0, available: true,
        reach: 1, preparationKind: kind, ...(kind === 'orbit' ? {} : { prepareStand }), resting: false, canRest: true }],
    };
    const feet = kind === 'orbit' ? stand : prepareStand;
    assert.equal(bridge.receive(packet), true);
    const view = bridge.read();
    const offer = findZodiacAction(view, feet, (_point, stone, lease) => stone === id && lease === 'prepare-site', 1000);
    assert.ok(offer, kind);
    const intent = formal({ semanticId: 'zodiac.stone.pickup', operation: 'prepare', stone: id, revision: 3 }).args[0];
    assert.deepEqual(intent, offer.intent);
    assert.equal(bridge.permits(intent), true);
    assert.equal(findZodiacAction(view, feet, () => false, 1000), undefined, 'missing mounted source lease');
    assert.equal(findZodiacAction(view, feet, (_point, _id, lease) => lease === 'site', 1000), undefined,
      'ordinary pickup lease cannot authorize specialized preparation');
    if (kind !== 'orbit') {
      assert.equal(findZodiacAction(view, stand, () => true, 1000), undefined, 'guide/rest uses its distinct prepareStand');
    }
    packet.sites[0].resting = true;
    assert.equal(bridge.receive(packet), true);
    assert.equal(findZodiacAction(bridge.read(), feet, () => true, 1000), undefined, 'resting preparation must not restart');
    assert.equal(bridge.permits(intent), false);
    packet.sites[0].resting = false;
    if (kind === 'overnight') {
      packet.sites[0].canRest = false;
      assert.equal(bridge.receive(packet), true);
      assert.equal(findZodiacAction(bridge.read(), feet, () => true, 1000), undefined, 'overnight requires canRest');
      assert.equal(bridge.permits(intent), false);
      packet.sites[0].canRest = true;
    }
    assert.equal(bridge.receive(packet), true);
    now += 3501;
    assert.equal(bridge.read(), undefined, 'snapshot lease expired');
    assert.equal(bridge.permits(intent), false);
  }
});

test('pinned D story requires witness and story lease, never a ring lease or stale Q1 handoff', async () => {
  const { createZodiacActivityBridge, findZodiacAction } = await pinnedDConsumer();
  let now = 100;
  const bridge = createZodiacActivityBridge(() => now);
  bridge.join('town', 2);
  const point = { layer: 'town', east: 5, north: 5, height: 1 };
  const packet = { domainId: 'town', domainRevision: 2, ringCount: 11, ring: point,
    stones: [], sites: [], carried: [], goatRevealed: true, firstKeyLit: false,
    story: { phase: 'witness', point, yaw: 0, speed: 0, canHandoff: true } };
  assert.equal(bridge.receive(packet), true);
  const offer = findZodiacAction(bridge.read(), point, (_point, id, lease) => id === 'goat' && lease === 'story', 1000);
  assert.ok(offer);
  const intent = formal({ semanticId: 'zodiac.stone.deposit', operation: 'handoff', stone: 'goat', revision: 0 }).args[0];
  assert.deepEqual(intent, offer.intent);
  assert.equal(bridge.permits(intent), true);
  assert.equal(findZodiacAction(bridge.read(), point, () => false, 1000), undefined, 'missing story source');
  assert.equal(findZodiacAction(bridge.read(), point, (_point, _id, lease) => lease === 'ring', 1000), undefined,
    'a mounted ring cannot substitute for the witnessed story source');
  packet.story.phase = 'approach';
  packet.story.canHandoff = false;
  assert.equal(bridge.receive(packet), true);
  assert.equal(findZodiacAction(bridge.read(), point, () => true, 1000), undefined, 'story has not reached witness');
  assert.equal(bridge.permits(intent), false);
  packet.story.phase = 'witness';
  packet.story.canHandoff = true;
  assert.equal(bridge.receive(packet), true);
  now += 3501;
  assert.equal(bridge.permits(intent), false, 'expired witness');
  bridge.join('mountain', 3);
  assert.equal(bridge.permits(intent), false, 'domain change invalidates old handoff');
  assert.equal(bridge.receive(packet), false, 'old domain/revision cannot renew the offer');
});
