import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InputBridge } from '../../src/client/engine/player/input';

// Real PlayCanvas 2.24.3 input sources; no renderer or simulated character pose.
test('a hidden page discards both live touch identities, pending drag and jump; only fresh gestures survive', () => {
  const win = Object.assign(new EventTarget(), { innerWidth: 390 });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {}, releasePointerCapture() {} });
  Object.assign(globalThis, { window: win, document: doc });
  const input = new InputBridge({ canvas: canvas as unknown as HTMLCanvasElement });
  const touch = (type: string, id: number, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), {
    pointerType: 'touch', pointerId: id, clientX: x, clientY: y, screenX: x, screenY: y,
  }));
  try {
    touch('pointerdown',1,80,500); touch('pointermove',1,80,445);
    touch('pointerdown',2,250,300); touch('pointermove',2,280,300);
    input.update();
    assert.ok(input.state.leftStick[1] > .5);
    assert.equal(input.state.mouse[0],30);
    input.setTouchJump(true);
    doc.hidden=true; doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(input.state.active,false);
    touch('pointermove',1,85,440); touch('pointermove',2,285,300);
    doc.hidden=false; doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(input.state.active,false);
    input.resumeFromUserGesture(); // e.g. a different finger presses a HUD button
    touch('pointermove',1,90,430); touch('pointermove',2,305,300);
    input.update();
    assert.equal(Math.hypot(...input.state.leftStick),0,'old thumb must not restart walking');
    assert.deepEqual(input.state.mouse,[0,0],'old drag must not kick the camera');
    assert.equal(input.state.touchJump,false);
    touch('pointerdown',3,90,510); touch('pointermove',3,90,440);
    touch('pointerdown',4,290,290); touch('pointermove',4,310,290);
    input.update();
    assert.equal(input.state.leftStick[1],1); assert.equal(input.state.mouse[0],20);
  } finally {
    input.destroy(); Reflect.deleteProperty(globalThis,'document'); Reflect.deleteProperty(globalThis,'window');
  }
});
