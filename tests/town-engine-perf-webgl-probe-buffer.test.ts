import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebGLProbe } from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/webgl-probe.ts';

const ARRAY_BUFFER = 0x8892;
const STATIC_DRAW = 0x88e4;

function fixture() {
  const receiver = {};
  const calls: { receiver: unknown; args: unknown[] }[] = [];
  const returnValue = Symbol('native result');
  function original(this: unknown, ...args: unknown[]) {
    calls.push({ receiver: this, args });
    return returnValue;
  }
  const context = { bufferData: original, bufferSubData: original };
  const probe = WebGLProbe.install(context);
  assert.ok(probe);
  return { receiver, calls, returnValue, original, context, probe };
}

test('bufferData preserves legacy requested allocation and whole-view bytes', () => {
  const { context, probe } = fixture();
  context.bufferData(ARRAY_BUFFER, 96, STATIC_DRAW);
  context.bufferData(ARRAY_BUFFER, new Float32Array(new ArrayBuffer(40), 8, 3), STATIC_DRAW);
  context.bufferData(ARRAY_BUFFER, new ArrayBuffer(7), STATIC_DRAW);
  context.bufferData(ARRAY_BUFFER, null, STATIC_DRAW);
  assert.equal(probe.read().bufferBytes, 115);
  assert.equal(probe.read().uploadCalls, 4);
  probe.beginFrame();
  assert.equal(probe.read().bufferBytes, 0);
  assert.equal(probe.read().uploadCalls, 0);
});

test('bufferSubData counts source bytes, not the destination address', () => {
  const { context, probe } = fixture();
  context.bufferSubData(ARRAY_BUFFER, 8192, new Uint16Array(4));
  context.bufferSubData(ARRAY_BUFFER, 24576, new ArrayBuffer(5));
  assert.equal(probe.read().bufferBytes, 13);
  assert.equal(probe.read().uploadCalls, 2);
});

test('both WebGL2 overloads account for typed elements, not backing buffer bytes', () => {
  const { context, probe } = fixture();
  const view = new Uint32Array(new ArrayBuffer(64), 8, 6);
  context.bufferData(ARRAY_BUFFER, view, STATIC_DRAW, 2, 3);
  context.bufferSubData(ARRAY_BUFFER, 256, view, 2, 1);
  assert.equal(probe.read().bufferBytes, 16);
  assert.equal(probe.read().uploadCalls, 2);
});

test('WebGL2 length zero or absent uses only the remaining source view', () => {
  const { context, probe } = fixture();
  const view = new Uint16Array(6);
  context.bufferData(ARRAY_BUFFER, view, STATIC_DRAW, 2, 0);
  context.bufferSubData(ARRAY_BUFFER, 127, view, 5);
  context.bufferSubData(ARRAY_BUFFER, 129, view, 6, 0);
  assert.equal(probe.read().bufferBytes, 10);
  assert.equal(probe.read().uploadCalls, 3);
});

test('DataView ranges use byte offsets, including views with a nonzero byteOffset', () => {
  const { context, probe } = fixture();
  const view = new DataView(new ArrayBuffer(32), 9, 12);
  context.bufferData(ARRAY_BUFFER, view, STATIC_DRAW, 1, 3);
  context.bufferSubData(ARRAY_BUFFER, 1000, view, 5, 0);
  assert.equal(probe.read().bufferBytes, 10);
  assert.equal(probe.read().uploadCalls, 2);
});

test('invalid or unknown source ranges are not invented and original arguments are unchanged', () => {
  const { context, probe, receiver, calls, original, returnValue } = fixture();
  const view = new Uint16Array(4);
  const args = [ARRAY_BUFFER, 99, view, 3, 2];
  assert.equal(context.bufferSubData.apply(receiver, args), returnValue);
  context.bufferData(ARRAY_BUFFER, view, STATIC_DRAW, -1, 3);
  context.bufferData(ARRAY_BUFFER, new ArrayBuffer(16), STATIC_DRAW, 0, 3);
  assert.equal(probe.read().bufferBytes, 0);
  assert.equal(probe.read().uploadCalls, 3);
  assert.equal(calls[0].receiver, receiver);
  assert.deepEqual(calls[0].args, args);
  probe.uninstall();
  assert.equal(context.bufferSubData, original);
});
