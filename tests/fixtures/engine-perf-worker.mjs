/**
 * Real worker_threads fixture for the engine-perf worker protocol test.
 * `type: 'cancel'` is ignored (the main thread already rejected the request).
 * `type: 'hang'` never replies, so the builder's timeout path can be tested.
 */
import {parentPort} from 'node:worker_threads';

parentPort.on('message', (message) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'cancel') return;
  if (message.type === 'hang') return;
  if (message.type === 'crash') throw new Error('worker crash requested');
  const bytes = Number.isFinite(message.bytes) ? message.bytes : 4096;
  const buffer = new Uint8Array(bytes);
  buffer.fill(Number.isFinite(message.fill) ? message.fill & 0xff : 7);
  parentPort.postMessage({taskId: message.taskId, ok: true, output: {buffer: buffer.buffer, byteLength: bytes}}, [buffer.buffer]);
});
