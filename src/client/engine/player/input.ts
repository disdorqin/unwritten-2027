/**
 * E05/J-A01 player port: input capture, NOT movement authority.
 *
 * The walk simulation (walk-sim.ts) owns movement; this bridge only captures
 * desktop/touch input into an explicit state object. Desktop input-safety
 * contract (2026-12-01 令, preserved): pointer lock is DISABLED; Esc / blur /
 * visibilitychange / pointerleave release input and never auto re-lock; no
 * automatic fullscreen.
 *
 * PlayCanvas InputFrame key semantics: `key` is a per-read DELTA (+1 on the
 * keydown frame, -1 on the release frame, 0 while held), so this bridge
 * accumulates those deltas into a held-state array the walk sim can sample
 * every frame. Touch: left joystick moves, right drag turns the camera;
 * a DOM jump button feeds `touchJump` (host wires pointer events).
 */
import { KeyboardMouseSource, DualGestureSource } from 'playcanvas';

const KEY = KeyboardMouseSource.keyCode;
export const KEY_COUNT = 43;

export interface PlayerInputState {
  /** Raw pointer/mouse look deltas since last update (drag-look, no lock). */
  mouse: number[];
  /** Left virtual joystick position [-1..1] (x=right, y=forward). */
  leftStick: number[];
  /** Right virtual joystick position [-1..1] (touch look). */
  rightStick: number[];
  /** Accumulated HELD state per key code (0/1) — see KEY semantics above. */
  keys: number[];
  /** Space key held. */
  jump: number;
  /** Touch jump button held (wired by the host to a DOM button). */
  touchJump: boolean;
  active: boolean;
}

export interface InputBridgeOptions {
  canvas: HTMLCanvasElement;
  /** Panel elements whose visibility must release input. */
  panels?: HTMLElement[];
  stickFeedback?: HTMLElement | null;
}

/** A live thumb belongs to the previous screen's coordinates. Never treat a desktop resize as rotation. */
export function releaseOnTouchRotation(release: () => void): () => void {
  const orient = window.screen?.orientation;
  const modern = !!orient?.addEventListener;
  const target: EventTarget = modern ? orient : window;
  const event = modern ? 'change' : 'orientationchange';
  const angle = () => modern ? orient.angle : window.orientation;
  let previous = angle();
  const onChange = () => {
    const next = angle();
    if (next !== undefined && next === previous) return;
    previous = next;
    if (window.matchMedia('(any-pointer: coarse)').matches) release();
  };
  target.addEventListener(event, onChange);
  return () => target.removeEventListener(event, onChange);
}

export class InputBridge {
  readonly state: PlayerInputState = {
    mouse: [0, 0], leftStick: [0, 0], rightStick: [0, 0],
    keys: new Array<number>(KEY_COUNT).fill(0), jump: 0, touchJump: false, active: true,
  };
  private readonly desktop: KeyboardMouseSource;
  private readonly touch: DualGestureSource;
  private readonly canvas: HTMLCanvasElement;
  private readonly panels: HTMLElement[];
  private readonly stickFeedback: HTMLElement | null;
  private readonly cleanups: Array<() => void> = [];
  private disposed = false;
  private touchJumpHeld = false;
  private jumpLatch = 0;
  private keyboardJumpLatch = false;

  constructor(options: InputBridgeOptions) {
    this.canvas = options.canvas;
    this.panels = options.panels ?? [];
    this.stickFeedback = options.stickFeedback ?? null;
    // SAFETY: never request pointer lock automatically (drag-look on desktop).
    this.desktop = new KeyboardMouseSource({ pointerLock: false });
    this.touch = new DualGestureSource();
    // PlayCanvas defaults to joystick-touch (left stick, right pixel drag).
    this.touch.on('joystick:position:left', this.showLeftStick);
    this.desktop.attach(this.canvas);
    this.touch.attach(this.canvas);
    this.installSafetyHandlers();
  }

  /** Poll sources once per frame; accumulate key deltas into held state. */
  update(): void {
    if (this.disposed || !this.state.active) return;
    const d = this.desktop.read();
    const t = this.touch.read();
    this.state.mouse = [(d.mouse?.[0] ?? 0) + (t.rightInput?.[0] ?? 0), (d.mouse?.[1] ?? 0) + (t.rightInput?.[1] ?? 0)];
    // CSS pixels point down; world-forward expects positive Y.
    this.state.leftStick = [t.leftInput?.[0] ?? 0, -(t.leftInput?.[1] ?? 0)];
    const deltas = d.key ?? [];
    for (let i = 0; i < KEY_COUNT; i++) {
      this.state.keys[i] = Math.max(0, Math.min(1, this.state.keys[i] + (deltas[i] ?? 0)));
    }
    // A complete trusted Space tap can occur between two source reads.
    // Preserve that edge once; held/repeat behaviour stays with PlayCanvas.
    this.state.jump = this.keyboardJumpLatch ? 1 : this.state.keys[KEY.SPACE] ?? 0;
    this.keyboardJumpLatch = false;
    // Touch jump latch: stays observable for a few frames after a tap.
    if (this.jumpLatch > 0) {
      this.jumpLatch--;
      this.state.touchJump = true;
    } else {
      this.state.touchJump = this.touchJumpHeld;
    }
  }

  /** Touch jump button state (host wires pointerdown/pointerup).
   * A tap's pointerdown+pointerup land in the SAME event-loop turn, so a
   * pure held flag would never be observed by the next rAF frame. A short
   * latch bridges the tap; the walk sim's edge detector keeps it a single
   * jump (no auto-bunny-hopping while held). */
  setTouchJump(held: boolean): void {
    this.touchJumpHeld = held;
    if (held) this.jumpLatch = 4;
  }

  queueKeyboardJump(): void {
    if(!this.disposed&&this.state.active&&!document.hidden)this.keyboardJumpLatch=true;
  }

  private showLeftStick = ([x, y, puckX, puckY]: number[]) => {
    const feedback = this.stickFeedback;
    if (!feedback) return;
    feedback.hidden = !this.state.active || x < 0 || y < 0;
    if (feedback.hidden) return;
    feedback.style.transform = `translate(${x}px,${y}px)`;
    feedback.style.setProperty('--stick-x',`${puckX-x}px`);
    feedback.style.setProperty('--stick-y',`${puckY-y}px`);
  };

  keyHeld(code: number): number { return this.state.keys[code] ?? 0; }

  release(): void {
    this.state.active = false;
    if (this.stickFeedback) this.stickFeedback.hidden = true;
    this.touch.leftJoystick.up();
    // Dropping the axes alone leaves both live pointer IDs in DualGestureSource.
    this.touch.detach();
    this.state.mouse = [0, 0];
    this.state.leftStick = [0, 0];
    this.state.rightStick = [0, 0];
    this.state.keys.fill(0);
    this.state.jump = 0;
    this.state.touchJump = false;
    this.touchJumpHeld = false;
    this.jumpLatch = 0;
    this.keyboardJumpLatch = false;
  }

  /** Re-enable only through an explicit user gesture and with no visible panel. */
  resumeFromUserGesture(): void {
    if (this.disposed || this.state.active || document.hidden) return;
    if (this.panels.some((p) => p.offsetParent !== null)) return;
    this.touch.attach(this.canvas);
    this.state.active = true;
  }

  private installSafetyHandlers(): void {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.release(); };
    const onBlur = () => this.release();
    const onVisibility = () => { if (document.hidden) this.release(); };
    const onLeave = (event:PointerEvent) => {if(event.pointerType!=='touch')this.release();};
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    this.canvas.addEventListener('pointerleave', onLeave);
    this.cleanups.push(() => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      this.canvas.removeEventListener('pointerleave', onLeave);
    });
  }

  destroy(): void {
    if (this.disposed) return;
    this.release();
    this.desktop.detach();
    this.touch.off('joystick:position:left', this.showLeftStick);
    this.touch.detach();
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
    this.disposed = true;
  }
}
