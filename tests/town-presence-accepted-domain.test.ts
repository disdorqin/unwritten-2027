import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createWorldDomainTransferClient } from '../tools/voxel-tavern/town-blockout/world-domain-transfer-client.js';

const sourceUrl = new URL('../tools/voxel-tavern/town-blockout/town-presence.ts', import.meta.url);

test('presence snapshots are written only after validated accepted transfer and release without erasing recovery revision', async () => {
  const source = await readFile(sourceUrl, 'utf8');
  const accept = source.slice(source.indexOf('acceptWorldDomainTransfer(reply:'), source.indexOf('onAcceptedWorldDomainSnapshotChange(handler:'));
  const disconnect = source.slice(source.indexOf('function disconnect(graceful: boolean)'), source.indexOf('function switchDomain('));
  assert.match(accept, /!haveId[\s\S]*reply\.revision <= domainRevision/);
  assert.match(accept, /local\.east = localLanding\.east;[\s\S]*local\.north = localLanding\.north;[\s\S]*local\.height = localLanding\.height;/,
    'canonical resolver coordinates must be converted to room-local movement/codec coordinates');
  assert.match(accept, /return Object\.freeze\(\{ \.\.\.localLanding, yaw: reply\.landing\.yaw \}\)/,
    'the viewer must receive the validated room-local landing');
  assert.match(accept, /acceptedDomainSnapshot = Object\.freeze\(\{ domainId: reply\.domain, revision: reply\.revision \}\)/);
  assert.match(accept, /try \{ onAcceptedDomainSnapshotChange\?\.\(acceptedDomainSnapshot\);/);
  assert.match(source, /acceptedWorldDomainSnapshot: \(\): AcceptedPresenceDomainSnapshot \| undefined => acceptedDomainSnapshot/);
  assert.match(disconnect, /onAcceptedDomainSnapshotChange\?\.\(undefined\)/);
  assert.doesNotMatch(disconnect, /acceptedDomainSnapshot\s*=/);
  assert.doesNotMatch(disconnect, /domainRevision\s*=\s*0/);
});

test('accepted-domain reconnect carries a rotating server resume ticket and rejects a mismatched restored domain', async () => {
  const source = await readFile(sourceUrl, 'utf8');
  assert.match(source, /body: JSON\.stringify\(\{ name: getName\(\), \...\(worldResumeToken \? \{ resumeToken: worldResumeToken \} : \{\}\)/,
    'poll join must carry the same server-issued resume ticket as websocket join');
  assert.match(source, /type: 'join', name: getName\(\), \...\(worldResumeToken \? \{ resumeToken: worldResumeToken \} : \{\}\)/,
    'websocket reconnect must send the opaque resume ticket');
  assert.match(source, /message\.worldDomain !== acceptedDomainSnapshot\.domainId \|\| message\.worldRevision !== acceptedDomainSnapshot\.revision/,
    'the client must fail closed if a reconnect would downgrade the accepted room');
  assert.match(source, /worldResumeToken = undefined;[\s\S]*domain = next;/,
    'an intentional domain switch must not carry a previous session ticket');
});

test('the ordinary viewer applies validated local landings rather than global terrain sample coordinates', async () => {
  const source = await readFile(new URL('../tools/voxel-tavern/town-blockout/viewer.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/const localLanding = .*presence\.acceptWorldDomainTransfer\(reply/g) ?? []).length, 4);
  assert.doesNotMatch(source, /x = reply\.landing\.east; n = reply\.landing\.north; ground = reply\.landing\.height;/);
  assert.match(source, /x = localLanding\.east; n = localLanding\.north; ground = localLanding\.height;/);
});

test('every cross-domain request releases desktop Pointer Lock before waiting on authority', async () => {
  const source = await readFile(new URL('../tools/voxel-tavern/town-blockout/viewer.ts', import.meta.url), 'utf8');
  for (const name of ['requestSkyDomain', 'requestWeiyangReturn', 'requestWeiyangExpedition', 'requestAlienReturn']) {
    const start = source.indexOf(`async function ${name}(`);
    assert.notEqual(start, -1, `${name} exists in the canonical viewer`);
    const next = source.indexOf('\nasync function ', start + 1);
    const body = source.slice(start, next < 0 ? undefined : next);
    assert.match(body, /desktopLook\.release\(\)[\s\S]*requestWorldDomainTransfer\(/,
      `${name} must release pointer lock before waiting for transfer acceptance`);
  }
});

test('central-domain pose sync stays in the registered local wire frame while server telemetry stays canonical', async () => {
  const source = await readFile(sourceUrl, 'utf8');
  const sendPose = source.slice(source.indexOf('function sendPose(dt: number)'), source.indexOf('function sendChat('));
  const snapshot = source.slice(source.indexOf('const valid = visitPresenceSnapshot'), source.indexOf('function connect()'));
  assert.match(sendPose, /if \(!registration \|\| !validLocalPresenceFoot\(registration, local\)\) return;[\s\S]*writePresencePose\(local, seq, outgoing\)/);
  assert.doesNotMatch(sendPose, /centralDomainTransfer\)[\s\S]*worldFootToPresenceLocal\(registration, local\)/);
  assert.match(snapshot, /centralDomainTransfer && registration\s*\?\s*\{ east: localEast, north: localNorth, height: localHeight \}/,
    'peers in one registered room must be rendered in the same room-local scene frame');
});

test('an unmatched transfer reply cannot produce an accepted result for the presence adapter', async () => {
  const sent: string[] = [];
  const client = createWorldDomainTransferClient(message => { sent.push(message); return true; }, {
    requestId: () => 'matched-request-001', timeoutMs: 1000,
  });
  const pending = client.request('alien-red-landing');
  const request = JSON.parse(sent[0]!);
  const accepted = { type: 'world-domain-transfer-result', kind: 'accepted', requestId: 'other-request-001',
    domain: 'alien-red-landing', revision: 8, landing: { east: 10, north: 12, height: 2, yaw: 0.5 } };
  assert.equal(client.receive(accepted), false);
  assert.equal(client.pending(), 1);
  assert.equal(client.receive({ ...accepted, requestId: request.requestId }), true);
  assert.deepEqual(await pending, {
    kind: 'accepted', requestId: request.requestId, domain: 'alien-red-landing', revision: 8,
    landing: { east: 10, north: 12, height: 2, yaw: 0.5 },
  });
  client.disconnect();
});
