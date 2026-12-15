import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorldDomainTransferClient } from '../tools/voxel-tavern/town-blockout/world-domain-transfer-client.js';

test('client transfer request sends only registered target and request id; acceptance is consumed once', async () => {
  const sent: string[] = [];
  const client = createWorldDomainTransferClient(message => { sent.push(message); return true; }, {
    requestId: () => 'world-xfer-0001', timeoutMs: 100,
  });
  const pending = client.request('alien-garden-isles');
  assert.deepEqual(JSON.parse(sent[0]!), { type: 'event', kind: 'world-domain-transfer',
    requestId: 'world-xfer-0001', targetDomain: 'alien-garden-isles' });
  assert.equal(client.pending(), 1);
  assert.deepEqual(await client.request('town'), { kind: 'rejected', requestId: '', reason: 'transfer-in-flight' });
  assert.equal(sent.length, 1, 'a second request cannot race the pending accepted transaction');
  const accepted = { type: 'world-domain-transfer-result', requestId: 'world-xfer-0001', kind: 'accepted',
    domain: 'alien-garden-isles', revision: 3,
    landing: { east: 64, north: 64, height: 12, yaw: Math.PI / 4 } };
  assert.deepEqual(client.receive(accepted), {
    kind: 'accepted', requestId: 'world-xfer-0001', domain: 'alien-garden-isles', revision: 3,
    landing: { east: 64, north: 64, height: 12, yaw: Math.PI / 4 },
  });
  assert.equal(client.receive(accepted), false, 'duplicate response must not mutate accepted client state twice');
  assert.deepEqual(await pending, { kind: 'accepted', requestId: 'world-xfer-0001', domain: 'alien-garden-isles',
    revision: 3, landing: { east: 64, north: 64, height: 12, yaw: Math.PI / 4 } });
  assert.equal(client.pending(), 0);
});

test('rejection, offline send and disconnect preserve source by returning rejected results', async () => {
  let id = 0;
  const offline = createWorldDomainTransferClient(() => false, { requestId: () => `request-${++id}0000` });
  assert.deepEqual(await offline.request('weiyang-hub'), { kind: 'rejected', requestId: 'request-10000', reason: 'offline' });
  const client = createWorldDomainTransferClient(() => true, { requestId: () => `request-${++id}0000`, timeoutMs: 100 });
  const rejected = client.request('weiyang-hub');
  assert.deepEqual(client.receive({ type: 'world-domain-transfer-result', requestId: 'request-20000', kind: 'rejected', reason: 'locked' }),
    { kind: 'rejected', requestId: 'request-20000', reason: 'locked' });
  assert.deepEqual(await rejected, { kind: 'rejected', requestId: 'request-20000', reason: 'locked' });
  const lost = client.request('alien-red-landing');
  client.disconnect();
  assert.deepEqual(await lost, { kind: 'rejected', requestId: 'request-30000', reason: 'disconnected' });
});

test('malformed replies and invalid targets are ignored without accepting client-proposed landing data', async () => {
  let id = 0;
  const client = createWorldDomainTransferClient(() => true, { requestId: () => `request-${++id}0000`, timeoutMs: 100 });
  assert.deepEqual(await client.request('../town'), { kind: 'rejected', requestId: '', reason: 'invalid-target' });
  const pending = client.request('alien-red-landing');
  assert.equal(client.receive({ type: 'world-domain-transfer-result', requestId: 'request-10000', kind: 'accepted',
    domain: 'alien-red-landing', revision: 1, landing: { east: 0, north: NaN, height: 1, yaw: 0 } }), false);
  client.disconnect();
  assert.equal((await pending).kind, 'rejected');
});

test('accepted transfer response must match the exact requested domain', async () => {
  const sent: string[] = [];
  const client = createWorldDomainTransferClient(message => { sent.push(message); return true; }, {
    requestId: () => 'world-xfer-mismatch-1', timeoutMs: 100,
  });
  const pending = client.request('mountain');
  assert.deepEqual(client.receive({
    type: 'world-domain-transfer-result', requestId: 'world-xfer-mismatch-1', kind: 'accepted',
    domain: 'sky', revision: 4, landing: { east: 1, north: 2, height: 3, yaw: 0 },
  }), { kind: 'rejected', requestId: 'world-xfer-mismatch-1', reason: 'domain-mismatch' });
  assert.deepEqual(await pending, { kind: 'rejected', requestId: 'world-xfer-mismatch-1', reason: 'domain-mismatch' });
  assert.equal(client.pending(), 0);
  assert.equal(JSON.parse(sent[0]!).targetDomain, 'mountain');
});

test('X01 console approach is read-only transfer metadata for the matching hub, never another domain',async()=>{
 const client=createWorldDomainTransferClient(()=>true,{requestId:()=> 'world-xfer-hub-0001',timeoutMs:100});
 const pending=client.request('weiyang-hub'),anchor={east:254,north:209.1,height:0};
 assert.deepEqual(client.receive({type:'world-domain-transfer-result',requestId:'world-xfer-hub-0001',kind:'accepted',domain:'weiyang-hub',revision:2,
  landing:{east:256,north:218,height:0,yaw:0},spaceMissionConsoleAnchor:anchor}),
  {kind:'accepted',requestId:'world-xfer-hub-0001',domain:'weiyang-hub',revision:2,landing:{east:256,north:218,height:0,yaw:0},spaceMissionConsoleAnchor:anchor});
 await pending;
 const away=createWorldDomainTransferClient(()=>true,{requestId:()=> 'world-xfer-away-0001',timeoutMs:100}),next=away.request('town');
 assert.deepEqual(away.receive({type:'world-domain-transfer-result',requestId:'world-xfer-away-0001',kind:'accepted',domain:'town',revision:3,
  landing:{east:223,north:180,height:12,yaw:0},spaceMissionConsoleAnchor:anchor}),
  {kind:'accepted',requestId:'world-xfer-away-0001',domain:'town',revision:3,landing:{east:223,north:180,height:12,yaw:0}});
 await next;
});
