/**
 * A-R04: player motion port. This does NOT move the player. It translates the
 * InputBridge's desktop/touch state into the EXISTING protocol Input messages
 * (seq/x/z/yaw/pitch/buttons) that the authoritative server already consumes,
 * and projects authoritative snapshots onto the PlayCanvas camera.
 *
 * Hard boundaries (续建令 R04):
 *  - single authority: the old server sim + Muse's rebound fix stays authoritative;
 *  - no second physics system, no loosened collision, no client-side footing;
 *  - no automatic pointer lock, no desktop takeover, no protocol changes;
 *  - step/slope/bounds corrections are the server's job — we only forward input.
 */
import type { Entity } from 'playcanvas';
import { BUTTON, type Input, type PlayerState, type Snapshot } from '../../../shared/protocol';
import type { PlayerInputState } from './input';

export interface MotionTransport {
  /** Send one batched input frame to the existing authority. */
  sendInputs(inputs: Input[], baseline: number): void;
  /** Send an authoritative action (door/pickup/drop/...) verbatim. */
  sendAction?(message: Record<string, unknown>): void;
}

export interface MotionConfig {
  /** Mouse/pointer sensitivity, radians per input unit (matches 3.x: 0.002). */
  lookSensitivity: number;
  /** Pitch clamp in radians (matches 3.x: +/-1.5). */
  pitchLimit: number;
  /** Eye height above authoritative foot position in H metres. */
  eyeHeight: number;
  /** Enqueue at most this many inputs between snapshots. */
  maxPending: number;
  /** Flush when this many inputs are queued (matches 3.x: 2). */
  flushEvery: number;
}

export const DEFAULT_MOTION_CONFIG: MotionConfig = {
  lookSensitivity: 0.002,
  pitchLimit: 1.5,
  eyeHeight: 1.6,
  maxPending: 120,
  flushEvery: 2,
};

/** Apply raw look deltas from InputBridge to yaw/pitch with the 3.x sign/clamp. */
export function applyLook(yaw: number, pitch: number, dx: number, dy: number, cfg: MotionConfig): { yaw: number; pitch: number } {
  const nextYaw = yaw - dx * cfg.lookSensitivity;
  const nextPitch = Math.max(-cfg.pitchLimit, Math.min(cfg.pitchLimit, pitch + dy * cfg.lookSensitivity));
  return { yaw: nextYaw, pitch: nextPitch };
}

/**
 * Owns the input sequence and the pending/outgoing queues. Protocol encoding is
 * left to the host (`transport.sendInputs`) so this port never re-implements
 * the wire format or the server's simulation.
 */
export class MotionAuthorityPort {
  private seq = 0;
  private readonly pending: Input[] = [];
  private readonly outgoing: Input[] = [];
  private yaw = 0;
  private pitch = 0;
  private baseline = 0;
  /** Latest authoritative local player, used for camera projection only. */
  private localState: PlayerState | null = null;
  private lastCorrection = 0;

  constructor(private readonly transport: MotionTransport, private readonly cfg: MotionConfig = DEFAULT_MOTION_CONFIG) {}

  /** Sample one input tick. `x`/`z` come from the authority's local sim convention. */
  sample(input: PlayerInputState, moveX: number, moveZ: number, jumpHeld = false, sprintHeld = false, crouchHeld = false): Input {
    const look = applyLook(this.yaw, this.pitch, input.mouse[0] ?? 0, input.mouse[1] ?? 0, this.cfg);
    this.yaw = look.yaw;
    this.pitch = look.pitch;
    const frame: Input = {
      seq: ++this.seq,
      x: moveX,
      z: moveZ,
      yaw: this.yaw,
      pitch: this.pitch,
      buttons:
        (input.jump > 0 || jumpHeld ? BUTTON.JUMP : 0) |
        (sprintHeld ? BUTTON.SPRINT : 0) |
        (crouchHeld ? BUTTON.CROUCH : 0),
    };
    this.pending.push(frame);
    this.outgoing.push(frame);
    if (this.pending.length > this.cfg.maxPending) this.pending.shift();
    if (this.outgoing.length >= this.cfg.flushEvery) this.flush();
    return frame;
  }

  /** Flush queued inputs to the existing authority. */
  flush(): number {
    if (this.outgoing.length === 0) return 0;
    const n = this.outgoing.length;
    this.transport.sendInputs(this.outgoing.splice(0), this.baseline);
    return n;
  }

  /** Reconcile authoritative ack/baseline; drop acked inputs (3.x checksum rule). */
  onSnapshot(snapshot: Snapshot, localId: number, localPosition?: { x: number; y: number; z: number }): void {
    this.baseline = snapshot.baseline;
    const own = snapshot.players.find((p) => p.id === localId);
    if (own) {
      while (this.pending.length && this.pending[0].seq <= own.ack) this.pending.shift();
      if (localPosition) {
        this.lastCorrection = Math.hypot(
          own.x - localPosition.x, own.y - localPosition.y, own.z - localPosition.z,
        );
      }
      this.localState = own;
    }
  }

  /** Project authoritative local state onto the PlayCanvas camera. */
  projectCamera(camera: Entity, mode: 'first' | 'third' = 'first'): void {
    const s = this.localState;
    if (!s) return;
    // Server authority uses world x/y/z directly (same render frame as PlayCanvas).
    if (mode === 'first') {
      camera.setPosition(s.x, s.y + this.cfg.eyeHeight, s.z);
    } else {
      const back = 4;
      camera.setPosition(s.x - Math.sin(this.yaw) * back, s.y + this.cfg.eyeHeight + 1.2, s.z - Math.cos(this.yaw) * back);
    }
    camera.setEulerAngles(this.pitch * 180 / Math.PI, this.yaw * 180 / Math.PI, 0);
  }

  /** Explicit action (door/pickup/drop/shoot) forwarded verbatim. */
  action(message: Record<string, unknown>): void { this.transport.sendAction?.(message); }

  get state(): {
    seq: number; yaw: number; pitch: number; pending: number; outgoing: number;
    hasLocal: boolean; lastCorrection: number;
  } {
    return {
      seq: this.seq, yaw: this.yaw, pitch: this.pitch,
      pending: this.pending.length, outgoing: this.outgoing.length,
      hasLocal: this.localState !== null, lastCorrection: this.lastCorrection,
    };
  }

  /** Join/rejoin resets the sequence but keeps the authority untouched. */
  reset(): void {
    this.seq = 0;
    this.pending.length = 0;
    this.outgoing.length = 0;
    this.localState = null;
    this.lastCorrection = 0;
  }
}
