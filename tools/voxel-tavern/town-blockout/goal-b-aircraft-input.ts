import type { AircraftInput, AircraftThrottle } from '../../../src/shared/aircraft-flight.js';

export type AircraftInputKey = 'KeyA' | 'KeyD' | 'KeyW' | 'KeyS' | 'Digit1' | 'Digit2' | 'Digit3';
export type AircraftTouchControls = Readonly<{
  /** Normalized steering axes in [-1, 1]. */
  turn?: number;
  pitch?: number;
  /** A held touch throttle temporarily overrides the keyboard throttle mode. */
  throttle?: AircraftThrottle;
}>;

type TouchState = { controls: AircraftTouchControls; order: number };
const throttleKeys: Readonly<Record<'Digit1' | 'Digit2' | 'Digit3', AircraftThrottle>> = {
  Digit1: 'off', Digit2: 'cruise', Digit3: 'full',
};
const directionKeys: Readonly<Record<'KeyA' | 'KeyD' | 'KeyW' | 'KeyS', readonly ['turn' | 'pitch', -1 | 1]>> = {
  KeyA: ['turn', -1], KeyD: ['turn', 1], KeyS: ['pitch', -1], KeyW: ['pitch', 1],
};

function axis(value: number | undefined, name: string): number {
  if (value === undefined) return 0;
  if (!Number.isFinite(value) || value < -1 || value > 1) {
    throw new RangeError(`Aircraft ${name} touch axis must be finite and within [-1, 1].`);
  }
  return value;
}

function throttle(value: unknown): value is AircraftThrottle {
  return value === 'off' || value === 'cruise' || value === 'full';
}
const isDirectionKey = (code: string): code is keyof typeof directionKeys => Object.hasOwn(directionKeys, code);
const isThrottleKey = (code: string): code is keyof typeof throttleKeys => Object.hasOwn(throttleKeys, code);

/**
 * Samples existing aircraft controls only; it owns no craft state, fuel,
 * movement physics, launch permission, position, or transition authority.
 * Keyboard mapping matches the sky review: A/D steer, W/S pitch, 1/2/3 throttle.
 */
export function createGoalBAircraftInputSampler() {
  const heldKeys = new Set<AircraftInputKey>();
  const touches = new Map<number, TouchState>();
  let keyboardThrottle: AircraftThrottle = 'off';
  let touchOrder = 0;

  function keyDown(code: string, repeat = false): boolean {
    if (!isDirectionKey(code) && !isThrottleKey(code)) return false;
    const key = code as AircraftInputKey;
    heldKeys.add(key);
    if (!repeat && isThrottleKey(key)) keyboardThrottle = throttleKeys[key];
    return true;
  }

  function keyUp(code: string): boolean {
    if (!isDirectionKey(code) && !isThrottleKey(code)) return false;
    heldKeys.delete(code as AircraftInputKey);
    return true;
  }

  function releaseKeyboard() { heldKeys.clear(); }

  function touch(pointerId: number, controls: AircraftTouchControls): void {
    if (!Number.isSafeInteger(pointerId) || pointerId < 0) throw new RangeError('Invalid aircraft touch pointer id.');
    if (!controls || typeof controls !== 'object') throw new TypeError('Aircraft touch controls are required.');
    const turn = axis(controls.turn, 'turn');
    const pitch = axis(controls.pitch, 'pitch');
    if (controls.throttle !== undefined && !throttle(controls.throttle)) {
      throw new TypeError('Invalid aircraft touch throttle.');
    }
    touches.set(pointerId, {
      controls: Object.freeze({ turn, pitch, ...(controls.throttle ? { throttle: controls.throttle } : {}) }),
      order: ++touchOrder,
    });
  }

  function releaseTouch(pointerId: number): boolean { return touches.delete(pointerId); }
  function releaseAllTouches() { touches.clear(); }

  function sample(): AircraftInput {
    let turn = 0, pitch = 0;
    for (const key of heldKeys) {
      const direction = directionKeys[key as keyof typeof directionKeys];
      if (!direction) continue;
      if (direction[0] === 'turn') turn += direction[1];
      else pitch += direction[1];
    }
    let touchThrottle: { value: AircraftThrottle; order: number } | undefined;
    for (const state of touches.values()) {
      turn += state.controls.turn ?? 0;
      pitch += state.controls.pitch ?? 0;
      if (state.controls.throttle && (!touchThrottle || state.order > touchThrottle.order)) {
        touchThrottle = { value: state.controls.throttle, order: state.order };
      }
    }
    return Object.freeze({
      throttle: touchThrottle?.value ?? keyboardThrottle,
      turn: Math.max(-1, Math.min(1, turn)),
      pitch: Math.max(-1, Math.min(1, pitch)),
    });
  }

  return Object.freeze({ keyDown, keyUp, releaseKeyboard, touch, releaseTouch, releaseAllTouches, sample, reset(){heldKeys.clear();touches.clear();keyboardThrottle='off';} });
}
