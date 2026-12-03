import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTouchLook } from '../tools/voxel-tavern/town-blockout/touch-look';

function fixture() {
  const captured = new Set<number>();
  const handlers = new Map<string, (e: PointerEvent) => void>();
  let enabled = true;
  const turns: number[] = [], taps: number[] = [];
  const canvas = {
    getBoundingClientRect: () => ({left: 0, top: 0, width: 400, height: 800}),
    addEventListener: (name: string, handler: (e: PointerEvent) => void) => handlers.set(name, handler),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  } as unknown as HTMLCanvasElement;
  createTouchLook(canvas, () => enabled, (yaw) => { turns.push(yaw); },
    () => 0, undefined, () => 1, (x) => { taps.push(x); return true; });
  return {captured, turns, taps, setEnabled: (v: boolean) => { enabled = v; },
    send: (event: string, id: number, x: number, timeStamp: number, pointerType = 'touch') =>
      handlers.get(event)!({pointerId:id, pointerType, clientX:x, clientY:400, timeStamp, preventDefault() {}} as PointerEvent)};
}

test('right-thumb drag can take over a left tap-only touch without issuing the old tap', () => {
  const f = fixture();
  f.send('pointerdown', 1, 70, 0);
  f.send('pointerdown', 2, 290, 10);
  assert.deepEqual([...f.captured], [2]);
  f.send('pointerup', 1, 70, 15);
  f.send('pointermove', 2, 310, 20);
  assert.equal(f.taps.length, 0);
  assert.equal(f.turns.length, 1);
});

test('an active right drag keeps ownership and releases on cancellation, including when disabled', () => {
  const f = fixture();
  f.send('pointerdown', 2, 270, 0);
  f.send('pointerdown', 3, 310, 10);
  assert.deepEqual([...f.captured], [2]);
  f.send('pointercancel', 2, 280, 15);
  assert.equal(f.captured.size, 0);
  f.send('pointerdown', 4, 300, 20);
  f.setEnabled(false);
  f.send('pointermove', 4, 320, 25);
  assert.equal(f.captured.size, 0);
});

test('uninterrupted left taps still act and mouse gestures are not captured', () => {
  const f = fixture();
  f.send('pointerdown', 5, 300, 0, 'mouse');
  assert.equal(f.captured.size, 0);
  f.send('pointerdown', 6, 65, 5);
  f.send('pointerup', 6, 65, 20);
  assert.deepEqual(f.taps, [65]);
  assert.equal(f.turns.length, 0);
});
