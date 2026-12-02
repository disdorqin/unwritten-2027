import test from 'node:test';
import assert from 'node:assert/strict';
import {GpuTimer} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/gpu-timer';

type Pending = { result: number; ready: boolean; resolved: boolean };

/** Minimal WebGL2 query surface; throws on wrong pnames so a 0/1 regression fails loudly. */
function fakeGl() {
  const extension = {TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb};
  const state = {
    supported: true, disjoint: false, active: undefined as Pending | undefined,
    queue: [] as Pending[], deleted: 0, flushCalls: 0, begun: 0, ended: 0,
    gl: undefined as unknown,
    answer(query: Pending, pname: number) {
      if (pname === 0x8867) return query.ready;
      if (pname === 0x8866) {
        if (!query.ready) throw new Error('result read before it is available');
        return query.result;
      }
      throw new Error(`unexpected pname ${pname}`);
    },
  };
  const gl = {
    getExtension(name: string) {
      if (name !== 'EXT_disjoint_timer_query_webgl2') return null;
      return state.supported ? extension : null;
    },
    createQuery() { return {result: 0, ready: false, resolved: false} satisfies Pending; },
    beginQuery(_target: number, query: Pending) { state.begun += 1; state.active = query; },
    endQuery(_target: number) {
      state.ended += 1;
      if (state.active) state.queue.push(state.active);
      state.active = undefined;
    },
    getQueryParameter(query: Pending, pname: number) { return state.answer(query, pname); },
    getParameter(pname: number) {
      if (pname === extension.GPU_DISJOINT_EXT) return state.disjoint;
      throw new Error(`unexpected parameter ${pname}`);
    },
    deleteQuery(_query: Pending) { state.deleted += 1; },
    flush() { state.flushCalls += 1; },
  };
  state.gl = gl;
  return {gl, state, extension};
}

test('gpu timer degrades when the extension is missing instead of faking numbers', () => {
  const empty = {getExtension: () => null, createQuery: () => ({})};
  assert.equal(GpuTimer.tryCreate(undefined), undefined);
  assert.equal(GpuTimer.tryCreate(empty), undefined);
});

test('query results are harvested only once the driver marks them available', () => {
  const {gl, state} = fakeGl();
  const timer = GpuTimer.tryCreate(gl)!;
  assert.ok(timer.available);
  assert.equal(timer.read(), null);
  assert.ok(timer.begin());
  assert.equal(timer.begin(), false, 'a second begin while one is open is refused');
  timer.end();
  assert.ok(timer.begin());
  timer.end();
  assert.equal(timer.pendingQueries, 2);

  assert.equal(timer.poll(), null, 'unavailable queries stay pending');
  assert.equal(timer.completedQueries, 0);
  assert.ok(state.flushCalls >= 1, 'polling flushes so the driver can retire finished queries');

  state.queue[0]!.result = 4_500_000;
  state.queue[0]!.ready = true;
  assert.equal(timer.poll(), 4.5);
  assert.equal(timer.read(), 4.5);
  assert.equal(timer.completedQueries, 1);
  assert.equal(timer.pendingQueries, 1);
  assert.equal(timer.droppedQueries, 0);

  state.queue[1]!.result = 2_000_000;
  state.queue[1]!.ready = true;
  timer.poll(false);
  assert.equal(timer.read(), 4.5, 'a non-collecting poll never rewrites the published value');
  assert.equal(timer.completedQueries, 2);
  assert.equal(state.deleted, 2);
});

test('disjoint timing and context loss drop queries without publishing stale numbers', () => {
  const {gl, state} = fakeGl();
  const timer = GpuTimer.tryCreate(gl)!;
  timer.begin();
  timer.end();
  state.disjoint = true;
  assert.equal(timer.poll(), null);
  assert.equal(timer.pendingQueries, 0);
  assert.equal(timer.droppedQueries, 1);
  assert.equal(timer.read(), null);
  timer.dispose();
  assert.equal(timer.pendingQueries, 0);
});
