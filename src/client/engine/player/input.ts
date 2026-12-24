import {PointerLockWarpGuard} from './pointer-lock-warp';
/**
 * E05/J-A01 player port: input capture, NOT movement authority.
 *
 * The walk simulation (walk-sim.ts) owns movement; this bridge only captures
 * desktop/touch input into an explicit state object. Desktop input-safety
 * contract: pointer lock is available only from an explicit desktop entry
 * gesture; Esc / blur / visibilitychange release and never auto re-lock; no
 * automatic fullscreen.
 *
 * The host admits fresh physical keyboard events. Do not replay PlayCanvas
 * key deltas across focus/transport transitions; its window listener also
 * sees keys typed into UI. PlayCanvas remains the mouse/touch source.
 * Touch: left joystick moves, right drag turns the camera;
 * a DOM jump button feeds `touchJump` (host wires pointer events).
 */
import { KeyboardMouseSource, DualGestureSource } from 'playcanvas';

const KEY = KeyboardMouseSource.keyCode;
export const KEY_COUNT = 43;
const WALK_KEYS: Readonly<Record<string, number>> = Object.freeze({
  KeyW: KEY.W, KeyA: KEY.A, KeyS: KEY.S, KeyD: KEY.D,
  ArrowUp: KEY.UP, ArrowDown: KEY.DOWN, ArrowLeft: KEY.LEFT, ArrowRight: KEY.RIGHT,
  Space: KEY.SPACE, ShiftLeft: KEY.SHIFT, ShiftRight: KEY.SHIFT,
});
export const isWalkKey = (code: string) => Object.hasOwn(WALK_KEYS, code);
/** Only gameplay focus; never steal browser shortcuts, text input or IME. */
export function acceptsGameplayKey(event: KeyboardEvent, canvas: HTMLCanvasElement): boolean {
  return event.isTrusted && !document.hidden && !event.isComposing &&
    !event.altKey && !event.ctrlKey && !event.metaKey &&
    (event.target === canvas || event.target === document.body);
}
export function admitWalkKey(event: KeyboardEvent, canvas: HTMLCanvasElement, input: InputBridge, enabled: boolean): boolean {
  if (!enabled || !acceptsGameplayKey(event, canvas) || (!isWalkKey(event.code) && event.code !== 'KeyE')) return false;
  if (event.repeat) {
    // Consume held gameplay repeats, but never re-arm a released key.
    if(input.state.active && isWalkKey(event.code))event.preventDefault();
    return false;
  }
  // A modifier alone is not an intentional return to gameplay.
  if (!input.state.active && (event.code === 'ShiftLeft' || event.code === 'ShiftRight')) return false;
  input.resumeFromUserGesture();
  if(input.keyboardDown(event.code)){event.preventDefault();return true;}
  return false;
}

export interface PlayerInputState {
  /** Raw pointer/mouse look deltas since last update (drag-look, no lock). */
  mouse: number[];
  /** Left virtual joystick position [-1..1] (x=right, y=forward). */
  leftStick: number[];
  /** Right virtual joystick position [-1..1] (touch look). */
  rightStick: number[];
  /** Admitted physical held state per key code (0/1). */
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

/** A cached mobile document resumes its old JS heap, but its game host was destroyed on pagehide.
 * Re-enter through the ordinary boot/guest flow; a non-cached navigation already does so. */
export function reloadCachedTouchHost(event: PageTransitionEvent): void {
  if (event.persisted && window.matchMedia('(any-pointer: coarse)').matches) {
    window.addEventListener('pageshow', e => { if (e.persisted) window.location.reload(); }, { once: true });
  }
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
  private desktop: KeyboardMouseSource;
  private readonly heldKeys = new Set<string>();
  private readonly mousePointers = new Set<number>();
  private readonly touch: DualGestureSource;
  private readonly canvas: HTMLCanvasElement;
  private readonly panels: HTMLElement[];
  private readonly stickFeedback: HTMLElement | null;
  private readonly cleanups: Array<() => void> = [];
  private disposed = false;
  private touchJumpHeld = false;
  private jumpLatch = 0;
  private keyboardJumpLatch = false;
  private lockedLook = [0,0];
  private readonly lockWarp=new PointerLockWarpGuard();
  private hadPointerLock = false;
  private lastRelease?:Readonly<{reason:string;at:number;locked:boolean}>;
  /** Bounded last actual release, no key text, identity or pointer data. */
  get releaseDiagnostic(){return this.lastRelease;}
  get pointerLocked(){return document.pointerLockElement===this.canvas;}
  get supportsPointerLock(){return typeof this.canvas.requestPointerLock==='function';}
  /** User-selected FPS mode; retain ordinary drag as the fallback. */
  enterDesktop(event:Event):void{
    if(!event.isTrusted||this.disposed||document.hidden||this.panels.some(p=>!p.hidden&&p.getClientRects().length>0))return;
    this.canvas.focus({preventScroll:true});this.resumeFromUserGesture();
    if(!this.state.active||this.pointerLocked||!this.supportsPointerLock)return;
    if(event instanceof MouseEvent)this.lockWarp.arm(event);else this.lockWarp.cancel();
    try{const request=this.canvas.requestPointerLock();if(request&&typeof request.catch==='function')void request.catch(()=>this.lockWarp.cancel());}catch{this.lockWarp.cancel();/* drag remains available */}
  }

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

  /** Poll mouse/touch once per frame. Keyboard state is independently admitted. */
  update(): void {
    if (this.disposed || !this.state.active) return;
    const d = this.desktop.read();
    const t = this.touch.read();
    const [touchX = 0, touchY = 0] = t.rightInput ?? [];
    // About a quarter turn across a third of the viewport. Only touch
    // drags scale; desktop mouse deltas and release semantics stay intact.
    const touchGain = touchX || touchY ? Math.min(8, Math.max(2, 2400 / (window.innerWidth || 480))) : 1;
    // Yaw uses the desktop drag-the-scene convention. Touch swipes instead
    // point the camera in the finger's horizontal direction.
    this.state.mouse = this.pointerLocked?[...this.lockedLook]:[(d.mouse?.[0] ?? 0) - touchX * touchGain, (d.mouse?.[1] ?? 0) + touchY * touchGain];
    this.lockedLook=[0,0];
    if(this.pointerLocked)this.lockWarp.consumed();
    // CSS pixels point down; world-forward expects positive Y.
    this.state.leftStick = [t.leftInput?.[0] ?? 0, -(t.leftInput?.[1] ?? 0)];
    this.state.keys.fill(0);
    for (const code of this.heldKeys) this.state.keys[WALK_KEYS[code]] = 1;
    // A complete trusted Space tap can occur between two source reads.
    // Preserve that edge once; held/repeat behaviour stays in the admitted key set.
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
    if(held && (!this.state.active || this.disposed || document.hidden))return;
    this.touchJumpHeld = held;
    if (held) this.jumpLatch = 4;
  }

  /** Call only after the host has checked game focus, modifiers and ownership.
   * Repeat cannot re-arm a key cleared by Esc, blur, or a transfer. */
  keyboardDown(code: string, repeat = false): boolean {
    if(this.disposed||!this.state.active||document.hidden||!isWalkKey(code)||repeat)return false;
    this.heldKeys.add(code);
    if(code==='Space')this.keyboardJumpLatch=true;
    return true;
  }
  keyboardUp(code: string): void { this.heldKeys.delete(code); }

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

  release(reason='host'): void {
    if(this.state.active||this.pointerLocked)this.lastRelease={reason,at:performance.now(),locked:this.pointerLocked};
    this.state.active = false;
    this.lockedLook=[0,0];
    // A button can receive focus immediately before its trusted click. Keep
    // just the preceding unlocked move for that exact click anchor, never a
    // pending lock/old look. All other release causes clear both.
    this.lockWarp.cancel(reason==='ui-focus');
    if(this.pointerLocked)document.exitPointerLock();
    this.heldKeys.clear();
    // The engine source retains mouse pointer identity and unread deltas.
    // Dispose this attachment before releasing captures; a fresh gesture
    // creates a fresh source, never a continuation of the old drag.
    this.desktop.detach();
    for(const id of this.mousePointers){
      if(this.canvas.hasPointerCapture?.(id))this.canvas.releasePointerCapture(id);
    }
    this.mousePointers.clear();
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
    if (this.panels.some(p => !p.hidden && p.getClientRects().length > 0)) return;
    this.desktop = new KeyboardMouseSource({pointerLock:false});
    this.desktop.attach(this.canvas);
    this.touch.attach(this.canvas);
    this.state.active = true;
  }

  private installSafetyHandlers(): void {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.release('escape'); };
    const onBlur = () => this.release('window-blur');
    const onVisibility = () => { if (document.hidden) this.release('hidden'); };
    const onFocus = (event:FocusEvent) => {if(event.target!==this.canvas&&event.target!==document.body)this.release('ui-focus');};
    const onLeave = (event:PointerEvent) => {if(!this.pointerLocked&&event.pointerType!=='touch'&&event.pointerType!=='pen')this.release('pointer-leave');};
    const onLockChange=()=>{const locked=this.pointerLocked;this.lockedLook=[0,0];if(locked&&!this.state.active){document.exitPointerLock();return;}if(this.hadPointerLock&&!locked){this.hadPointerLock=false;this.release('pointer-unlocked');}else this.hadPointerLock=locked;};
    // Chromium can recenter the cursor before notifying the lock change.
    const onLockedMouse=(event:MouseEvent)=>{
      if(!event.isTrusted)return;
      if(!this.pointerLocked){this.lockWarp.observeUnlocked(event);return;}
      if(this.state.active){
        if(this.lockWarp.discardLocked(event)||!this.hadPointerLock)return;
        this.lockedLook[0]+=event.movementX;this.lockedLook[1]+=event.movementY;
      }
    };
    const onLockError=()=>this.lockWarp.cancel();
    document.addEventListener('pointerlockerror',onLockError);
    document.addEventListener('pointerlockchange',onLockChange);
    document.addEventListener('mousemove',onLockedMouse);
    const onKeyUp=(event:KeyboardEvent)=>this.keyboardUp(event.code);
    const onMouseDown=(event:PointerEvent)=>{if(this.state.active&&event.pointerType==='mouse')this.mousePointers.add(event.pointerId);};
    const onMouseEnd=(event:PointerEvent)=>this.mousePointers.delete(event.pointerId);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup',onKeyUp);
    this.canvas.addEventListener('pointerdown',onMouseDown);
    for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)this.canvas.addEventListener(type,onMouseEnd);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('focusin',onFocus);
    this.canvas.addEventListener('pointerleave', onLeave);
    this.cleanups.push(() => {
      document.removeEventListener('pointerlockchange',onLockChange);
      document.removeEventListener('pointerlockerror',onLockError);
      document.removeEventListener('mousemove',onLockedMouse);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup',onKeyUp);
      this.canvas.removeEventListener('pointerdown',onMouseDown);
      for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)this.canvas.removeEventListener(type,onMouseEnd);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('focusin',onFocus);
      this.canvas.removeEventListener('pointerleave', onLeave);
    });
  }

  destroy(): void {
    if (this.disposed) return;
    this.release('destroy');
    this.desktop.detach();
    this.touch.off('joystick:position:left', this.showLeftStick);
    this.touch.detach();
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
    this.disposed = true;
  }
}
