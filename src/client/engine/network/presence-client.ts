/**
 * A-R04: Presence transport port for the 4.0 candidate host.
 *
 * Reuses the EXISTING Presence endpoint, message shapes (join/leave/action/chat),
 * visitor identity, domain ids and binary Snapshot protocol. No second server,
 * no protocol fork, no client authority. This port only owns the browser socket
 * lifecycle: connect with visitor identity, decode snapshots, reconnect with
 * backoff, surface errors, and expose a typed seam the candidate host consumes.
 *
 * WS is the canonical transport; a POLL fallback seam is provided for hosts
 * that surface presence over HTTP (never simulated here — the host supplies it).
 */
import { decodeSnapshot, type Snapshot } from '../../../shared/protocol';
import type { MotionTransport } from '../player/motion-authority';
import { encodeInputs, type Input } from '../../../shared/protocol';

export type PresenceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'error';

export interface JoinIdentity {
  code: string;
  name: string;
  token?: string;
}

export interface PresenceClientOptions {
  /** ws/wss endpoint path, e.g. '/ws'. Resolved against location if relative. */
  path: string;
  identity: JoinIdentity;
  onSnapshot(snapshot: Snapshot): void;
  onMessage?(message: Record<string, unknown>): void;
  onStatus?(status: PresenceStatus, detail?: string): void;
  /** Reconnect settings; defaults keep the old UX (bounded exponential backoff). */
  reconnect?: { enabled: boolean; minMs: number; maxMs: number; attempts: number };
  /** Inject a WebSocket factory for tests (default: global WebSocket). */
  socketFactory?: (url: string) => WebSocketLike;
}

/** Minimal shape of a browser WebSocket — easy to fake in Node tests. */
export interface WebSocketLike {
  readyState: number;
  binaryType: string;
  send(data: ArrayBuffer | string): void;
  close(code?: number, reason?: string): void;
  onmessage: ((data: ArrayBuffer | string) => void) | null;
  onclose: (() => void) | null;
  onerror: ((err?: unknown) => void) | null;
  onopen: (() => void) | null;
}

const OPEN = 1;

/**
 * Owns one Presence connection. The host still owns join-code/token UX and all
 * game rules; this class just keeps the socket alive and decodes snapshots.
 */
export class PresenceClient implements MotionTransport {
  private socket: WebSocketLike | null = null;
  private status: PresenceStatus = 'idle';
  private attempt = 0;
  private disposed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly reconnect: { enabled: boolean; minMs: number; maxMs: number; attempts: number };
  private actionRequest = 0;

  constructor(private readonly options: PresenceClientOptions) {
    this.reconnect = { enabled: true, minMs: 500, maxMs: 8000, attempts: 8, ...options.reconnect };
  }

  private setStatus(status: PresenceStatus, detail?: string): void {
    this.status = status;
    this.options.onStatus?.(status, detail);
  }

  get currentStatus(): PresenceStatus { return this.status; }
  get isOpen(): boolean { return this.socket?.readyState === OPEN; }

  connect(): void {
    if (this.disposed) return;
    this.setStatus(this.attempt > 0 ? 'reconnecting' : 'connecting');
    const url = this.resolveUrl();
    const factory = this.options.socketFactory ?? ((u: string) => new WebSocket(u) as unknown as WebSocketLike);
    let socket: WebSocketLike;
    try {
      socket = factory(url);
    } catch (err) {
      this.setStatus('error', String(err));
      this.scheduleReconnect();
      return;
    }
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.onopen = () => {
      this.attempt = 0;
      this.setStatus('connected');
      this.send({ type: 'join', ...this.options.identity });
    };
    socket.onmessage = (data) => {
      try {
        if (typeof data !== 'string') {
          this.options.onSnapshot(decodeSnapshot(data as ArrayBuffer));
        } else {
          this.options.onMessage?.(JSON.parse(data) as Record<string, unknown>);
        }
      } catch (err) {
        this.setStatus('error', `decode: ${String(err)}`);
      }
    };
    socket.onerror = (err) => this.setStatus('error', String(err));
    socket.onclose = () => {
      if (this.disposed) return;
      this.socket = null;
      this.setStatus('closed');
      this.scheduleReconnect();
    };
  }

  private resolveUrl(): string {
    if (/^wss?:\/\//.test(this.options.path)) return this.options.path;
    const proto = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss' : 'ws';
    const host = typeof location !== 'undefined' ? location.host : 'localhost';
    return `${proto}://${host}${this.options.path}`;
  }

  private scheduleReconnect(): void {
    if (this.disposed || !this.reconnect.enabled) return;
    if (this.attempt >= this.reconnect.attempts) { this.setStatus('error', 'reconnect attempts exhausted'); return; }
    const delay = Math.min(this.reconnect.maxMs, this.reconnect.minMs * 2 ** this.attempt);
    this.attempt++;
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.connect(); }, delay);
  }

  /** MotionTransport: send inputs with the EXISTING binary encoder. */
  sendInputs(inputs: Input[], baseline: number): void {
    if (!this.isOpen) return; // authoritative server drops inputs while disconnected
    this.socket!.send(encodeInputs(inputs, baseline));
  }

  /** Forward an action verbatim with a monotonic request id (3.x rule). */
  sendAction(message: Record<string, unknown>): void {
    this.send({ type: 'action', request: ++this.actionRequest, ...message });
  }

  send(message: Record<string, unknown>): void {
    if (this.isOpen) this.socket!.send(JSON.stringify(message));
  }

  /** Leave cleanly; never reconnects after an explicit close. */
  close(): void {
    this.disposed = true;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.socket) {
      this.send({ type: 'leave' });
      this.socket.close(1000, 'client leave');
      this.socket = null;
    }
    this.setStatus('closed');
  }
}

/**
 * POLL fallback seam. The host must supply its own fetch-based transport; this
 * keeps the same Snapshot/onMessage contract without inventing a protocol.
 */
export interface PollTransport {
  pull(): Promise<ArrayBuffer | string>;
  send(message: string | ArrayBuffer): void;
}
export class PresencePollClient implements MotionTransport {
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private readonly transport: PollTransport, private readonly options: Pick<PresenceClientOptions, 'onSnapshot' | 'onMessage'>) {}
  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(async () => {
      try {
        const data = await this.transport.pull();
        if (typeof data === 'string') this.options.onMessage?.(JSON.parse(data) as Record<string, unknown>);
        else this.options.onSnapshot(decodeSnapshot(data));
      } catch { /* a failed poll is not a protocol error */ }
    }, intervalMs);
  }
  stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
  sendInputs(inputs: Input[], baseline: number): void { this.transport.send(encodeInputs(inputs, baseline) as unknown as ArrayBuffer); }
  sendAction(message: Record<string, unknown>): void { this.transport.send(JSON.stringify({ type: 'action', ...message })); }
}
