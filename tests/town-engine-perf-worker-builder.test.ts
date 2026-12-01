import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkerMeshBuilder, type WorkerPort} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/worker-builder';
import type {BuildRequest, MeshBuilder, MeshKey, Resource} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';
import {meshKey} from '../tools/voxel-tavern/town-blockout/engine-perf/core/contracts';

type Data = {label: string; bytes: number};

class FakeWorker implements WorkerPort {
  readonly messages: {message: Record<string, unknown>; transfer: readonly Transferable[]}[] = [];
  onmessage: ((event: {data: unknown}) => void) | null = null;
  onerror: ((event: {message?: string}) => void) | null = null;
  terminated = false;

  postMessage(message: unknown, transfer: readonly Transferable[] = []): void {
    this.messages.push({message: message as Record<string, unknown>, transfer});
  }

  terminate(): void {
    this.terminated = true;
  }

  reply(taskId: number, output: unknown): void {
    this.onmessage?.({data: {taskId, ok: true, output}});
  }

  fail(taskId: number, error: string): void {
    this.onmessage?.({data: {taskId, ok: false, error}});
  }

  crash(message: string): void {
    this.onerror?.({message});
  }
}

const key = (id = 'a'): MeshKey => ({owner: 'world', id, revision: 'r1', tier: 'near'});
const request = (id = 'a', priority = 1): BuildRequest => ({key: key(id), priority, signal: new AbortController().signal});
const assemble = (output: unknown): Resource<Data> => {
  const bytes = Number((output as {bytes?: number}).bytes ?? 64);
  return {value: {label: 'built', bytes}, bytes, dispose: () => undefined};
};

function pool(overrides: Partial<ConstructorParameters<typeof WorkerMeshBuilder<Data>>[0]> = {}) {
  const workers: FakeWorker[] = [];
  const errors: {stage: string}[] = [];
  const builder = new WorkerMeshBuilder<Data>({
    createWorker: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    messageFor: (build) => ({
      message: {kind: 'build', mesh: meshKey(build.key)},
      transfer: [{byteLength: 4} as unknown as Transferable],
    }),
    assemble,
    onError: (_error, info) => errors.push({stage: info.stage}),
    ...overrides,
  });
  return {builder, workers, errors};
}

test('worker builder: dispatches one task id per build and assembles the reply', async () => {
  const {builder, workers} = pool();
  const pending = builder.build(request());
  assert.equal(workers.length, 1);
  assert.equal(workers[0].messages.length, 1);
  assert.equal(workers[0].messages[0].message.taskId, 1);
  assert.equal(workers[0].messages[0].transfer.length, 1, 'transferables are forwarded');
  workers[0].reply(1, {bytes: 128});
  const resource = await pending;
  assert.equal(resource.bytes, 128);
  assert.equal(builder.stats.inFlight, 0);
  builder.dispose();
  assert.equal(workers[0].terminated, true);
});

test('worker builder: a busy worker queues by priority and never drops the higher one first', async () => {
  const {builder, workers} = pool();
  const first = builder.build(request('a', 1));
  const low = builder.build(request('b', 1));
  const high = builder.build(request('c', 50));
  assert.equal(workers[0].messages.length, 1, 'only one request is in flight on one worker');
  workers[0].reply(1, {});
  await first;
  assert.equal(workers[0].messages.length, 2, 'the freed worker starts the highest-priority queued request immediately');
  assert.deepEqual(workers[0].messages[1].message.mesh, meshKey(key('c')), 'priority 50 dispatches before priority 1');
  workers[0].reply(3, {});
  await high;
  assert.equal(workers[0].messages.length, 3);
  workers[0].reply(2, {});
  await low;
  assert.equal(builder.stats.queued, 0);
  builder.dispose();
});

test('worker builder: an aborted queued request rejects without ever touching the worker', async () => {
  const {builder, workers} = pool();
  const first = builder.build(request('a'));
  const controller = new AbortController();
  const queued = builder.build({key: key('b'), priority: 1, signal: controller.signal});
  controller.abort();
  await assert.rejects(queued, /abort/i);
  assert.equal(builder.stats.queued, 0);
  assert.equal(workers[0].messages.length, 1);
  workers[0].reply(1, {});
  await first;
  builder.dispose();
});

test('worker builder: a timeout frees the slot, kills the worker and reports the stage', async () => {
  const {builder, workers, errors} = pool({timeoutMs: 5});
  const pending = builder.build(request());
  await assert.rejects(pending, /timed out/i);
  assert.equal(workers[0].terminated, true);
  assert.equal(builder.stats.crashes, 1);
  assert.deepEqual(errors.map((entry) => entry.stage), ['timeout', 'worker']);
  builder.dispose();
});

test('worker builder: repeated crashes switch to the main-thread fallback', async () => {
  const fallbackCalls: MeshKey[] = [];
  const fallback: MeshBuilder<Data> = {
    build: async (build) => {
      fallbackCalls.push(build.key);
      return {value: {label: 'fallback', bytes: 32}, bytes: 32, dispose: () => undefined};
    },
  };
  const {builder, workers} = pool({maxCrashes: 0, fallback});
  const first = builder.build(request());
  workers[0].crash('gpu process died');
  await assert.rejects(first, /gpu process died/);
  assert.equal(builder.stats.dead, true);
  const resource = await builder.build(request('b'));
  assert.equal(resource.value.label, 'fallback');
  assert.equal(fallbackCalls.length, 1);
  builder.dispose();
});

test('worker builder: a failed build reply rejects that request only', async () => {
  const {builder, workers} = pool();
  const pending = builder.build(request());
  workers[0].fail(1, 'bad geometry');
  await assert.rejects(pending, /bad geometry/);
  assert.equal(builder.stats.dead, false);
  const next = builder.build(request('b'));
  workers[0].reply(2, {});
  await next;
  builder.dispose();
});
