import { SAMPLE_PHASES, type FrameWindowSummary, type SamplePhase } from './frame-window';
import { FRAME_BUCKETS_MS } from './histogram';

export const SCHEMA_VERSION = 1;
export const EVENT_TYPES = ['frame_window', 'resource_window', 'net_window', 'incident', 'lifecycle'] as const;
export type EventType = typeof EVENT_TYPES[number];

export const DEVICE_CLASSES = ['desktop', 'mobile', 'unknown'] as const;
export type DeviceClass = typeof DEVICE_CLASSES[number];
export const QUALITY_TIERS = ['low', 'medium', 'high'] as const;
export type QualityTier = typeof QUALITY_TIERS[number];
export const TRANSPORTS = ['ws', 'poll', 'offline'] as const;
export type Transport = typeof TRANSPORTS[number];

export const INCIDENT_CODES = ['long-frame', 'device-lost', 'support-failure', 'transition-failure', 'load-timeout', 'double-release', 'disconnect'] as const;
export type IncidentCode = typeof INCIDENT_CODES[number];

export interface TelemetryEnvelope {
  schemaVersion: number;
  buildId: string;
  manifestRevision: string;
  sessionNonce: string;
  seq: number;
  type: EventType;
  windowMs: number;
  phase: SamplePhase;
  domainGroup: string;
  regionGroup: string;
  backend: string;
  deviceClass: DeviceClass;
  quality: QualityTier;
  transport: Transport;
  samples: Record<string, unknown>;
}

export const ENVELOPE_KEYS = [
  'schemaVersion', 'buildId', 'manifestRevision', 'sessionNonce', 'seq', 'type', 'windowMs',
  'phase', 'domainGroup', 'regionGroup', 'backend', 'deviceClass', 'quality', 'transport', 'samples',
] as const;

const SAFE_TOKEN = /^[A-Za-z0-9._:-]{1,128}$/;

export function isSafeToken(value: unknown): value is string {
  return typeof value === 'string' && SAFE_TOKEN.test(value);
}

function isBoundedNumber(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
}

export interface ValidationResult {
  ok: boolean;
  error?: string;
  envelope?: TelemetryEnvelope;
}

export function validateEnvelope(value: unknown, options: { maxSamples?: number } = {}): ValidationResult {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'envelope-not-object' };
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.some((key) => !ENVELOPE_KEYS.includes(key as typeof ENVELOPE_KEYS[number]))) return { ok: false, error: 'unknown-field' };
  if (input.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: 'schema-version' };
  if (!isSafeToken(input.buildId) || !isSafeToken(input.manifestRevision) || !isSafeToken(input.sessionNonce)) return { ok: false, error: 'unsafe-token' };
  if (!isSafeToken(input.domainGroup) || !isSafeToken(input.regionGroup) || !isSafeToken(input.backend) || input.backend !== 'unknown' && !isSafeToken(input.backend)) return { ok: false, error: 'unsafe-group' };
  if (!Number.isInteger(input.seq) || (input.seq as number) < 0 || (input.seq as number) > Number.MAX_SAFE_INTEGER) return { ok: false, error: 'seq' };
  if (!EVENT_TYPES.includes(input.type as EventType)) return { ok: false, error: 'event-type' };
  if (!SAMPLE_PHASES.includes(input.phase as SamplePhase)) return { ok: false, error: 'phase' };
  if (!isBoundedNumber(input.windowMs, 120_000)) return { ok: false, error: 'windowMs' };
  if (!DEVICE_CLASSES.includes(input.deviceClass as DeviceClass)) return { ok: false, error: 'deviceClass' };
  if (!QUALITY_TIERS.includes(input.quality as QualityTier)) return { ok: false, error: 'quality' };
  if (!TRANSPORTS.includes(input.transport as Transport)) return { ok: false, error: 'transport' };
  const samples = input.samples;
  if (samples === null || typeof samples !== 'object' || Array.isArray(samples)) return { ok: false, error: 'samples-not-object' };
  const sampleKeys = Object.keys(samples as Record<string, unknown>);
  if (sampleKeys.length > (options.maxSamples ?? 64)) return { ok: false, error: 'samples-too-large' };
  for (const key of sampleKeys) {
    if (!SAFE_TOKEN.test(key)) return { ok: false, error: 'unsafe-sample-key' };
    const sample = (samples as Record<string, unknown>)[key];
    if (typeof sample === 'string' && !SAFE_TOKEN.test(sample)) return { ok: false, error: 'unsafe-sample-string' };
    if (typeof sample === 'number' && !Number.isFinite(sample)) return { ok: false, error: 'non-finite-sample' };
    if (typeof sample === 'object' && sample !== null) {
      if (!Array.isArray(sample) || sample.length > 16 || sample.some((item) => !isBoundedNumber(item, Number.MAX_SAFE_INTEGER))) {
        return { ok: false, error: 'unsafe-sample-array' };
      }
    } else if (typeof sample !== 'string' && typeof sample !== 'number' && typeof sample !== 'boolean' && sample !== null) {
      return { ok: false, error: 'unsafe-sample-type' };
    }
  }
  return { ok: true, envelope: input as unknown as TelemetryEnvelope };
}

export interface RumSessionOptions {
  buildId: string;
  manifestRevision: string;
  domainGroup: string;
  regionGroup: string;
  backend: string;
  deviceClass: DeviceClass;
  quality: QualityTier;
  transport: Transport;
  random?: () => string;
  detailedRate?: number;
  maxPendingBytes?: number;
}

interface PendingPacket {
  seq: number;
  type: EventType;
  text: string;
}

export class RumSession {
  private consent = false;
  private nonce = '';
  private seq = 0;
  private readonly pending: PendingPacket[] = [];
  private pendingBytes = 0;
  private dropped = 0;
  private readonly detailedRate: number;
  private readonly maxPendingBytes: number;
  private readonly random: () => string;

  constructor(private readonly options: RumSessionOptions) {
    this.random = options.random ?? (() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
    this.detailedRate = options.detailedRate ?? 0.1;
    this.maxPendingBytes = options.maxPendingBytes ?? 65_536;
  }

  get consented(): boolean { return this.consent; }
  get sessionNonce(): string { return this.nonce; }
  get dropCount(): number { return this.dropped; }

  setConsent(enabled: boolean): void {
    if (enabled === this.consent) return;
    this.consent = enabled;
    if (!enabled) {
      this.pending.length = 0;
      this.pendingBytes = 0;
      return;
    }
    this.nonce = this.random().replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 128) || 'anon';
    this.seq = 0;
  }

  shouldSendDetailed(type: EventType): boolean {
    if (!this.consent || !(this.detailedRate > 0)) return false;
    const input = `${this.nonce}:${this.seq}:${type}`;
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return ((hash >>> 0) / 4294967296) < this.detailedRate;
  }

  frameWindow(summary: FrameWindowSummary, windowMs: number): boolean {
    const bins = summary.active.frameMs.bins;
    if (bins.length !== FRAME_BUCKETS_MS.length) return false;
    return this.enqueue('frame_window', {
      n: summary.active.frames,
      activeDurationMs: summary.active.frameMs.sumMs,
      histogram: bins.map((bin) => bin.count),
      bucketUpperMs: [...FRAME_BUCKETS_MS],
      maxMs: summary.active.frameMs.maxMs,
      over25: summary.active.longFrames.over25,
      over50: summary.active.longFrames.over50,
      over100: summary.active.longFrames.over100,
      drawsPeak: summary.active.drawsPeak,
      trianglesPeak: summary.active.trianglesPeak ?? 0,
      gpuN: summary.active.gpuMs?.count ?? 0,
      phaseCounts: SAMPLE_PHASES.map((phase) => summary.phases[phase]),
      dropped: summary.droppedFrames,
      windowMs,
    });
  }

  incident(code: IncidentCode, windowMs: number): boolean {
    if (!INCIDENT_CODES.includes(code)) return false;
    return this.enqueue('incident', { code, windowMs });
  }

  enqueue(type: EventType, samples: Record<string, unknown>): boolean {
    if (!this.consent) return false;
    const envelope: TelemetryEnvelope = {
      schemaVersion: SCHEMA_VERSION,
      buildId: this.options.buildId,
      manifestRevision: this.options.manifestRevision,
      sessionNonce: this.nonce,
      seq: this.seq++,
      type,
      windowMs: typeof samples.windowMs === 'number' ? samples.windowMs : 30_000,
      phase: 'active',
      domainGroup: this.options.domainGroup,
      regionGroup: this.options.regionGroup,
      backend: this.options.backend,
      deviceClass: this.options.deviceClass,
      quality: this.options.quality,
      transport: this.options.transport,
      samples,
    };
    const validation = validateEnvelope(envelope);
    if (!validation.ok) { this.dropped++; return false; }
    const text = JSON.stringify(envelope);
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > 16_384 || this.pending.length >= 4 || this.pendingBytes + bytes > this.maxPendingBytes) {
      this.dropped++;
      return false;
    }
    this.pending.push({ seq: envelope.seq, type, text });
    this.pendingBytes += bytes;
    return true;
  }

  drain(): readonly PendingPacket[] {
    const packets = this.pending.splice(0);
    this.pendingBytes = 0;
    return packets;
  }
}
