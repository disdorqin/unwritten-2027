import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {WorkerMeshBuilder} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/worker-builder';
import type {WorkerPort} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/worker-builder';
import type {BuildRequest, MeshKey, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

type Out = {buffer: ArrayBuffer; byteLength: number};
type Data = {bytes: Uint8Array};

const WORKER_URL = new URL('./fixtures/engine-perf-worker.mjs', import.meta.url);
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function portFor(worker: Worker): WorkerPort {
  const port: WorkerPort = {
    postMessage: (message, transfer) => worker.postMessage(message, transfer ? [...(transfer as unknown as never[])] : []),
    terminate: () => {
      void worker.terminate();
    },
    onmessage: null,
    onerror: null,
  };
  worker.on('message', (data) => port.onmessage?.({data}));
  worker.on('error', (error) => port.onerror?.({message: error instanceof Error ? error.message : String(error)}));
  return port;
}

function key(id: string): MeshKey {
  return {owner: 'worker-thread', id, revision: 'r1', tier: 'near'};
}

function request(id: string, bytes = 4096, controller = new AbortController()): BuildRequest & {bytes: number} {
  return {key: key(id), priority: 10, signal: controller.signal, bytes};
}

function builder(overrides: {hang?: boolean; timeoutMs?: number} = {}) {
  const created: Worker[] = [];
  const instance = new WorkerMeshBuilder<Data>({
    workerCount: 2,
    timeoutMs: overrides.timeoutMs ?? 5000,
    createWorker: () => {
      const worker = new Worker(WORKER_URL);
      created.push(worker);
      return portFor(worker);
    },
    messageFor: (build) => {
      const bytes = (build as BuildRequest & {bytes?: number}).bytes ?? 4096;
      return {message: {type: overrides.hang ? 'hang' : 'build', bytes}};
    },
    assemble: (output, build): Resource<Data> => {
      const value = output as Out;
      const bytes = value?.byteLength ?? 0;
      return {value: {bytes: new Uint8Array(value.buffer)}, bytes, dispose: () => {}};
    },
  });
  return {instance, created};
}

test('worker thread: two real workers build chunks with transferable buffers', async () => {
  const {instance, created} = builder();
  try {
    const [first, second] = await Promise.all([instance.build(request('a', 2048)), instance.build(request('b', 1024))]);
    assert.equal(first.bytes, 2048);
    assert.equal(second.bytes, 1024);
    assert.equal(first.value.bytes.byteLength, 2048);
    assert.equal(second.value.bytes.byteLength, 1024);
    assert.equal(first.value.bytes[0], 7);
    assert.equal(instance.stats.workers, 2);
    assert.equal(instance.stats.inFlight, 0);
    assert.equal(created.length, 2);
  } finally {
    instance.dispose();
  }
});

test('worker thread: cancelling an in-flight build frees the slot and rejects with abort', async () => {
  const {instance} = builder();
  try {
    const controller = new AbortController();
    const pending = instance.build(request('c', 512, controller));
    await flush();
    assert.equal(instance.stats.inFlight, 1);
    controller.abort();
    await assert.rejects(pending, (error: Error) => error.name === 'AbortError');
    assert.equal(instance.stats.inFlight, 0);
    const next = await instance.build(request('d', 256));
    assert.equal(next.bytes, 256);
  } finally {
    instance.dispose();
  }
});

test('worker thread: a hanging worker hits the timeout path and is replaced', async () => {
  const {instance} = builder({hang: true, timeoutMs: 80});
  try {
    await assert.rejects(instance.build(request('e', 16)), /timed out/);
    assert.ok(instance.stats.crashes >= 1);
  } finally {
    instance.dispose();
  }
});
