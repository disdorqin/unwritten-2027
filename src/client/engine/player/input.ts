/**
 * E05 player port: input capture + camera bridge, NOT movement authority.
 *
 * The host/server owns movement, jump, collision and Muse's rebound fix. This
 * module only captures desktop/touch input into an explicit state object that
 * the authority consumes. Desktop input-safety contract (2026-12-01 令):
 * pointer lock is DISABLED here; Esc / blur / visibilitychange / leave / panel
 * release input and never auto re-lock; no automatic fullscreen.
 *
 * Uses official PlayCanvas InputFrame sources (KeyboardMouseSource with
 * pointerLock:false, DualGestureSource) via attach/detach/read — verified
 * against playcanvas@2.24.3 declarations and the shipped first-person-controller.
 */
import { KeyboardMouseSource, DualGestureSource } from 'playcanvas';

const JUMP_KEY = KeyboardMouseSource.keyCode.SPACE;

export interface PlayerInputState {
  /** Raw pointer/mouse deltas from the official source. Authority converts to E/N. */
  mouse: number[];
  leftStick: number[];
  rightStick: number[];
  jump: number;
  active: boolean;
}

export interface InputBridgeOptions {
  canvas: HTMLCanvasElement;
  /** Panel elements whose visibility must release input. */
  panels?: HTMLElement[];
  onJump?: () => void;
}

export class InputBridge {
  readonly state: PlayerInputState = { mouse: [0, 0], leftStick: [0, 0], rightStick: [0, 0], jump: 0, active: true };
  private readonly desktop: KeyboardMouseSource;
  private readonly touch: DualGestureSource;
  private readonly canvas: HTMLCanvasElement;
  private readonly panels: HTMLElement[];
  private readonly onJump?: () => void;
  private readonly cleanups: Array<() => void> = [];
  private disposed = false;

  constructor(options: InputBridgeOptions) {
    this.canvas = options.canvas;
    this.panels = options.panels ?? [];
    this.onJump = options.onJump;
    // SAFETY: never request pointer lock automatically.
    this.desktop = new KeyboardMouseSource({ pointerLock: false });
    this.touch = new DualGestureSource();
    this.desktop.attach(this.canvas);
    this.touch.attach(this.canvas);
    this.installSafetyHandlers();
  }

  /** Poll sources once per frame; authority consumes the resulting state. */
  update(): void {
    if (this.disposed || !this.state.active) return;
    const d = this.desktop.read();
    const t = this.touch.read();
    this.state.mouse = d.mouse ?? [0, 0];
    this.state.leftStick = t.leftInput ?? [0, 0];
    this.state.rightStick = t.rightInput ?? [0, 0];
    this.state.jump = d.key?.[JUMP_KEY] ?? 0;
    if (this.state.jump > 0) this.onJump?.();
  }

  release(): void {
    this.state.active = false;
    this.state.mouse = [0, 0];
    this.state.leftStick = [0, 0];
    this.state.rightStick = [0, 0];
    this.state.jump = 0;
  }

  /** Re-enable only through an explicit user gesture and with no visible panel. */
  resumeFromUserGesture(): void {
    if (this.disposed) return;
    if (this.panels.some((p) => p.offsetParent !== null)) return;
    this.state.active = true;
  }

  private installSafetyHandlers(): void {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.release(); };
    const onBlur = () => this.release();
    const onVisibility = () => { if (document.hidden) this.release(); };
    const onLeave = () => this.release();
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
    this.touch.detach();
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
    this.disposed = true;
  }
}
