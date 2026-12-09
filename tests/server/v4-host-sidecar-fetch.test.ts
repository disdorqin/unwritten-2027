import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHostSidecarFetch } from '../../src/client/engine/network/host-sidecar-fetch';

test('sole host preserves root/relative sidecar URLs and does not start an aborted request', async () => {
  const seen: string[] = [];
  const transport: typeof fetch = async (input, init) => {
    seen.push(String(input));
    assert.ok(init && 'signal' in init);
    return new Response('{"ok":true}');
  };
  const get = createHostSidecarFetch('/vertical-slice/', transport);
  assert.deepEqual(await get('a.json'), { ok: true });
  assert.deepEqual(await get('b.json', '/custom/'), { ok: true });
  assert.deepEqual(await get('/fixed/c.json', '/ignored'), { ok: true });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(get('never.json', undefined, controller.signal), { name: 'AbortError' });
  assert.deepEqual(seen, ['/vertical-slice/a.json', '/custom/b.json', '/fixed/c.json']);
});

test('host cancellation closes a real unfinished HTTP response; new consumer can fetch cleanly', { timeout: 8000 }, async () => {
  let requestCount = 0;
  let finishFirst!: () => void;
  let firstStarted!: () => void;
  const started = new Promise<void>(resolve => { firstStarted = resolve; });
  const firstClosed = new Promise<void>(resolve => { finishFirst = resolve; });
  const server = createServer((req, res) => {
    assert.equal(req.url, '/legacy/asset.json');
    requestCount++;
    res.setHeader('content-type', 'application/json');
    if (requestCount === 1) {
      res.write('{"pending":');
      res.once('close', finishFirst);
      firstStarted();
    } else {
      res.end('{"ok":true}');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const get = createHostSidecarFetch(`http://127.0.0.1:${address.port}/legacy`);
    const controller = new AbortController();
    const pending = get('asset.json', undefined, controller.signal);
    const rejected = assert.rejects(pending, { name: 'AbortError' });
    await started;
    controller.abort();
    await rejected;
    await firstClosed;
    assert.deepEqual(await get('asset.json'), { ok: true });
    assert.equal(requestCount, 2);
  } finally {
    server.closeAllConnections();
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
});

test('host preserves HTTP error behavior and rejects a response that completes after cancellation', async () => {
  const get = createHostSidecarFetch('/v', async () => new Response('', { status: 404 }));
  await assert.rejects(get('missing'), /sidecar missing -> HTTP 404/);
  const controller = new AbortController();
  const late = createHostSidecarFetch('/v', async () => {
    controller.abort();
    return new Response('{"late":true}');
  });
  await assert.rejects(late('late', undefined, controller.signal), { name: 'AbortError' });
});
