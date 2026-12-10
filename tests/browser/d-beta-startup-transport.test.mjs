import assert from 'node:assert/strict';
import test from 'node:test';
import {startupBytes} from '../../src/client/engine/world/startup-resource.ts';
const path = '/manifest.json';
const pause = async () => {};
test('recovers a network failure followed by HTTP 503', async () => {
  let n = 0;
  const bytes = await startupBytes(path, undefined, async () => {
    if (++n === 1) throw new TypeError('Failed to fetch');
    return n === 2 ? new Response('', {status: 503}) : new Response('ok');
  }, pause);
  assert.equal(new TextDecoder().decode(bytes), 'ok');
  assert.equal(n, 3);
});
test('does not retry a missing pinned file', async () => {
  let n = 0;
  await assert.rejects(startupBytes(path, undefined, async () => {
    n++; return new Response('', {status: 404});
  }, pause), /manifest.json: HTTP 404/);
  assert.equal(n, 1);
});
test('bounds retries and reports only the URL path', async () => {
  let n = 0;
  await assert.rejects(startupBytes(path + '?v=private', undefined, async () => {
    n++; throw new TypeError('Failed to fetch');
  }, pause), e => e.message.includes(path) && !e.message.includes('private'));
  assert.equal(n, 3);
});
test('does not retry when caller cancels', async () => {
  let n = 0;
  const c = new AbortController();
  await assert.rejects(startupBytes(path, c.signal, async () => {
    n++; c.abort(); throw new TypeError('Failed to fetch');
  }, pause), {name: 'AbortError'});
  assert.equal(n, 1);
});
test('re-downloads a failed response body', async () => {
  let n = 0;
  const bytes = await startupBytes(path, undefined, async () => {
    if (++n === 1) return new Response(new ReadableStream({start(c) { c.error(new TypeError('truncated')); }}));
    return new Response('complete');
  }, pause);
  assert.equal(new TextDecoder().decode(bytes), 'complete');
  assert.equal(n, 2);
});
